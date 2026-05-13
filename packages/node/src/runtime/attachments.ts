import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import type { WorkspaceAdapter } from '@local/claude-code-agent-core/adapters/types'
import type {
  RuntimeAttachment,
  RuntimeContentBlock,
} from '@local/claude-code-agent-core/protocol/events'
import {
  extractAttachmentText,
  inferMimeType,
  isImageMime,
  nameFromUri,
} from './attachmentExtractors.js'
import {
  formatAttachmentForModel,
  normalizeAttachmentId,
  readJson,
  snippetAt,
  summarizeAttachmentText,
} from './attachmentFormatting.js'
import type {
  AttachmentRecord,
  PreparedRuntimeAttachments,
} from './attachmentTypes.js'
import type { AttachmentRuntimeOptions } from '@local/claude-code-agent-core/runtime/types'

export type {
  AttachmentRecord,
  PreparedRuntimeAttachments,
} from './attachmentTypes.js'

const DEFAULT_MAX_SINGLE_BYTES = 50 * 1024 * 1024
const DEFAULT_MAX_TOTAL_BYTES_PER_TURN = 100 * 1024 * 1024
const DEFAULT_MAX_MODEL_CHARS_PER_ATTACHMENT = 8_000
const DEFAULT_MAX_MODEL_CHARS_TOTAL = 24_000
const DEFAULT_INLINE_IMAGE_MAX_BYTES = 1_500_000

export class RuntimeAttachmentStore {
  private readonly options: Required<AttachmentRuntimeOptions>
  private readonly cacheDir: string

  constructor(
    private readonly input: {
      sessionId: string
      cwd: string
      workspace: WorkspaceAdapter
      options?: AttachmentRuntimeOptions
    },
  ) {
    this.options = {
      enabled: input.options?.enabled ?? false,
      cacheDir:
        input.options?.cacheDir ??
        path.join(process.cwd(), '.agent-runtime', 'attachments'),
      maxSingleBytes: input.options?.maxSingleBytes ?? DEFAULT_MAX_SINGLE_BYTES,
      maxTotalBytesPerTurn:
        input.options?.maxTotalBytesPerTurn ?? DEFAULT_MAX_TOTAL_BYTES_PER_TURN,
      maxModelCharsPerAttachment:
        input.options?.maxModelCharsPerAttachment ?? DEFAULT_MAX_MODEL_CHARS_PER_ATTACHMENT,
      maxModelCharsTotal:
        input.options?.maxModelCharsTotal ?? DEFAULT_MAX_MODEL_CHARS_TOTAL,
      inlineImageMaxBytes:
        input.options?.inlineImageMaxBytes ?? DEFAULT_INLINE_IMAGE_MAX_BYTES,
    }
    this.cacheDir = path.resolve(this.options.cacheDir)
  }

  async prepare(
    text: string,
    attachments: RuntimeAttachment[] | undefined,
  ): Promise<PreparedRuntimeAttachments> {
    if (!this.options.enabled || !attachments?.length) return { text, records: [] }

    let totalBytes = 0
    let modelChars = 0
    const records: AttachmentRecord[] = []
    const blocks: RuntimeContentBlock[] = []
    const sections: string[] = []

    for (let index = 0; index < attachments.length; index++) {
      const attachment = attachments[index]
      const bytes = await this.loadAttachmentBytes(attachment)
      const name = attachment.name ?? nameFromUri(attachment.uri) ?? `attachment-${index + 1}`
      const mimeType = attachment.mimeType ?? inferMimeType(name, attachment.type)
      const overSingleLimit = bytes.length > this.options.maxSingleBytes
      const overTotalLimit = totalBytes + bytes.length > this.options.maxTotalBytesPerTurn
      totalBytes += bytes.length

      const processed = overSingleLimit || overTotalLimit
        ? {
            text: '',
            extracted: false,
            error: overSingleLimit
              ? `Attachment exceeds maxSingleBytes (${this.options.maxSingleBytes}).`
              : `Attachment exceeds maxTotalBytesPerTurn (${this.options.maxTotalBytesPerTurn}).`,
          }
        : await extractAttachmentText(bytes, name, mimeType)

      const record = await this.writeRecord({
        attachment,
        bytes,
        name,
        mimeType,
        text: processed.text,
        textExtracted: processed.extracted,
        extractionError: processed.error,
      })
      records.push(record)

      const section = formatAttachmentForModel(record, this.options.maxModelCharsPerAttachment)
      const remaining = this.options.maxModelCharsTotal - modelChars
      if (remaining > 0) {
        const visible = section.length > remaining
          ? `${section.slice(0, remaining)}\n[Attachment summaries truncated due to per-turn budget.]`
          : section
        modelChars += visible.length
        sections.push(visible)
      }

      if (isImageMime(mimeType) && bytes.length <= this.options.inlineImageMaxBytes) {
        blocks.push({
          type: 'image',
          mimeType,
          data: Buffer.from(bytes).toString('base64'),
          uri: attachment.uri,
        })
      }
    }

    const attachmentText = sections.length > 0
      ? `${text}\n\n<attachments>\n${sections.join('\n\n')}\n</attachments>`
      : text
    const contentBlocks = blocks.length > 0
      ? [{ type: 'text' as const, text: attachmentText }, ...blocks]
      : undefined
    return { text: attachmentText, contentBlocks, records }
  }

