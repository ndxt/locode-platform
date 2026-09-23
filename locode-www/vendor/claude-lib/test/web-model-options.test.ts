import { describe, expect, it } from 'vitest';
import { resolveModelOptions } from '../apps/web-api/src/modelOptions.js';
import {
  buildAtSuggestions,
  fileToAttachment,
  findAtMention,
  historyRecordToAttachment,
  insertAtMention,
  modelContextForSelection,
  normalizeModelOptions,
} from '../packages/web-ui/src/index.js';
import { contextRuntimeOptionsForSelection } from '../apps/web/src/app/contextBudget.js';
import type { RuntimeAttachment } from '@local/claude-code-agent-runtime/browser';
import type { WebAttachmentRecord } from '../packages/web/src/index.js';

describe('web model options', () => {
  it('preserves configured Go windows, image support and request formats through normalization', () => {
    const options = normalizeModelOptions(
      resolveModelOptions({
        AI_PROVIDERS: 'go,anthropic-compatible',
        AI_PROVIDER: 'go',
        GO_MODELS: 'deepseek-v4.1-flash,mimo-v2.6-flash',
        ANTHROPIC_COMPATIBLE_API_FORMAT: 'anthropic',
        ANTHROPIC_COMPATIBLE_MODEL: 'claude-test',
        MODEL_CONTEXT_CONFIG_JSON: JSON.stringify({
          'go/deepseek-v4.1-flash': {
            contextWindowTokens: 1_000_000,
            outputReserveTokens: 20_000,
            modalities: ['text', 'image'],
          },
          'go/mimo-v2.6-flash': {
            contextWindowTokens: 1_048_576,
            outputReserveTokens: 20_000,
            modalities: ['text', 'image'],
          },
        }),
      }),
    );
    expect(options.providers.find((provider) => provider.provider === 'go')?.apiFormat).toBe(
      'openai',
    );
    expect(
      options.providers.find((provider) => provider.provider === 'anthropic-compatible')?.apiFormat,
    ).toBe('anthropic');
    for (const [model, contextWindowTokens] of [
      ['deepseek-v4.1-flash', 1_000_000],
      ['mimo-v2.6-flash', 1_048_576],
    ] as const) {
      expect(modelContextForSelection(options, { provider: 'go', model })).toMatchObject({
        contextWindowTokens,
        outputReserveTokens: 20_000,
        modalities: ['text', 'image'],
      });
    }
  });

  it('builds provider and model options from env', () => {
    const options = resolveModelOptions({
      AI_PROVIDERS: 'centit,qwen',
      AI_PROVIDER: 'qwen',
      CENTIT_MODELS: 'centit-a, centit-b',
      QWEN_BLOCK_MODEL: 'qwen-coder@0.5',
      QWEN_MODELS: 'qwen-a@0.2,qwen-b',
      MODEL_PRICING_JSON: JSON.stringify({
        'qwen-coder': {
          currency: 'CNY',
          inputMissPerMillion: 2,
          inputHitPerMillion: 0.4,
          outputPerMillion: 12,
        },
        'qwen-a': {
          currency: 'CNY',
          tiers: [
            {
              maxInputTokens: 256000,
              inputMissPerMillion: 1.2,
              inputHitPerMillion: 0.24,
              outputPerMillion: 7.2,
            },
            {
              maxInputTokens: 1000000,
              inputMissPerMillion: 4.8,
              inputHitPerMillion: 0.96,
              outputPerMillion: 28.8,
            },
          ],
        },
      }),
    });

    expect(options.defaultProvider).toBe('qwen');
    expect(options.defaultModel).toBe('qwen-coder');
    expect(
      options.providers.map((provider) => ({
        provider: provider.provider,
        models: provider.models,
        defaultModel: provider.defaultModel,
      })),
    ).toEqual([
      { provider: 'centit', models: ['centit-a', 'centit-b'], defaultModel: 'centit-a' },
      { provider: 'qwen', models: ['qwen-coder', 'qwen-a', 'qwen-b'], defaultModel: 'qwen-coder' },
    ]);
    expect(options.providers[1]).toMatchObject({
      contextWindowTokens: 256_000,
      outputReserveTokens: 20_000,
      autoCompactBufferTokens: 13_000,
      modelContexts: {
        'qwen-coder': {
          contextWindowTokens: 256_000,
          outputReserveTokens: 20_000,
          autoCompactBufferTokens: 13_000,
          creditMultiplier: 0.5,
          pricing: {
            currency: 'CNY',
            matchedModel: 'qwen-coder',
            inputMissPerMillion: 2,
            inputHitPerMillion: 0.4,
            outputPerMillion: 12,
          },
        },
        'qwen-a': {
          contextWindowTokens: 256_000,
          outputReserveTokens: 20_000,
          autoCompactBufferTokens: 13_000,
          creditMultiplier: 0.2,
          pricing: {
            currency: 'CNY',
            matchedModel: 'qwen-a',
            tiers: [
              {
                maxInputTokens: 256000,
                inputMissPerMillion: 1.2,
                inputHitPerMillion: 0.24,
                outputPerMillion: 7.2,
              },
              {
                maxInputTokens: 1000000,
                inputMissPerMillion: 4.8,
                inputHitPerMillion: 0.96,
                outputPerMillion: 28.8,
              },
            ],
          },
        },
        'qwen-b': {
          contextWindowTokens: 256_000,
          outputReserveTokens: 20_000,
          autoCompactBufferTokens: 13_000,
          creditMultiplier: 1,
        },
      },
    });
    expect(
      contextRuntimeOptionsForSelection(options, {
        provider: 'qwen',
        model: 'qwen-coder',
      }),
    ).toMatchObject({
      maxInputTokens: 236_000,
      compactAt: 223_000,
      warnAt: 216_000,
      blockAt: 233_000,
      mode: 'compact',
    });
  });

  it('keeps invalid model multipliers as model names with default multiplier', () => {
    const options = resolveModelOptions({
      AI_PROVIDERS: 'qwen',
      AI_PROVIDER: 'qwen',
      QWEN_MODELS: 'qwen@preview,qwen-zero@0,qwen-pro',
    });

    expect(options.providers[0]?.models).toEqual(['qwen@preview', 'qwen-zero@0', 'qwen-pro']);
    expect(options.providers[0]?.modelContexts?.['qwen@preview']?.creditMultiplier).toBe(1);
    expect(options.providers[0]?.modelContexts?.['qwen-zero@0']?.creditMultiplier).toBe(1);
    expect(options.providers[0]?.modelContexts?.['qwen-pro']?.creditMultiplier).toBe(1);
  });

  it('uses runtime model env as the default provider model option', () => {
    const options = resolveModelOptions({
      AI_PROVIDER: 'openai',
      AGENT_RUNTIME_MODEL: 'runtime-chat-model',
      MODEL: 'generic-chat-model',
    });

    expect(options.defaultProvider).toBe('openai');
    expect(options.defaultModel).toBe('runtime-chat-model');
    expect(options.providers[0]).toMatchObject({
      provider: 'openai',
      models: ['runtime-chat-model', 'generic-chat-model'],
      defaultModel: 'runtime-chat-model',
    });
  });

  it('falls back to openai when provider env is absent', () => {
    expect(resolveModelOptions({}).providers[0]).toMatchObject({
      provider: 'openai',
      defaultModel: 'gpt-4.1-mini',
    });
  });

  it('uses the Anthropic fallback model when the provider API format is anthropic', () => {
    const options = resolveModelOptions({
      AI_PROVIDERS: 'anthropic',
      AI_PROVIDER: 'anthropic',
      ANTHROPIC_API_FORMAT: 'anthropic',
    });

    expect(options.defaultProvider).toBe('anthropic');
    expect(options.defaultModel).toBe('claude-sonnet-4-20250514');
    expect(options.providers).toMatchObject([
      {
        provider: 'anthropic',
        models: ['claude-sonnet-4-20250514'],
        defaultModel: 'claude-sonnet-4-20250514',
      },
    ]);
  });

  it('applies model context metadata with model JSON taking priority', () => {
    const options = resolveModelOptions({
      AI_PROVIDERS: 'qwen',
      AI_PROVIDER: 'qwen',
      QWEN_MODELS: 'qwen-coder,qwen-long',
      MODEL_CONTEXT_WINDOW_TOKENS: '180000',
      QWEN_CONTEXT_WINDOW_TOKENS: '100000',
      QWEN_OUTPUT_RESERVE_TOKENS: '10000',
      MODEL_CONTEXT_CONFIG: JSON.stringify({
        'qwen/qwen-coder': {
          contextWindowTokens: 64000,
          autoCompactBufferTokens: 8000,
        },
      }),
    });

    const provider = options.providers[0]!;
    expect(provider).toMatchObject({
      contextWindowTokens: 100000,
      outputReserveTokens: 10000,
      autoCompactBufferTokens: 13000,
    });
    expect(provider.modelContexts?.['qwen-coder']).toEqual({
      contextWindowTokens: 64000,
      outputReserveTokens: 10000,
      autoCompactBufferTokens: 8000,
      creditMultiplier: 1,
    });
    expect(provider.modelContexts?.['qwen-long']).toEqual({
      contextWindowTokens: 100000,
      outputReserveTokens: 10000,
      autoCompactBufferTokens: 13000,
      creditMultiplier: 1,
    });
  });

  it('normalizes unknown frontend payloads', () => {
    const options = normalizeModelOptions({
      defaultProvider: 'custom',
      defaultModel: 'custom-model',
      providers: [
        {
          provider: 'custom',
          models: ['custom-model'],
          contextWindowTokens: 50000,
          outputReserveTokens: 5000,
          autoCompactBufferTokens: 3000,
          modelContexts: {
            'custom-model': { contextWindowTokens: 40000 },
          },
        },
      ],
    });
    expect(options).toMatchObject({
      defaultProvider: 'custom',
      defaultModel: 'custom-model',
    });
    expect(
      modelContextForSelection(options, {
        provider: 'custom',
        model: 'custom-model',
      }),
    ).toEqual({
      contextWindowTokens: 40000,
      outputReserveTokens: 5000,
      autoCompactBufferTokens: 3000,
    });
    expect(
      contextRuntimeOptionsForSelection(options, {
        provider: 'custom',
        model: 'custom-model',
      }),
    ).toMatchObject({
      maxInputTokens: 35000,
      compactAt: 32000,
      warnAt: 25000,
      blockAt: 32000,
      mode: 'compact',
    });
  });
});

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
  };

  it('finds and replaces @ mentions', () => {
    const text = 'read @src';
    const match = findAtMention(text, text.length);
    expect(match).toEqual({ query: 'src', start: 5, end: 9 });
    expect(insertAtMention(text, match!, '/workspace/src/app.ts')).toBe(
      'read @/workspace/src/app.ts ',
    );
  });

  it('builds workspace and history attachment suggestions', () => {
    const suggestions = buildAtSuggestions({
      files: [{ name: 'app.ts', path: '/workspace/src/app.ts', isFile: true, isDirectory: false }],
      attachments: [historyRecord],
      query: 'notes',
    });

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({ type: 'attachment_history', label: 'notes.md' });
    expect(historyRecordToAttachment(historyRecord)).toMatchObject({
      uri: 'idb://attachments/att1/text',
      metadata: { source: 'history', attachmentId: 'att1', contentHash: 'hash' },
    });
    expect(
      fileToAttachment({
        name: 'app.ts',
        path: '/workspace/src/app.ts',
        isFile: true,
        isDirectory: false,
      }),
    ).toMatchObject({
      uri: '/workspace/src/app.ts',
      metadata: { source: 'workspace', path: '/workspace/src/app.ts' },
    });
  });

  it('includes current composer attachments in @ suggestions', () => {
    const currentAttachment: RuntimeAttachment = {
      type: 'document',
      name: '待办事项跟踪管理系统需求描述.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      data: new Uint8Array([1, 2, 3]),
      metadata: { source: 'uploaded', contentHash: 'same-hash', lastModified: 1, size: 3 },
    };

    const suggestions = buildAtSuggestions({
      files: [],
      attachments: [
        {
          ...historyRecord,
          id: 'att2',
          hash: 'same-hash',
          name: '待办事项跟踪管理系统需求描述.docx',
        },
      ],
      currentAttachments: [currentAttachment],
      query: '待办',
    });

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({
      type: 'current_attachment',
      label: '待办事项跟踪管理系统需求描述.docx',
      attachment: currentAttachment,
    });
  });
});
