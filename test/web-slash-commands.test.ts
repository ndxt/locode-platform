import { beforeEach, describe, expect, it } from 'vitest'
import {
  buildSlashSuggestions,
  findSlashCommand,
  formatContextUsage,
  getLatestContextUsage,
  insertSlashCommand,
  parseSlashCommand,
} from '../apps/web/src/chat/slashCommands.js'
import { useAppStore } from '../apps/web/src/store.js'

describe('web slash commands', () => {
  it('parses local, runtime, unknown, and normal messages', () => {
    expect(parseSlashCommand('/context')).toEqual({ type: 'local', command: 'context' })
    expect(parseSlashCommand('  /compact now')).toEqual({ type: 'local', command: 'compact' })
    expect(parseSlashCommand('/help')).toEqual({ type: 'local', command: 'help' })
    expect(parseSlashCommand('/plan investigate')).toEqual({ type: 'runtime', command: 'plan' })
    expect(parseSlashCommand('/exit-plan')).toEqual({ type: 'runtime', command: 'exit-plan' })
    expect(parseSlashCommand('/missing')).toEqual({ type: 'unknown', command: 'missing' })
    expect(parseSlashCommand('hello /context')).toEqual({ type: 'message' })
  })

  it('finds, inserts, and filters slash command suggestions', () => {
    const match = findSlashCommand('/co', 3)
    expect(match).toEqual({ query: 'co', start: 0, end: 3 })
    expect(insertSlashCommand('/co', match!, '/context')).toBe('/context ')
    expect(buildSlashSuggestions('comp', false).map(item => item.command)).toEqual(['/compact'])
    expect(buildSlashSuggestions('comp', true)[0]).toMatchObject({ command: '/compact', disabled: true })
  })

  it('formats missing and available context usage', () => {
    expect(formatContextUsage(undefined)).toContain('No context usage')
    expect(formatContextUsage({
      status: 'ok',
      messageCount: 2,
      inputTokensEstimate: 1234,
      maxInputTokens: 8000,
      mode: 'observe',
    })).toContain('Input tokens: 1,234 / 8,000')
  })
})

describe('web slash command store helpers', () => {
  beforeEach(() => {
    useAppStore.setState({
      timelineItems: [],
      rawEvents: [],
      pendingPermission: undefined,
      running: false,
    })
  })

  it('appends local system messages', () => {
    useAppStore.getState().addLocalSystemMessage('Context usage', 'Status: ok')
    expect(useAppStore.getState().timelineItems).toEqual([
      expect.objectContaining({
        type: 'system',
        title: 'Context usage',
        detail: 'Status: ok',
      }),
    ])
  })

  it('reads latest context usage from timeline or raw events', () => {
    useAppStore.getState().addRuntimeEvent({
      type: 'context_usage',
      sessionId: 's1',
      messageCount: 3,
      bodyChars: 20,
      toolResultChars: 5,
      inputTokensEstimate: 1200,
      maxInputTokens: 4000,
      status: 'warning',
      mode: 'observe',
    })
    expect(getLatestContextUsage(
      useAppStore.getState().timelineItems,
      useAppStore.getState().rawEvents,
    )).toMatchObject({
      status: 'warning',
      messageCount: 3,
      inputTokensEstimate: 1200,
    })
  })
})
