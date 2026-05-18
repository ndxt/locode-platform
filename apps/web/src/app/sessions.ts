import type { WebSessionRecord } from '@local/claude-code-agent-web'
import type { ChatSessionSummary } from '@local/claude-code-agent-web-ui'

export const WEB_UI_TITLE_METADATA = 'webUiTitle'
export const WEB_UI_TITLE_SOURCE_METADATA = 'webUiTitleSource'

export type WebUiTitleSource = 'ai' | 'user' | 'fallback'

export function sessionRecordsToSummaries(
  records: WebSessionRecord[],
  cwd: string,
  activeSessionId: string | undefined,
): ChatSessionSummary[] {
  const cwdKey = normalizeWorkspaceKey(cwd)
  return records
    .filter(record => record.cwd && normalizeWorkspaceKey(record.cwd) === cwdKey)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .map(record => ({
      sessionId: record.sessionId,
      title: sessionTitleFromRecord(record),
      updatedAt: record.updatedAt,
      messageCount: record.messageCount,
      active: record.sessionId === activeSessionId,
    }))
}

export function sessionTitleFromRecord(record: Pick<WebSessionRecord, 'sessionId' | 'firstPrompt' | 'metadata'>): string {
  const title = stringMetadata(record.metadata, WEB_UI_TITLE_METADATA)
  if (title) return title
  const prompt = normalizeTitle(record.firstPrompt)
  if (prompt) return prompt
  return 'New session'
}

export function titleSourceFromRecord(record: Pick<WebSessionRecord, 'metadata'>): WebUiTitleSource | undefined {
  const source = stringMetadata(record.metadata, WEB_UI_TITLE_SOURCE_METADATA)
  return source === 'ai' || source === 'user' || source === 'fallback' ? source : undefined
}

export function fallbackSessionTitle(text: string): string {
  return normalizeTitle(text) ?? 'New session'
}

export function sanitizeGeneratedTitle(value: string): string | undefined {
  const firstLine = value
    .split(/\r?\n/)
    .map(line => line.trim())
    .find(Boolean)
  return normalizeTitle(firstLine?.replace(/^["'`]+|["'`]+$/g, ''))
}

export function normalizeWorkspaceKey(value: string): string {
  return value.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase()
}

function normalizeTitle(value: string | undefined): string | undefined {
  const normalized = value?.replace(/\s+/g, ' ').trim()
  if (!normalized) return undefined
  return normalized.length > 40 ? `${normalized.slice(0, 40).trimEnd()}...` : normalized
}

function stringMetadata(metadata: Record<string, unknown> | undefined, key: string): string | undefined {
  const value = metadata?.[key]
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined
}
