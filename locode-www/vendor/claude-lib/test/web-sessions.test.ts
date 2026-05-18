import { describe, expect, it } from 'vitest'
import {
  fallbackSessionTitle,
  sanitizeGeneratedTitle,
  sessionRecordsToSummaries,
  sessionTitleFromRecord,
  titleSourceFromRecord,
  WEB_UI_TITLE_METADATA,
  WEB_UI_TITLE_SOURCE_METADATA,
} from '../apps/web/src/app/sessions.js'
import type { WebSessionRecord } from '../packages/web/src/index.js'

describe('web session metadata helpers', () => {
  it('uses manual or generated titles before prompt fallbacks', () => {
    const record = sessionRecord({
      metadata: {
        [WEB_UI_TITLE_METADATA]: 'Custom title',
        [WEB_UI_TITLE_SOURCE_METADATA]: 'user',
      },
      firstPrompt: 'first prompt',
    })

    expect(sessionTitleFromRecord(record)).toBe('Custom title')
    expect(titleSourceFromRecord(record)).toBe('user')
  })

  it('lists sessions for the current workspace by updated time', () => {
    const sessions = sessionRecordsToSummaries([
      sessionRecord({ sessionId: 'old', cwd: '/workspace', updatedAt: '2026-01-01T00:00:00.000Z' }),
      sessionRecord({ sessionId: 'other', cwd: '/other', updatedAt: '2026-01-03T00:00:00.000Z' }),
      sessionRecord({ sessionId: 'new', cwd: '/workspace/', updatedAt: '2026-01-02T00:00:00.000Z' }),
    ], '/workspace', 'new')

    expect(sessions.map(session => session.sessionId)).toEqual(['new', 'old'])
    expect(sessions[0]).toMatchObject({ active: true, title: 'New session' })
  })

  it('sanitizes generated and fallback titles', () => {
    expect(sanitizeGeneratedTitle('"Build the page"\nextra')).toBe('Build the page')
    expect(fallbackSessionTitle('  summarize   this workspace  ')).toBe('summarize this workspace')
  })
})

function sessionRecord(overrides: Partial<WebSessionRecord> = {}): WebSessionRecord {
  return {
    sessionId: 's1',
    cwd: '/workspace',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    messageCount: 0,
    messages: [],
    ...overrides,
  }
}
