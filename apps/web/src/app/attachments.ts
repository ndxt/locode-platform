import type { RuntimeAttachment } from '@local/claude-code-agent-runtime/browser'
import type { RuntimeHost } from '../runtimeHost.js'

export function appendUniqueAttachments(
  current: RuntimeAttachment[],
  next: RuntimeAttachment[],
): RuntimeAttachment[] {
  const out = [...current]
  for (const attachment of next) {
    if (!out.some(existing => sameAttachment(existing, attachment))) out.push(attachment)
  }
  return out
}

export function sameAttachment(left: RuntimeAttachment, right: RuntimeAttachment): boolean {
  if (left === right) return true
  const leftHash = attachmentContentHash(left)
  const rightHash = attachmentContentHash(right)
  if (leftHash && rightHash) return leftHash === rightHash
  return attachmentKey(left) === attachmentKey(right)
}

export async function clearSessionAttachments(host: RuntimeHost, sessionId: string): Promise<void> {
  const records = await host.db.attachments.toArray()
  for (const record of records) {
    if (!record.sessions.includes(sessionId) && record.sessionId !== sessionId) continue
    const remainingSessions = record.sessions.filter(id => id !== sessionId)
    if (remainingSessions.length === 0) {
      await host.db.attachments.delete(record.id)
      continue
    }
    await host.db.attachments.update(record.id, {
      sessionId: record.sessionId === sessionId ? remainingSessions[0] : record.sessionId,
      sessions: remainingSessions,
      updatedAt: new Date().toISOString(),
    })
  }
}

function attachmentContentHash(attachment: RuntimeAttachment): string | undefined {
  const metadata = attachment.metadata ?? {}
  const hash = metadata.contentHash ?? metadata.hash
  return typeof hash === 'string' && hash.length > 0 ? hash : undefined
}

function attachmentKey(attachment: RuntimeAttachment): string {
  const metadata = attachment.metadata ?? {}
  const source = typeof metadata.source === 'string' ? metadata.source : ''
  const attachmentId = typeof metadata.attachmentId === 'string' ? metadata.attachmentId : ''
  const path = typeof metadata.path === 'string' ? metadata.path : ''
  const lastModified = typeof metadata.lastModified === 'number' ? String(metadata.lastModified) : ''
  const contentHash = attachmentContentHash(attachment) ?? ''
  const size = typeof metadata.size === 'number' ? String(metadata.size) : ''
  return [
    attachment.type,
    attachment.name ?? '',
    attachment.mimeType ?? '',
    attachment.uri ?? '',
    source,
    attachmentId,
    path,
    contentHash,
    size,
    lastModified,
    attachment.data?.byteLength ?? '',
  ].join('\u0000')
}
