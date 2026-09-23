import { describe, expect, it } from 'vitest';
import {
  canApplyAutoSessionTitle,
  canRequestAutoSessionTitle,
  hashSessionTitlePrompt,
  runtimeContextOptions,
  runtimeHostConfigurationKey,
} from '../packages/locode-bridge/src/LocodeAgentPanel.js';
import type { ModelOptions, ModelSelection } from '../packages/web-ui/src/chat/modelOptions.js';
import type { WebSessionRecord } from '../packages/web/src/database.js';

describe('locode agent session titles', () => {
  it('requests an automatic title for untitled sessions after transcript writes', () => {
    expect(canRequestAutoSessionTitle(sessionRecord())).toBe(true);
    expect(
      canRequestAutoSessionTitle(
        sessionRecord({
          firstPrompt: '生成库存管理接口',
          lastPrompt: '继续补充',
          messageCount: 4,
          messages: [{ role: 'user', content: '生成库存管理接口' }],
        }),
      ),
    ).toBe(true);
  });

  it('does not request or apply over manual or existing titles', () => {
    expect(
      canRequestAutoSessionTitle(
        sessionRecord({
          metadata: {
            locodeAgentTitle: '手动标题',
            locodeAgentTitleSource: 'manual',
          },
        }),
      ),
    ).toBe(false);
    expect(
      canRequestAutoSessionTitle(
        sessionRecord({
          metadata: {
            locodeAgentTitle: '自动标题',
            locodeAgentTitleSource: 'auto',
          },
        }),
      ),
    ).toBe(false);

    const promptHash = hashSessionTitlePrompt('生成库存管理接口');
    expect(
      canApplyAutoSessionTitle(
        sessionRecord({
          metadata: {
            locodeAgentTitle: '手动标题',
            locodeAgentTitleSource: 'manual',
          },
        }),
        promptHash,
      ),
    ).toBe(false);
  });

  it('applies to the current untitled session even after prior transcript writes', () => {
    const promptHash = hashSessionTitlePrompt('生成库存管理接口');

    expect(
      canApplyAutoSessionTitle(
        sessionRecord({
          firstPrompt: '<locode-context>projectName: demo</locode-context>\n\n生成库存管理接口',
          messageCount: 2,
          messages: [{ role: 'user', content: '生成库存管理接口' }],
        }),
        promptHash,
      ),
    ).toBe(true);

    expect(
      canApplyAutoSessionTitle(
        sessionRecord({
          firstPrompt: '生成采购管理接口',
          messageCount: 2,
          messages: [{ role: 'user', content: '生成采购管理接口' }],
        }),
        promptHash,
      ),
    ).toBe(true);
  });
});

describe('locode agent context budget', () => {
  it('uses the declared model window and compacts at eighty percent of the input budget', () => {
    expect(
      runtimeContextOptions(
        modelOptions({
          contextWindowTokens: 256_000,
          outputReserveTokens: 20_000,
        }),
        selection(),
      ),
    ).toMatchObject({
      maxInputTokens: 236_000,
      warnAt: 165_200,
      compactAt: 188_800,
      blockAt: 231_280,
      mode: 'compact',
      compact: { summaryMode: 'model-first', targetInputTokens: 141_600 },
    });
  });

  it('uses smaller model context windows with an output reserve', () => {
    expect(
      runtimeContextOptions(
        modelOptions({
          contextWindowTokens: 64_000,
          outputReserveTokens: 8_000,
          autoCompactBufferTokens: 4_000,
        }),
        selection(),
      ),
    ).toMatchObject({
      maxInputTokens: 56_000,
      warnAt: 39_200,
      compactAt: 44_800,
      mode: 'compact',
    });
  });

  it('defaults to 200k when model context metadata is missing', () => {
    expect(runtimeContextOptions(modelOptions(), selection())).toMatchObject({
      maxInputTokens: 200_000,
      compactAt: 160_000,
      mode: 'compact',
    });
  });

  it.each([
    [1_000_000, 980_000, 784_000, 588_000],
    [1_048_576, 1_028_576, 822_860, 617_145],
  ])('supports a %i token window', (window, maxInputTokens, compactAt, targetInputTokens) => {
    expect(
      runtimeContextOptions(
        modelOptions({
          contextWindowTokens: window,
          outputReserveTokens: 20_000,
        }),
        selection(),
      ),
    ).toMatchObject({
      maxInputTokens,
      compactAt,
      compact: { targetInputTokens },
    });
  });

  it('respects a larger compression buffer and orders the thresholds', () => {
    const budget = runtimeContextOptions(
      modelOptions({
        contextWindowTokens: 100_000,
        outputReserveTokens: 20_000,
        autoCompactBufferTokens: 40_000,
      }),
      selection(),
    );
    expect(budget).toMatchObject({ maxInputTokens: 80_000, warnAt: 40_000, compactAt: 40_000 });
    expect(budget.compact.targetInputTokens).toBeLessThan(budget.compactAt);
    expect(budget.blockAt).toBeGreaterThan(budget.compactAt);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -1, 0])(
    'falls back for invalid window %s',
    (window) => {
      expect(
        runtimeContextOptions(modelOptions({ contextWindowTokens: window }), selection())
          .maxInputTokens,
      ).toBe(200_000);
    },
  );

  it('keeps tiny windows valid even when the reserve exhausts the window', () => {
    expect(
      runtimeContextOptions(
        modelOptions({
          contextWindowTokens: 1,
          outputReserveTokens: 20_000,
        }),
        selection(),
      ),
    ).toMatchObject({ maxInputTokens: 1, warnAt: 1, compactAt: 1, blockAt: 1 });
  });

  it('recreates the runtime when the same model gets a new budget or request format', () => {
    const config: Parameters<typeof runtimeHostConfigurationKey>[1] = {
      engineId: 'claude',
      modelSelection: selection(),
      chatMode: 'assistant',
      subagentsEnabled: false,
      subagentRoleModels: {},
      subagentAvailableModels: [],
      thinkingEnabled: true,
      thinkingEffort: 'medium',
    };
    const oldBudget = runtimeContextOptions(modelOptions(), selection());
    const newBudget = runtimeContextOptions(
      modelOptions({ contextWindowTokens: 1_000_000 }),
      selection(),
    );
    expect(runtimeHostConfigurationKey('project', config, oldBudget, 'openai')).not.toBe(
      runtimeHostConfigurationKey('project', config, newBudget, 'openai'),
    );
    expect(runtimeHostConfigurationKey('project', config, newBudget, 'openai')).not.toBe(
      runtimeHostConfigurationKey('project', config, newBudget, 'anthropic'),
    );
  });
});

function sessionRecord(patch: Partial<WebSessionRecord> = {}): WebSessionRecord {
  const metadata = {
    locodeProjectId: 'project_1',
    ...(patch.metadata ?? {}),
  };
  return {
    sessionId: 'session_1',
    cwd: '/workspace',
    createdAt: '2026-05-19T00:00:00.000Z',
    updatedAt: '2026-05-19T00:00:00.000Z',
    messageCount: 0,
    messages: [],
    ...patch,
    metadata,
  };
}

function selection(): ModelSelection {
  return { provider: 'openai', model: 'gpt-test' };
}

function modelOptions(
  context: {
    contextWindowTokens?: number;
    outputReserveTokens?: number;
    autoCompactBufferTokens?: number;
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
  };
}
