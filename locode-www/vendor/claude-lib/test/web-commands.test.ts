import { beforeEach, describe, expect, it, vi } from 'vitest'
import { changeLanguage } from '@shenbi/i18n'
import {
  buildCommandSuggestions,
  findCommandMatch,
  formatContextUsage,
  formatCommandHelp,
  formatStatus,
  getCommandArgumentHint,
  getLatestContextUsage,
  insertCommand,
  parseWebCommand,
  runWebCommand,
  type CommandRunnerContext,
} from '../packages/web-ui/src/index.js'
import { useAppStore } from '../apps/web/src/store.js';
import { createClaudeCodeAgentRuntime } from '../packages/node/src/index.js';
import { createNodeWorkspaceAdapter } from '../packages/node/src/adapters/workspace.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { autoPermission, collect, createTempWorkspace, ScriptedModel } from './helpers.js';

beforeEach(async () => {
  await changeLanguage('en-US')
})

describe('web command search', () => {
  it('parses known, runtime, unknown, aliases, and normal messages', () => {
    expect(parseWebCommand('/context')).toMatchObject({ type: 'known', command: 'context', args: '' })
    expect(parseWebCommand('  /compact keep plan')).toMatchObject({ type: 'known', command: 'compact', args: 'keep plan' })
    expect(parseWebCommand('/h')).toMatchObject({ type: 'known', command: 'h' })
    expect(parseWebCommand('/plan investigate')).toMatchObject({
      type: 'known',
      command: 'plan',
      args: 'investigate',
      definition: expect.objectContaining({ kind: 'runtime' }),
    })
    expect(parseWebCommand('/missing')).toEqual({ type: 'unknown', command: 'missing', args: '' })
    expect(parseWebCommand('hello /context')).toEqual({ type: 'message' })
  })

  it('finds, inserts, ranks, and disables commands', () => {
    const match = findCommandMatch('/co', 3)
    expect(match).toEqual({ query: 'co', start: 0, end: 3 })
    expect(insertCommand('/co', match!, '/context')).toBe('/context ')
    expect(buildCommandSuggestions('s', false).map(item => item.command).slice(0, 3)).toContain('/status')
    expect(buildCommandSuggestions('comp', true)[0]).toMatchObject({
      command: '/compact',
      disabled: true,
      disabledReason: 'Unavailable while the agent is running',
    })
  })

  it('shows argument hints after command selection', () => {
    expect(getCommandArgumentHint('/compact ')).toBe('/compact [instructions]')
    expect(getCommandArgumentHint('/plan ')).toBe('/plan [instruction|status|off]')
    expect(getCommandArgumentHint('hello')).toBeUndefined()
  })

  it('formats command help by category', () => {
    const help = formatCommandHelp()
    expect(help).toContain('/status')
    expect(help).toContain('/plan [instruction|status|off]')
    expect(help).toContain('[workspace]')
  })
})

