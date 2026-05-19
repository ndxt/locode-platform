import { describe, expect, it } from 'vitest'
import {
  canApplyAutoSessionTitle,
  canRequestAutoSessionTitle,
  hashSessionTitlePrompt,
} from '../packages/locode-bridge/src/LocodeAgentPanel.js'
import type { WebSessionRecord } from '../packages/web/src/database.js'

describe('locode agent session titles', () => {
  it('requests an automatic title for untitled sessions after transcript writes', () => {
    expect(canRequestAutoSessionTitle(sessionRecord())).toBe(true)
    expect(canRequestAutoSessionTitle(sessionRecord({
      firstPrompt: '生成库存管理接口',
      lastPrompt: '继续补充',
      messageCount: 4,
      messages: [{ role: 'user', content: '生成库存管理接口' }],
    }))).toBe(true)
  })

  it('does not request or apply over manual or existing titles', () => {
    expect(canRequestAutoSessionTitle(sessionRecord({
      metadata: {
        locodeAgentTitle: '手动标题',
        locodeAgentTitleSource: 'manual',
      },
    }))).toBe(false)
    expect(canRequestAutoSessionTitle(sessionRecord({
      metadata: {
        locodeAgentTitle: '自动标题',
        locodeAgentTitleSource: 'auto',
      },
    }))).toBe(false)

    const promptHash = hashSessionTitlePrompt('生成库存管理接口')
    expect(canApplyAutoSessionTitle(sessionRecord({
      metadata: {
        locodeAgentTitle: '手动标题',
        locodeAgentTitleSource: 'manual',
      },
    }), promptHash)).toBe(false)
  })

  it('applies to the current untitled session even after prior transcript writes', () => {
    const promptHash = hashSessionTitlePrompt('生成库存管理接口')

    expect(canApplyAutoSessionTitle(sessionRecord({
      firstPrompt: '<locode-context>projectName: demo</locode-context>\n\n生成库存管理接口',
      messageCount: 2,
      messages: [{ role: 'user', content: '生成库存管理接口' }],
    }), promptHash)).toBe(true)

    expect(canApplyAutoSessionTitle(sessionRecord({
      firstPrompt: '生成采购管理接口',
      messageCount: 2,
      messages: [{ role: 'user', content: '生成采购管理接口' }],
    }), promptHash)).toBe(true)
  })
})

function sessionRecord(patch: Partial<WebSessionRecord> = {}): WebSessionRecord {
  const metadata = {
    locodeProjectId: 'project_1',
    ...(patch.metadata ?? {}),
  }
  return {
    sessionId: 'session_1',
    cwd: '/workspace',
    createdAt: '2026-05-19T00:00:00.000Z',
    updatedAt: '2026-05-19T00:00:00.000Z',
    messageCount: 0,
    messages: [],
    ...patch,
    metadata,
  }
}
