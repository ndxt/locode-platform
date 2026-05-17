import { describe, expect, it } from 'vitest'
import { resolveModelOptions } from '../apps/web-api/src/modelOptions.js'
import {
  buildAtSuggestions,
  fileToAttachment,
  findAtMention,
  historyRecordToAttachment,
  insertAtMention,
  normalizeModelOptions,
} from '../packages/web-ui/src/index.js'
import type { RuntimeAttachment } from '@local/claude-code-agent-runtime/browser'
import type { WebAttachmentRecord } from '../packages/web/src/index.js'

describe('web model options', () => {
  it('builds provider and model options from env', () => {
    const options = resolveModelOptions({
      AI_PROVIDERS: 'centit,qwen',
      AI_PROVIDER: 'qwen',
      CENTIT_MODELS: 'centit-a, centit-b',
      QWEN_BLOCK_MODEL: 'qwen-coder',
      QWEN_MODELS: 'qwen-a,qwen-b',
    })

    expect(options.defaultProvider).toBe('qwen')
    expect(options.defaultModel).toBe('qwen-coder')
    expect(options.providers).toEqual([
      { provider: 'centit', models: ['centit-a', 'centit-b'], defaultModel: 'centit-a' },
      { provider: 'qwen', models: ['qwen-coder', 'qwen-a', 'qwen-b'], defaultModel: 'qwen-coder' },
    ])
  })

  it('falls back to openai when provider env is absent', () => {
    expect(resolveModelOptions({}).providers[0]).toMatchObject({
      provider: 'openai',
      defaultModel: 'gpt-4.1-mini',
    })
  })

  it('uses the Anthropic fallback model when the provider API format is anthropic', () => {
    const options = resolveModelOptions({
      AI_PROVIDERS: 'anthropic',
      AI_PROVIDER: 'anthropic',
      ANTHROPIC_API_FORMAT: 'anthropic',
    })

    expect(options.defaultProvider).toBe('anthropic')
    expect(options.defaultModel).toBe('claude-sonnet-4-20250514')
    expect(options.providers).toEqual([{
      provider: 'anthropic',
      models: ['claude-sonnet-4-20250514'],
      defaultModel: 'claude-sonnet-4-20250514',
    }])
  })

  it('normalizes unknown frontend payloads', () => {
    expect(normalizeModelOptions({
      defaultProvider: 'custom',
      defaultModel: 'custom-model',
      providers: [{ provider: 'custom', models: ['custom-model'] }],
    })).toMatchObject({
      defaultProvider: 'custom',
      defaultModel: 'custom-model',
    })
  })
})

describe('web @ suggestions', () => {
  const historyRecord: WebAttachmentRecord = {
    id: 'att1',
    sessionId: 'session1',
    hash: 'hash',
    type: 'document',
    name: 'notes.md',
    mimeType: 'text/markdown',
    size: 10,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    blobPath: 'idb://attachments/att1/blob',
    textPath: 'idb://attachments/att1/text',
    textChars: 10,
    textExtracted: true,
    sessions: ['session1'],
    summary: 'release notes',
    text: 'hello',
  }

  it('finds and replaces @ mentions', () => {
    const text = 'read @src'
    const match = findAtMention(text, text.length)
    expect(match).toEqual({ query: 'src', start: 5, end: 9 })
    expect(insertAtMention(text, match!, '/workspace/src/app.ts')).toBe('read @/workspace/src/app.ts ')
  })

  it('builds workspace and history attachment suggestions', () => {
    const suggestions = buildAtSuggestions({
      files: [{ name: 'app.ts', path: '/workspace/src/app.ts', isFile: true, isDirectory: false }],
      attachments: [historyRecord],
      query: 'notes',
    })

    expect(suggestions).toHaveLength(1)
    expect(suggestions[0]).toMatchObject({ type: 'attachment_history', label: 'notes.md' })
    expect(historyRecordToAttachment(historyRecord)).toMatchObject({
      uri: 'idb://attachments/att1/text',
      metadata: { source: 'history', attachmentId: 'att1', contentHash: 'hash' },
    })
    expect(fileToAttachment({ name: 'app.ts', path: '/workspace/src/app.ts', isFile: true, isDirectory: false })).toMatchObject({
      uri: '/workspace/src/app.ts',
      metadata: { source: 'workspace', path: '/workspace/src/app.ts' },
    })
  })

  it('includes current composer attachments in @ suggestions', () => {
    const currentAttachment: RuntimeAttachment = {
      type: 'document',
      name: '待办事项跟踪管理系统需求描述.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      data: new Uint8Array([1, 2, 3]),
      metadata: { source: 'uploaded', contentHash: 'same-hash', lastModified: 1, size: 3 },
    }

    const suggestions = buildAtSuggestions({
      files: [],
      attachments: [{
        ...historyRecord,
        id: 'att2',
        hash: 'same-hash',
        name: '待办事项跟踪管理系统需求描述.docx',
      }],
      currentAttachments: [currentAttachment],
      query: '待办',
    })

    expect(suggestions).toHaveLength(1)
    expect(suggestions[0]).toMatchObject({
      type: 'current_attachment',
      label: '待办事项跟踪管理系统需求描述.docx',
      attachment: currentAttachment,
    })
  })
})