describe('web command runner', () => {
  beforeEach(() => {
    useAppStore.setState({
      timelineItems: [],
      rawEvents: [],
      pendingPermission: undefined,
      running: false,
    })
  })

  it('appends local system messages and context cards', async () => {
    const context = createRunnerContext()
    await runWebCommand(parseWebCommand('/help'), context)
    expect(useAppStore.getState().timelineItems[0]).toMatchObject({ type: 'system', title: 'Web commands' })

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
    const usage = getLatestContextUsage(useAppStore.getState().timelineItems, useAppStore.getState().rawEvents)
    await runWebCommand(parseWebCommand('/context'), createRunnerContext({ latestContextUsage: usage }))
    expect(useAppStore.getState().timelineItems.at(-1)).toMatchObject({
      type: 'context',
      status: 'warning',
      inputTokensEstimate: 1200,
    })
  })

  it('returns runtime commands without local execution', async () => {
    const result = await runWebCommand(parseWebCommand('/plan status'), createRunnerContext())
    expect(result).toEqual({ type: 'runtime', input: '/plan status' })
  })

  it('formats missing and available context and status', () => {
    expect(formatContextUsage(undefined)).toContain('No context usage')
    expect(formatContextUsage({
      status: 'ok',
      messageCount: 2,
      inputTokensEstimate: 1234,
      maxInputTokens: 8000,
      compactAt: 7000,
      mode: 'observe',
    })).toContain('Input tokens: 1,234 / 8,000')
    expect(formatContextUsage({
      status: 'ok',
      messageCount: 2,
      inputTokensEstimate: 1234,
      maxInputTokens: 8000,
      compactAt: 7000,
      mode: 'observe',
    })).toContain('Auto-compact at: 7,000')
    expect(formatStatus(createRunnerContext())).toContain('Model: openai/gpt-test')
  })

  it('starts a fresh runtime session after confirmation while retaining the old transcript', async () => {
    const workspace = await createTempWorkspace();
    const storage = createMemoryStorageAdapter();
    const previousMessages = Array.from({ length: 127 }, (_, index) => ({
      id: `old-${index}`,
      role: index % 2 === 0 ? ('user' as const) : ('assistant' as const),
      content: `Old task ${index}: ${'history '.repeat(1100)}`,
    }));
    await storage.writeTranscript!('old-session', previousMessages, { cwd: workspace.cwd });
    const requests: string[][] = [];
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: {
        workspace: createNodeWorkspaceAdapter(workspace.cwd),
        storage,
        permissions: autoPermission(),
        model: new ScriptedModel(async function* (request) {
          requests.push(request.messages.map((message) => message.content));
          yield { type: 'text_delta', text: 'Ready' };
          yield { type: 'message_stop', stopReason: 'end_turn' };
        }),
      },
      context: { mode: 'block', maxInputTokens: 236_000 },
    });
    try {
      let session = await runtime.createSession({
        cwd: workspace.cwd,
        sessionId: 'old-session',
        resume: true,
      });
      expect(await session.getMessages()).toHaveLength(127);
      const context = createRunnerContext({ confirm: () => true });
      context.actions.startNewSession = vi.fn(async () => {
        await session.dispose();
        session = await runtime.createSession({ cwd: workspace.cwd, resume: false });
        useAppStore.getState().clearConversation();
      });
      await runWebCommand(parseWebCommand('/clear'), context);
      expect(context.actions.startNewSession).toHaveBeenCalledWith(undefined);
      expect(session.id).not.toBe('old-session');
      expect(await session.getMessages()).toEqual([]);
      await collect(session.send('Check the parameters in the current API.'));
      expect(requests).toHaveLength(1);
      expect(requests[0]).toEqual(['Check the parameters in the current API.']);
      expect(await storage.readTranscript('old-session')).toEqual(previousMessages);
      const restored = await runtime.createSession({
        cwd: workspace.cwd,
        sessionId: 'old-session',
        resume: true,
      });
      expect(await restored.getMessages()).toEqual(previousMessages);
    } finally {
      await runtime.dispose();
      await workspace.cleanup();
    }
  });

  it('passes the old session title to the host instead of only clearing the view', async () => {
    useAppStore.getState().addLocalSystemMessage('Before');
    const context = createRunnerContext({ confirm: () => true });
    await runWebCommand(parseWebCommand('/clear old task'), context);
    expect(context.actions.startNewSession).toHaveBeenCalledWith('old task');
    expect(useAppStore.getState().timelineItems.at(-1)).toMatchObject({
      type: 'system',
      title: 'New session started',
    });
  });

  it('does not change sessions when canceled or while running', async () => {
    const canceled = createRunnerContext({ confirm: () => false });
    await runWebCommand(parseWebCommand('/clear'), canceled);
    expect(canceled.actions.startNewSession).not.toHaveBeenCalled();
    const running = createRunnerContext({ running: true, confirm: () => true });
    await runWebCommand(parseWebCommand('/reset'), running);
    expect(running.actions.startNewSession).not.toHaveBeenCalled();
  });

  it('does not report success if the host cannot start a new session', async () => {
    const context = createRunnerContext({ confirm: () => true });
    context.actions.startNewSession = vi.fn().mockRejectedValue(new Error('Session failed'));
    await expect(runWebCommand(parseWebCommand('/new'), context)).rejects.toThrow('Session failed');
    expect(useAppStore.getState().timelineItems).toEqual([]);
  });

  it('localizes context reset confirmation and result', async () => {
    await changeLanguage('zh-CN');
    const confirm = vi.fn(() => true);
    await runWebCommand(parseWebCommand('/clear'), createRunnerContext({ confirm }));
    expect(confirm).toHaveBeenCalledWith(
      '开启一个上下文为空的新会话？当前会话将保留在历史记录中。',
    );
    expect(useAppStore.getState().timelineItems.at(-1)).toMatchObject({
      type: 'system',
      title: '已开启新会话',
    });
  });
})

function createRunnerContext(overrides: Partial<CommandRunnerContext> = {}): CommandRunnerContext {
  return {
    host: undefined,
    hostReady: true,
    hostStatus: 'ready',
    sessionId: 's1',
    running: false,
    provider: 'openai',
    model: 'gpt-test',
    modelOptions: {
      defaultProvider: 'openai',
      defaultModel: 'gpt-test',
      providers: [{ provider: 'openai', models: ['gpt-test', 'gpt-other'], defaultModel: 'gpt-test' }],
    },
    attachmentCount: 0,
    workspaceFileCount: 2,
    workspaceFiles: [
      { name: 'README.md', path: '/workspace/README.md', isFile: true, isDirectory: false },
      { name: 'src', path: '/workspace/src', isFile: false, isDirectory: true },
    ],
    selectedFile: '/workspace/README.md',
    editorDirty: false,
    latestContextUsage: undefined,
    timelineItems: useAppStore.getState().timelineItems,
    rawEvents: useAppStore.getState().rawEvents,
    confirm: vi.fn(() => false),
    actions: {
      addUserMessage: useAppStore.getState().addUserMessage,
      addLocalSystemMessage: useAppStore.getState().addLocalSystemMessage,
      addLocalContextUsage: useAppStore.getState().addLocalContextUsage,
      addRuntimeEvent: useAppStore.getState().addRuntimeEvent,
      startNewSession: vi.fn(),
      applyModelSelection: vi.fn(),
      openModelSelector: vi.fn(),
      openFile: vi.fn(),
    },
    ...overrides,
  }
}
