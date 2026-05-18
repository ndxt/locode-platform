import { type CSSProperties } from 'react'
import type { ChatContextUsage } from './chatPanelTypes.js'

export function ContextUsageRing({ usage }: { usage?: ChatContextUsage }) {
  const percent = usage?.maxInputTokens
    ? Math.max(0, Math.min(100, (usage.inputTokensEstimate / usage.maxInputTokens) * 100))
    : undefined
  const status = usage?.status ?? 'unknown'
  const title = formatContextRingTitle(usage, percent)
  return (
    <div
      className={`context-ring status-${status}`}
      style={{ '--context-progress': `${percent ?? 0}%` } as CSSProperties}
      role="meter"
      aria-label={title}
      aria-valuemin={0}
      aria-valuemax={usage?.maxInputTokens}
      aria-valuenow={usage?.inputTokensEstimate}
      title={title}
    />
  )
}

function formatContextRingTitle(usage: ChatContextUsage | undefined, percent: number | undefined): string {
  if (!usage) return 'Context not measured yet. Send a message or run /context.'
  const pieces = [
    percent === undefined
      ? `Context: ${usage.inputTokensEstimate.toLocaleString()} tokens`
      : `Context: ${usage.inputTokensEstimate.toLocaleString()} / ${usage.maxInputTokens?.toLocaleString()} tokens (${Math.round(percent)}%)`,
    `Status: ${usage.status}`,
  ]
  if (usage.compactAt !== undefined) {
    pieces.push(`Auto-compact at: ${usage.compactAt.toLocaleString()}`)
    pieces.push(`Remaining to compact: ${Math.max(0, usage.compactAt - usage.inputTokensEstimate).toLocaleString()}`)
  }
  if (usage.blockAt !== undefined) pieces.push(`Block at: ${usage.blockAt.toLocaleString()}`)
  return pieces.join('\n')
}
