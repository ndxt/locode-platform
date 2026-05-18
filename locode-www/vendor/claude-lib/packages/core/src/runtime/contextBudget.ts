import type { ModelAdapter } from '../adapters/types.js'
import type { ContextUsageEvent, RuntimeMessage } from '../protocol/events.js'
import type { RuntimeToolSchema } from '../protocol/tools.js'
import type { ContextRuntimeOptions } from './types.js'

export type ContextRequestShape = {
  sessionId: string
  model?: string
  system: string
  messages: RuntimeMessage[]
  tools: RuntimeToolSchema[]
  agentId?: string
}

export async function analyzeContextUsage(input: {
  adapter: ModelAdapter
  context?: ContextRuntimeOptions
  request: ContextRequestShape
  compacted?: boolean
}): Promise<ContextUsageEvent> {
  const body = {
    system: input.request.system,
    messages: input.request.messages,
    tools: input.request.tools,
  }
  const text = JSON.stringify(body)
  const inputTokensEstimate = await estimateTokens(input.adapter, text, input.request.model)
  const thresholds = resolveThresholds(input.context)
  const status = resolveStatus(inputTokensEstimate, thresholds)

  return {
    type: 'context_usage',
    sessionId: input.request.sessionId,
    messageCount: input.request.messages.length,
    bodyChars: text.length,
    toolResultChars: input.request.messages
      .filter(message => message.role === 'tool')
      .reduce((sum, message) => sum + message.content.length, 0),
    inputTokensEstimate,
    maxInputTokens: thresholds.maxInputTokens,
    warnAt: thresholds.warnAt,
    compactAt: thresholds.compactAt,
    blockAt: thresholds.blockAt,
    status,
    mode: input.context?.mode ?? 'observe',
    compacted: input.compacted,
    agentId: input.request.agentId,
  }
}

export function shouldAutoCompact(event: ContextUsageEvent): boolean {
  return event.mode === 'compact' && event.status !== 'ok' && event.status !== 'warning'
}

export function shouldBlockContext(event: ContextUsageEvent): boolean {
  return event.mode === 'block' && event.status === 'blocked'
}

async function estimateTokens(
  adapter: ModelAdapter,
  text: string,
  model?: string,
): Promise<number> {
  if (adapter.countTokens) {
    try {
      return await adapter.countTokens({ text, model })
    } catch {
      // Fall back to a stable local estimate; token counting must not block execution.
    }
  }
  return roughTokenEstimate(text)
}

function roughTokenEstimate(text: string): number {
  if (!text) return 0
  const ascii = text.match(/[\x00-\x7F]/g)?.length ?? 0
  const nonAscii = text.length - ascii
  return Math.ceil(ascii / 4 + nonAscii * 1.2)
}

function resolveThresholds(context?: ContextRuntimeOptions): {
  maxInputTokens?: number
  warnAt?: number
  compactAt?: number
  blockAt?: number
} {
  const maxInputTokens = context?.maxInputTokens
  return {
    maxInputTokens,
    warnAt: context?.warnAt ?? scaled(maxInputTokens, 0.8),
    compactAt: context?.compactAt ?? scaled(maxInputTokens, 0.9),
    blockAt: context?.blockAt ?? scaled(maxInputTokens, 0.98),
  }
}

function scaled(value: number | undefined, factor: number): number | undefined {
  return value === undefined ? undefined : Math.floor(value * factor)
}

function resolveStatus(
  tokens: number,
  thresholds: { warnAt?: number; compactAt?: number; blockAt?: number },
): ContextUsageEvent['status'] {
  if (thresholds.blockAt !== undefined && tokens >= thresholds.blockAt) return 'blocked'
  if (thresholds.compactAt !== undefined && tokens >= thresholds.compactAt) return 'compact'
  if (thresholds.warnAt !== undefined && tokens >= thresholds.warnAt) return 'warning'
  return 'ok'
}
