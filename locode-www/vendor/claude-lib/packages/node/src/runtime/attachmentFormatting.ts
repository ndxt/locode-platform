import { readFile } from 'node:fs/promises'
import type { AttachmentRecord } from './attachmentTypes.js'

export function formatAttachmentForModel(record: AttachmentRecord, maxChars: number): string {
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

export function summarizeAttachmentText(text: string, error?: string): string {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()
  if (!normalized) return error ? `Text extraction unavailable: ${error}` : ''
  return normalized.length > 8_000
    ? `${normalized.slice(0, 8_000)}\n[Summary excerpt truncated.]`
    : normalized
}

export function normalizeAttachmentId(id: string): string {
  return id.startsWith('att_') ? id : `att_${id}`
}

export async function readJson<T>(filePath: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(filePath, 'utf8')) as T
  } catch {
    return undefined
  }
}

export function snippetAt(content: string, index: number, length: number): string {
  const start = Math.max(0, index - 120)
  const end = Math.min(content.length, index + length + 120)
  return `${start > 0 ? '...' : ''}${content.slice(start, end)}${end < content.length ? '...' : ''}`
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
}
