import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import type { WorkspaceAdapter } from '../adapters/types.js'
import type {
  RuntimeAttachment,
  RuntimeContentBlock,
} from '../protocol/events.js'
import type { AttachmentRuntimeOptions } from './types.js'

const DEFAULT_MAX_SINGLE_BYTES = 50 * 1024 * 1024
const DEFAULT_MAX_TOTAL_BYTES_PER_TURN = 100 * 1024 * 1024
const DEFAULT_MAX_MODEL_CHARS_PER_ATTACHMENT = 8_000
const DEFAULT_MAX_MODEL_CHARS_TOTAL = 24_000
const DEFAULT_INLINE_IMAGE_MAX_BYTES = 1_500_000

const TEXT_EXTENSIONS = new Set([
  '.cjs',
  '.css',
  '.csv',
  '.cts',
  '.html',
  '.htm',
  '.js',
  '.json',
  '.jsx',
  '.md',
  '.mjs',
  '.mts',
  '.py',
  '.rb',
  '.rs',
  '.sass',
  '.scss',
  '.text',
  '.toml',
  '.ts',
  '.tsx',
  '.txt',
  '.xml',
  '.yaml',
  '.yml',
])

export interface PreparedRuntimeAttachments {
  text: string
  contentBlocks?: RuntimeContentBlock[]
  records: AttachmentRecord[]
}

export interface AttachmentRecord {
  id: string
  hash: string
  type: RuntimeAttachment['type']
  name: string
  mimeType?: string
  size: number
  createdAt: string
  updatedAt: string
  sourceUri?: string
  blobPath: string
  textPath?: string
  textChars: number
  textExtracted: boolean
  extractionError?: string
  sessions: string[]
  summary: string
}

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

async function extractAttachmentText(
  bytes: Buffer,
  name: string,
  mimeType?: string,
): Promise<{ text: string; extracted: boolean; error?: string }> {
  try {
    const ext = path.extname(name).toLowerCase()
    if (isTextMime(mimeType) || TEXT_EXTENSIONS.has(ext)) {
      return { text: bytes.toString('utf8'), extracted: true }
    }
    if (ext === '.docx' || mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
      const mammoth = await import('mammoth')
      const result = await mammoth.extractRawText({ buffer: bytes })
      return { text: result.value, extracted: true }
    }
    if (ext === '.doc' || mimeType === 'application/msword') {
      const { default: WordExtractor } = await import('word-extractor')
      const extractor = new WordExtractor()
      const document = await extractor.extract(bytes)
      const text = [
        document.getBody(),
        document.getFootnotes(),
        document.getEndnotes(),
        document.getHeaders({ includeFooters: false }),
        document.getFooters(),
        document.getAnnotations(),
        document.getTextboxes(),
      ]
        .map(part => part.trim())
        .filter(Boolean)
        .join('\n\n')
      return { text, extracted: true }
    }
    if (ext === '.pdf' || mimeType === 'application/pdf') {
      const { PDFParse } = await import('pdf-parse')
      const parser = new PDFParse({ data: bytes })
      try {
        const result = await parser.getText()
        return { text: result.text, extracted: true }
      } finally {
        await parser.destroy()
      }
    }
    return { text: '', extracted: false, error: 'No text extractor is available for this attachment type.' }
  } catch (error) {
    return {
      text: '',
      extracted: false,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

function formatAttachmentForModel(record: AttachmentRecord, maxChars: number): string {
  const lines = [
    `<attachment id="${record.id}" type="${record.type}" name="${escapeAttribute(record.name)}" bytes="${record.size}"${record.mimeType ? ` mime="${escapeAttribute(record.mimeType)}"` : ''}>`,
    `Summary: ${record.summary || '(no text summary available)'}`,
  ]
  if (record.textExtracted && record.textChars > 0) {
    const excerpt = record.summary.length > maxChars
      ? `${record.summary.slice(0, maxChars)}\n[Excerpt truncated. Use ReadAttachment with id ${record.id} for more.]`
      : record.summary
    lines.push('Excerpt:', excerpt)
  } else if (record.extractionError) {
    lines.push(`Extraction note: ${record.extractionError}`)
  }
  lines.push(`Use ReadAttachment/SearchAttachments with id ${record.id} if more detail is needed.`, '</attachment>')
  return lines.join('\n')
}

function summarizeAttachmentText(text: string, error?: string): string {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()
  if (!normalized) return error ? `Text extraction unavailable: ${error}` : ''
  return normalized.length > 8_000
    ? `${normalized.slice(0, 8_000)}\n[Summary excerpt truncated.]`
    : normalized
}

function inferMimeType(name: string, type: RuntimeAttachment['type']): string | undefined {
  const ext = path.extname(name).toLowerCase()
  if (ext === '.pdf') return 'application/pdf'
  if (ext === '.doc') return 'application/msword'
  if (ext === '.docx') return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  if (ext === '.png') return 'image/png'
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg'
  if (ext === '.gif') return 'image/gif'
  if (ext === '.webp') return 'image/webp'
  if (TEXT_EXTENSIONS.has(ext)) return 'text/plain'
  if (type === 'image') return 'image/png'
  return undefined
}

function isTextMime(mimeType: string | undefined): boolean {
  return Boolean(
    mimeType?.startsWith('text/') ||
      mimeType === 'application/json' ||
      mimeType === 'application/xml' ||
      mimeType === 'application/yaml',
  )
}

function isImageMime(mimeType: string | undefined): boolean {
  return Boolean(mimeType?.startsWith('image/'))
}

function nameFromUri(uri: string | undefined): string | undefined {
  if (!uri) return undefined
  try {
    return path.basename(uri.startsWith('file://') ? fileURLToPath(uri) : uri)
  } catch {
    return path.basename(uri)
  }
}

function normalizeAttachmentId(id: string): string {
  return id.startsWith('att_') ? id : `att_${id}`
}

async function readJson<T>(filePath: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(filePath, 'utf8')) as T
  } catch {
    return undefined
  }
}

function snippetAt(content: string, index: number, length: number): string {
  const start = Math.max(0, index - 120)
  const end = Math.min(content.length, index + length + 120)
  return `${start > 0 ? '...' : ''}${content.slice(start, end)}${end < content.length ? '...' : ''}`
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
}
