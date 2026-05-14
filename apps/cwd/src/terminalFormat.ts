import type { AgentStreamEvent } from '@local/claude-code-agent-runtime'

export function formatPreview(preview: unknown, indent: string): string {
  if (Array.isArray(preview)) {
    return preview
      .flatMap(item => {
        if (item && typeof item === 'object' && 'lines' in item && Array.isArray(item.lines)) {
          return item.lines.map((line: unknown) => `${indent}${line}`)
        }
        return `${indent}${JSON.stringify(item)}`
      })
      .join('\n')
  }
  return `${indent}${JSON.stringify(preview, null, 2)}`
}

export function summarizeToolResult(result: unknown): string {
  if (typeof result === 'string') return trimForConsole(result)
  if (result && typeof result === 'object') {
    if ('matches' in result && Array.isArray(result.matches)) {
      return `matches=${result.matches.length}`
    }
    if ('todos' in result && Array.isArray(result.todos)) {
      return `todos=${result.todos.length}`
    }
    return trimForConsole(JSON.stringify(result))
  }
  return String(result)
}

export function trimForConsole(value: string): string {
  const normalized = value.replace(/\s+/g, ' ').trim()
  return normalized.length > 160 ? `${normalized.slice(0, 157)}...` : normalized
}

export function summarizeActivityDetail(value: unknown): string | undefined {
  const summary = trimForConsole(JSON.stringify(value))
  return summary || undefined
}

export function formatResultError(event: Extract<AgentStreamEvent, { type: 'result' }>): string {
  const details = [
    `stopReason=${event.stopReason ?? 'unknown'}`,
    typeof event.durationMs === 'number' ? `elapsed=${formatDuration(event.durationMs)}` : undefined,
    event.text.trim(),
    ...(event.errors ?? []),
  ].filter(Boolean)
  return details.length > 0 ? details.join(' | ') : 'unknown error'
}

export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  return `${minutes}m${remainder.toString().padStart(2, '0')}s`
}
