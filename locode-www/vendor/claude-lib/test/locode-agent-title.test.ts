import { describe, expect, it } from 'vitest'
import {
  canApplyAutoSessionTitle,
  canRequestAutoSessionTitle,
  hashSessionTitlePrompt,
  runtimeContextOptions,
} from '../packages/locode-bridge/src/LocodeAgentPanel.js'
import type { ModelOptions, ModelSelection } from '../packages/web-ui/src/chat/modelOptions.js'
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

describe('locode agent context budget', () => {
  it('caps large model context windows at 200k input tokens and enables auto compact', () => {
    expect(runtimeContextOptions(
      modelOptions({
        contextWindowTokens: 256_000,
        outputReserveTokens: 20_000,
      }),
      selection(),
    )).toMatchObject({
      maxInputTokens: 200_000,
      warnAt: 150_000,
      compactAt: 187_000,
      mode: 'compact',
      compact: { summaryMode: 'model-first' },
    })
  })

  it('uses smaller model context windows instead of the 200k cap', () => {
    expect(runtimeContextOptions(
      modelOptions({
        contextWindowTokens: 64_000,
        outputReserveTokens: 8_000,
        autoCompactBufferTokens: 4_000,
      }),
      selection(),
    )).toMatchObject({
      maxInputTokens: 56_000,
      warnAt: 42_000,
      compactAt: 52_000,
      mode: 'compact',
    })
  })

  it('defaults to 200k when model context metadata is missing', () => {
    expect(runtimeContextOptions(modelOptions(), selection())).toMatchObject({
      maxInputTokens: 200_000,
      compactAt: 187_000,
      mode: 'compact',
    })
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

function selection(): ModelSelection {
  return { provider: 'openai', model: 'gpt-test' }
}

function modelOptions(
  context: {
    contextWindowTokens?: number
    outputReserveTokens?: number
    autoCompactBufferTokens?: number
  } = {},
): ModelOptions {
  return {
    defaultProvider: 'openai',
    defaultModel: 'gpt-test',
    providers: [
      {
        provider: 'openai',
        models: ['gpt-test'],
        defaultModel: 'gpt-test',
        ...context,
      },
    ],
  }
}
