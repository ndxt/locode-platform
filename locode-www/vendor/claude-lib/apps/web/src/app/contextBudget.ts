import type { ContextRuntimeOptions } from '@local/claude-code-agent-runtime/browser'
import {
  modelContextForSelection,
  type ModelOptions,
  type ModelSelection,
} from '@local/claude-code-agent-web-ui'

const DEFAULT_CONTEXT_WINDOW_TOKENS = 256_000
const DEFAULT_OUTPUT_RESERVE_TOKENS = 20_000
const DEFAULT_AUTO_COMPACT_BUFFER_TOKENS = 13_000
const WARNING_BUFFER_TOKENS = 7_000
const BLOCKING_BUFFER_TOKENS = 3_000

export function contextRuntimeOptionsForSelection(
  options: ModelOptions,
  selection: ModelSelection,
): ContextRuntimeOptions {
  const metadata = modelContextForSelection(options, selection)
  const contextWindowTokens = positive(metadata?.contextWindowTokens) ?? DEFAULT_CONTEXT_WINDOW_TOKENS
  const outputReserveTokens = Math.min(
    positive(metadata?.outputReserveTokens) ?? DEFAULT_OUTPUT_RESERVE_TOKENS,
    Math.max(0, contextWindowTokens - 1),
  )
  const autoCompactBufferTokens = positive(metadata?.autoCompactBufferTokens) ?? DEFAULT_AUTO_COMPACT_BUFFER_TOKENS
  const maxInputTokens = Math.max(1, contextWindowTokens - outputReserveTokens)
  const compactAt = Math.max(1, maxInputTokens - autoCompactBufferTokens)
  const warnAt = Math.max(1, compactAt - WARNING_BUFFER_TOKENS)
  const blockAt = Math.max(1, maxInputTokens - BLOCKING_BUFFER_TOKENS)
  return {
    maxInputTokens,
    warnAt,
    compactAt,
    blockAt,
    mode: 'compact',
    compact: { summaryMode: 'model-first' },
  }
}

function positive(value: number | undefined): number | undefined {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : undefined
}