  async list(): Promise<AttachmentRecord[]> {
    await mkdir(this.cacheDir, { recursive: true })
    const entries = await readdir(this.cacheDir, { withFileTypes: true })
    const records = await Promise.all(
      entries
        .filter(entry => entry.isDirectory())
        .map(entry => this.readRecord(entry.name).catch(() => undefined)),
    )
    return records
      .filter((record): record is AttachmentRecord =>
        Boolean(record?.sessions.includes(this.input.sessionId)),
      )
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }

  async readText(
    id: string,
    options: { offsetLine?: number; limitLines?: number } = {},
  ): Promise<{ record: AttachmentRecord; content: string; startLine: number; totalLines: number }> {
    const record = await this.readRecord(normalizeAttachmentId(id))
    if (!record.sessions.includes(this.input.sessionId)) {
      throw new Error(`Attachment not found in this session: ${id}`)
    }
    if (!record.textPath) {
      return { record, content: '', startLine: 1, totalLines: 0 }
    }
    const content = await readFile(record.textPath, 'utf8').catch(() => '')
    const lines = content.split(/\r?\n/)
    const totalLines = content.length === 0 ? 0 : lines.length
    const startLine = Math.max(1, options.offsetLine ?? 1)
    const startIndex = startLine - 1
    const endIndex = options.limitLines === undefined
      ? lines.length
      : startIndex + Math.max(0, options.limitLines)
    return {
      record,
      content: lines.slice(startIndex, endIndex).join('\n'),
      startLine,
      totalLines,
    }
  }

  async search(
    query: string,
    options: { maxResults?: number } = {},
  ): Promise<Array<{ record: AttachmentRecord; snippet: string; index: number }>> {
    const normalized = query.trim().toLowerCase()
    if (!normalized) return []
    const maxResults = options.maxResults ?? 20
    const out: Array<{ record: AttachmentRecord; snippet: string; index: number }> = []
    for (const record of await this.list()) {
      if (!record.textPath) continue
      const content = await readFile(record.textPath, 'utf8').catch(() => '')
      const haystack = content.toLowerCase()
      let from = 0
      while (out.length < maxResults) {
        const index = haystack.indexOf(normalized, from)
        if (index === -1) break
        out.push({ record, index, snippet: snippetAt(content, index, normalized.length) })
        from = index + normalized.length
      }
      if (out.length >= maxResults) break
    }
    return out
  }

  private async loadAttachmentBytes(attachment: RuntimeAttachment): Promise<Buffer> {
    if (attachment.data) return Buffer.from(attachment.data)
    if (!attachment.uri) throw new Error('Attachment must include data or uri.')
    if (/^https?:\/\//i.test(attachment.uri)) {
      throw new Error('URL attachments are not supported here. Use WebFetch for URLs.')
    }
    const filePath = attachment.uri.startsWith('file://')
      ? fileURLToPath(attachment.uri)
      : await this.input.workspace.resolvePath(attachment.uri, this.input.cwd)
    return readFile(filePath)
  }

  private async writeRecord(input: {
    attachment: RuntimeAttachment
    bytes: Buffer
    name: string
    mimeType?: string
    text: string
    textExtracted: boolean
    extractionError?: string
  }): Promise<AttachmentRecord> {
    const hash = createHash('sha256').update(input.bytes).digest('hex')
    const id = `att_${hash.slice(0, 20)}`
    const dir = path.join(this.cacheDir, id)
    const blobPath = path.join(dir, 'blob')
    const textPath = path.join(dir, 'text.txt')
    const metadataPath = path.join(dir, 'metadata.json')
    await mkdir(dir, { recursive: true })

    try {
      await stat(blobPath)
    } catch {
      await writeFile(blobPath, input.bytes)
    }
    await writeFile(textPath, input.text, 'utf8')

    const existing = await readJson<AttachmentRecord>(metadataPath)
    const now = new Date().toISOString()
    const sessions = new Set(existing?.sessions ?? [])
    sessions.add(this.input.sessionId)
    const record: AttachmentRecord = {
      id,
      hash,
      type: input.attachment.type,
      name: input.name,
      mimeType: input.mimeType,
      size: input.bytes.length,
      sourceUri: input.attachment.uri,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      blobPath,
      textPath,
      textChars: input.text.length,
      textExtracted: input.textExtracted,
      extractionError: input.extractionError,
      sessions: [...sessions],
      summary: summarizeAttachmentText(input.text, input.extractionError),
    }
    await writeFile(metadataPath, `${JSON.stringify(record, null, 2)}\n`, 'utf8')
    return record
  }

  private async readRecord(id: string): Promise<AttachmentRecord> {
    const record = await readJson<AttachmentRecord>(path.join(this.cacheDir, id, 'metadata.json'))
    if (!record) throw new Error(`Attachment not found: ${id}`)
    return record
  }
}
