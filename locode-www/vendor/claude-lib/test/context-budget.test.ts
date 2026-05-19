import { describe, expect, it } from 'vitest'
import { shouldAutoCompact } from '../packages/core/src/runtime/contextBudget.js'
import type { ContextUsageEvent } from '../packages/core/src/protocol/events.js'

describe('context budget auto compact policy', () => {
  it('auto compacts blocked context usage when compact mode is enabled', () => {
    expect(shouldAutoCompact(contextUsage({ mode: 'compact', status: 'blocked' }))).toBe(true)
  })

  it('does not auto compact observed context usage', () => {
    expect(shouldAutoCompact(contextUsage({ mode: 'observe', status: 'blocked' }))).toBe(false)
  })
})

function contextUsage(patch: Pick<ContextUsageEvent, 'mode' | 'status'>): ContextUsageEvent {
  return {
    type: 'context_usage',
    sessionId: 'session_1',
    messageCount: 1,
    bodyChars: 100,
    toolResultChars: 0,
    inputTokensEstimate: 200_000,
    maxInputTokens: 200_000,
    warnAt: 150_000,
    compactAt: 187_000,
    blockAt: 196_000,
    ...patch,
  }
}
