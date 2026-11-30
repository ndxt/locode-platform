import type { DirEntry, RuntimeAttachment } from '@local/claude-code-agent-runtime/browser'
import type { WebAttachmentRecord } from '@local/claude-code-agent-web'

export interface AtMentionMatch {
  query: string
  start: number
  end: number
}

export type AtSuggestion =
  | {
      id: string
      type: 'current_attachment'
      label: string
      detail: string
      attachment: RuntimeAttachment
    }
  | {
      id: string
      type: 'workspace_file'
      label: string
      detail: string
      path: string
      attachment: RuntimeAttachment
    }
  | {
      id: string
      type: 'attachment_history'
      label: string
      detail: string
      attachment: RuntimeAttachment
    }

export function findAtMention(text: string, cursor: number): AtMentionMatch | undefined {
  const before = text.slice(0, cursor)
  const match = /(?:^|\s)@([^\s@]*)$/.exec(before)
  if (!match || match.index === undefined) return undefined
  const prefixOffset = before[match.index] === '@' ? 0 : 1
  const start = match.index + prefixOffset
  return { query: match[1], start, end: cursor }
}

export function insertAtMention(text: string, match: AtMentionMatch, label: string): string {
  return `${text.slice(0, match.start)}@${label} ${text.slice(match.end)}`
}

export function buildAtSuggestions(input: {
  files: DirEntry[]
  attachments: WebAttachmentRecord[]
  currentAttachments?: RuntimeAttachment[]
  query: string
  maxResults?: number
}): AtSuggestion[] {
  const query = input.query.trim().toLowerCase()
  const maxResults = input.maxResults ?? 8
  const currentAttachmentSuggestions = (input.currentAttachments ?? [])
    .filter(attachment => matchesQuery([attachment.name, attachment.mimeType, stringValue(attachment.metadata?.source)], query))
    .map(currentAttachmentToSuggestion)
  const fileSuggestions = input.files
    .filter(file => file.isFile && matchesQuery([file.name, file.path], query))
    .map(fileToSuggestion)
  const attachmentSuggestions = input.attachments
    .filter(record => matchesQuery([record.name, record.summary, record.mimeType], query))
    .map(historyAttachmentToSuggestion)
  return [
    ...dedupeAttachmentSuggestions(currentAttachmentSuggestions),
    ...fileSuggestions,
    ...dedupeAttachmentSuggestions(attachmentSuggestions, currentAttachmentSuggestions),
  ].slice(0, maxResults)
}

export function fileToAttachment(file: DirEntry): RuntimeAttachment {
  return {
    type: inferAttachmentType(file.name),
    name: file.name,
    uri: file.path,
    mimeType: inferMimeType(file.name),
    metadata: {
      source: 'workspace',
      path: file.path,
    },
  }
}

export function historyRecordToAttachment(record: WebAttachmentRecord): RuntimeAttachment {
  return {
    type: record.type,
    name: record.name,
    mimeType: record.mimeType,
    uri: `idb://attachments/${record.id}/text`,
    metadata: {
      source: 'history',
      attachmentId: record.id,
      contentHash: record.hash,
      size: record.size,
    },
  }
}

export function fileToSuggestion(file: DirEntry): AtSuggestion {
  return {
    id: `file:${file.path}`,
    type: 'workspace_file',
    label: file.path,
    detail: 'workspace file',
    path: file.path,
    attachment: fileToAttachment(file),
  }
}

function historyAttachmentToSuggestion(record: WebAttachmentRecord): AtSuggestion {
  return {
    id: `attachment:${record.id}`,
    type: 'attachment_history',
    label: record.name,
    detail: record.summary || record.mimeType || 'attachment history',
    attachment: historyRecordToAttachment(record),
  }
}

function currentAttachmentToSuggestion(attachment: RuntimeAttachment, index: number): AtSuggestion {
  const label = attachment.name ?? attachment.uri ?? `${attachment.type}-${index + 1}`
  return {
    id: `current:${index}:${label}`,
    type: 'current_attachment',
    label,
    detail: attachment.mimeType || 'current attachment',
    attachment,
  }
}

function dedupeAttachmentSuggestions<T extends Extract<AtSuggestion, { attachment: RuntimeAttachment }>>(
  suggestions: T[],
  existing: Array<Extract<AtSuggestion, { attachment: RuntimeAttachment }>> = [],
): T[] {
  const seen = new Set(existing.map(suggestion => attachmentIdentity(suggestion.attachment)))
  const out: T[] = []
  for (const suggestion of suggestions) {
    const key = attachmentIdentity(suggestion.attachment)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(suggestion)
  }
  return out
}

function attachmentIdentity(attachment: RuntimeAttachment): string {
  const metadata = attachment.metadata ?? {}
  const hash = stringValue(metadata.contentHash) ?? stringValue(metadata.hash)
  if (hash) return `hash:${hash}`
  const size = typeof metadata.size === 'number' ? metadata.size : attachment.data?.byteLength ?? ''
  return [
    'fallback',
    attachment.type,
    attachment.name ?? '',
    attachment.mimeType ?? '',
    size,
  ].join('\u0000')
}

function matchesQuery(values: Array<string | undefined>, query: string): boolean {
  if (!query) return true
  return values.some(value => value?.toLowerCase().includes(query))
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function inferAttachmentType(name: string): RuntimeAttachment['type'] {
  const ext = extension(name)
  if (['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.svg'].includes(ext)) return 'image'
  if (['.pdf', '.docx', '.doc', '.md', '.markdown', '.txt', '.rtf'].includes(ext)) return 'document'
  return 'file'
}

function inferMimeType(name: string): string {
  const known: Record<string, string> = {
    '.css': 'text/css',
    '.csv': 'text/csv',
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.json': 'application/json',
    '.jsx': 'text/jsx',
    '.md': 'text/markdown',
    '.mjs': 'text/javascript',
    '.ts': 'text/typescript',
    '.tsx': 'text/tsx',
    '.txt': 'text/plain',
    '.yaml': 'text/yaml',
    '.yml': 'text/yaml',
  }
  return known[extension(name)] ?? 'text/plain'
}

function extension(name: string): string {
  const index = name.lastIndexOf('.')
  return index === -1 ? '' : name.slice(index).toLowerCase()
}
