import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatSnapshot } from '../packages/web-ui/src/chat/chatPanelTypes.js';
import type { WebUiEventBus } from '../packages/web-ui/src/protocol.js';
import type { AgentStreamEvent } from '../packages/core/src/protocol/events.js';
import { readCurrentSessionId } from '../packages/locode-bridge/src/currentSessionSelection.js';
import {
  LocodeAgentPanel,
  type LocodeAgentPanelProps,
} from '../packages/locode-bridge/src/LocodeAgentPanel.js';

const state = vi.hoisted(() => ({
  createHost: vi.fn(),
  snapshot: undefined as ChatSnapshot | undefined,
  bus: undefined as WebUiEventBus | undefined,
}));
vi.mock('../packages/locode-bridge/src/runtimeHost.js', () => ({
  createLocodeRuntimeHost: state.createHost,
  listRuntimeAttachmentHistory: vi.fn(async () => []),
  runtimeAttachmentsFromFiles: vi.fn(),
}));
vi.mock('../packages/locode-bridge/src/locodeWorkspaceAdapter.js', () => ({
  isLocodeDatabaseSnapshotReference: () => false,
  createLocodeWorkspaceAdapter: () => ({
    cwd: () => '/workspace',
    listFiles: async () => [],
    dispose() {},
  }),
}));
vi.mock('@local/claude-code-agent-web-ui', async () => ({
  ...(await import('../packages/web-ui/src/index.js')),
  ChatPanel: ({ snapshot, bus }: { snapshot: ChatSnapshot; bus: WebUiEventBus }) => {
    state.snapshot = snapshot;
    state.bus = bus;
    return createElement(
      'pre',
      null,
      JSON.stringify({ items: snapshot.items, sessions: snapshot.sessions }),
    );
  },
}));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
beforeEach(() => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
  vi.stubGlobal('window', dom.window);
  vi.stubGlobal('document', dom.window.document);
  vi.stubGlobal('sessionStorage', dom.window.sessionStorage);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        defaultProvider: 'openai',
        defaultModel: 'fixture-model',
        providers: [{ provider: 'openai', models: ['fixture-model'] }],
      }),
    ),
  );
});
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = undefined;
  state.snapshot = undefined;
  state.bus = undefined;
  state.createHost.mockReset();
  vi.unstubAllGlobals();
});

describe('Locode Panel native session owner', () => {
  it('drains approved plan exit through saving and stream completion before allowing a mode change', async () => {
    const host = fakeHost('alice');
    const assistantHost = fakeHost('alice');
    state.createHost.mockResolvedValueOnce(host).mockResolvedValueOnce(assistantHost);
    Object.assign(host.workspace, {
      toProjectRelativePath: (path: string) => path,
      setPlanDocumentPath: vi.fn(),
    });
    Object.assign(host.session, {
      updatePlanFilePath: async (path: string) => path,
      enterPlanMode: vi.fn(),
    });
    Object.assign(host.db.sessions, {
      get: async () => ({ metadata: { locodeAgentPlanFilePath: 'plan.md' } }),
    });
    let save!: () => void;
    let finish!: () => void;
    let close!: () => void;
    const saved = new Promise<void>((resolve) => {
      save = resolve;
    });
    const completed = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const closed = new Promise<void>((resolve) => {
      close = resolve;
    });
    const phases: string[] = [];
    host.session.send.mockImplementation(async function* (): AsyncGenerator<AgentStreamEvent> {
      let drained = false;
      try {
        yield {
          type: 'tool_use_start',
          toolUseId: 'exit-plan',
          toolName: 'ExitPlanMode',
          input: {},
        };
        yield {
          type: 'tool_result',
          toolUseId: 'exit-plan',
          toolName: 'ExitPlanMode',
          result: { plan: '# Plan' },
          isError: false,
        };
        phases.push('saving');
        await saved;
        phases.push('saved');
        await completed;
        phases.push('completed');
        yield {
          type: 'result',
          sessionId: host.session.id,
          text: 'Plan approved.',
          isError: false,
          stopReason: 'end_turn',
        };
        await closed;
        drained = true;
      } finally {
        phases.push(drained ? 'drained' : 'closed early');
      }
    });
    const container = document.createElement('div');
    document.body.append(container);
    const props = {
      options: {
        getProjectId: () => 'same-app',
        getLocodeContext: () => ({
          applicationId: 'same-app',
          topUnit: 'tenant',
          userCode: 'alice',
        }),
        vfs: {},
      },
      pluginContext: {
        persistence: { getJSON: async () => ({ chatMode: 'design' }), setJSON: async () => {} },
      },
    } as unknown as LocodeAgentPanelProps;
    root = createRoot(container);
    await act(async () => root?.render(createElement(LocodeAgentPanel, props)));
    expect(state.snapshot?.chatMode).toBe('design');
    await act(async () =>
      state.bus?.publish({ type: 'chat.prompt.change', value: 'Finish the plan.' }),
    );
    await act(async () => state.bus?.publish({ type: 'chat.send' }));
    expect(host.session.send, container.textContent ?? '').toHaveBeenCalledTimes(1);
    expect(phases).toEqual(['saving']);
    expect(state.snapshot?.running).toBe(true);
    await act(async () => state.bus?.publish({ type: 'chat.mode.select', mode: 'assistant' }));
    expect(state.snapshot?.chatMode).toBe('design');
    expect(state.createHost).toHaveBeenCalledTimes(1);

    await act(async () => save());
    expect(phases).toEqual(['saving', 'saved']);
    await act(async () => state.bus?.publish({ type: 'chat.mode.select', mode: 'assistant' }));
    expect(state.snapshot?.chatMode).toBe('design');
    await act(async () => finish());
    expect(phases).toEqual(['saving', 'saved', 'completed']);
    expect(state.snapshot?.running).toBe(true);
    await act(async () => state.bus?.publish({ type: 'chat.mode.select', mode: 'assistant' }));
    expect(state.snapshot?.chatMode).toBe('design');

    await act(async () => close());
    expect(phases).toEqual(['saving', 'saved', 'completed', 'drained']);
    expect(state.snapshot?.running).toBe(false);
    expect(host.session.dispose).not.toHaveBeenCalled();
    await act(async () => state.bus?.publish({ type: 'chat.mode.select', mode: 'assistant' }));
    expect(state.snapshot?.chatMode).toBe('assistant');
    expect(state.createHost).toHaveBeenCalledTimes(2);
    expect(state.createHost.mock.calls[1]?.[0].chatMode).toBe('assistant');
  });

  it('remembers the published session across Panel remount without sending a message', async () => {
    const first = fakeHost('alice');
    const second = fakeHost('alice');
    state.createHost.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    const container = document.createElement('div');
    document.body.append(container);
    const props = {
      options: {
        getProjectId: () => 'same-app',
        getLocodeContext: () => ({
          applicationId: 'same-app',
          topUnit: 'tenant',
          userCode: 'alice',
        }),
        vfs: {},
      },
      pluginContext: { persistence: { getJSON: async () => undefined, setJSON: async () => {} } },
    } as unknown as LocodeAgentPanelProps;
    root = createRoot(container);
    await act(async () => root?.render(createElement(LocodeAgentPanel, props)));
    const scope = { userCode: 'alice', projectId: 'same-app', engineId: 'claude' as const };
    expect(readCurrentSessionId(scope)).toBe(first.session.id);
    await act(async () => root?.unmount());
    expect(readCurrentSessionId(scope)).toBe(first.session.id);
    root = createRoot(container);
    await act(async () => root?.render(createElement(LocodeAgentPanel, props)));
    expect(readCurrentSessionId(scope)).toBe(first.session.id);
    expect(container.textContent).toContain('alice private history');
    expect(first.session.send).not.toHaveBeenCalled();
    expect(second.session.send).not.toHaveBeenCalled();
  });

  it('filters foreign and unknown saved titles, retires a previous user host, and clears restored history during a same-app login change', async () => {
    const first = fakeHost('alice');
    const second = fakeHost('bob');
    let releaseSecond!: (host: ReturnType<typeof fakeHost>) => void;
    state.createHost.mockResolvedValueOnce(first).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          releaseSecond = resolve;
        }),
    );
    const container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    const vfs = {};
    const persistence = { getJSON: vi.fn(async () => undefined), setJSON: vi.fn(async () => {}) };
    const props = (userCode: string): LocodeAgentPanelProps =>
      ({
        options: {
          getProjectId: () => 'same-app',
          getLocodeContext: () => ({ applicationId: 'same-app', topUnit: 'tenant', userCode }),
          vfs,
        },
        pluginContext: { persistence },
      }) as unknown as LocodeAgentPanelProps;
    await act(async () => root?.render(createElement(LocodeAgentPanel, props('alice'))));
    expect(state.snapshot?.hostStatus).toBe('ready');
    expect(container.textContent).toContain('alice private history');
    expect(state.snapshot?.sessions.map((record) => record.title)).toEqual(['alice saved title']);
    expect(state.snapshot?.agentDebug?.runs.map((run) => run.traceId)).toEqual(['alice-trace']);
    expect(state.snapshot?.agentDebug?.selectedTraceId).toBe('alice-trace');
    expect(first.traceRecorder.listEvents.mock.calls.map(([query]) => query.traceId)).toEqual([
      'alice-trace',
    ]);
    for (const traceId of ['bob-trace', 'unknown-trace']) {
      await act(async () => state.bus?.publish({ type: 'chat.debug.trace.select', traceId }));
      await act(async () => state.bus?.publish({ type: 'chat.debug.export', traceId }));
      await act(async () => state.bus?.publish({ type: 'chat.debug.clear', traceId }));
    }
    expect(
      first.traceRecorder.listEvents.mock.calls.every(([query]) => query.traceId === 'alice-trace'),
    ).toBe(true);
    expect(first.traceRecorder.exportTrace).not.toHaveBeenCalled();
    expect(first.traceRecorder.clear).not.toHaveBeenCalled();
    await act(async () => state.bus?.publish({ type: 'chat.debug.clear' }));
    expect(first.traceRecorder.clear.mock.calls).toEqual([
      [{ projectId: 'same-app', traceId: 'alice-trace', includeAiRequests: true }],
    ]);
    const deletes = vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'DELETE');
    expect(deletes.map(([url]) => String(url))).toEqual(['/api/agent-traces/alice-trace']);
    expect(container.textContent).not.toContain('bob saved title');
    expect(container.textContent).not.toContain('unknown saved title');

    await act(async () => root?.render(createElement(LocodeAgentPanel, props('bob'))));
    expect(first.session.dispose).toHaveBeenCalled();
    expect(first.runtime.dispose).toHaveBeenCalled();
    expect(first.dispose).toHaveBeenCalled();
    expect(state.createHost).toHaveBeenCalledTimes(2);
    expect(state.createHost.mock.calls[1]?.[0].locodeContext.userCode).toBe('bob');
    expect(state.snapshot?.sessions).toEqual([]);
    expect(state.snapshot?.items).toEqual([]);
    expect(state.snapshot?.agentDebug?.runs).toEqual([]);
    expect(state.snapshot?.agentDebug?.selectedTraceId).toBeUndefined();
    expect(container.textContent).not.toContain('alice');

    await act(async () => releaseSecond(second));
    expect(state.snapshot?.hostStatus).toBe('ready');
    expect(state.snapshot?.sessions.map((record) => record.title)).toEqual(['bob saved title']);
    expect(state.snapshot?.agentDebug?.runs.map((run) => run.traceId)).toEqual(['bob-trace']);
    expect(container.textContent).toContain('bob private history');
    expect(container.textContent).not.toContain('alice');
    expect(first.createSession).not.toHaveBeenCalled();
  });
});

function fakeHost(userCode: string) {
  const records = ['alice', 'bob', undefined].map((owner) => ({
    sessionId: `${owner ?? 'unknown'}-session`,
    engineId: 'claude',
    createdAt: '2026-10-10',
    updatedAt: '2026-10-10',
    messageCount: 1,
    messages: [],
    metadata: {
      locodeProjectId: 'same-app',
      userCode: owner,
      locodeAgentTitle: `${owner ?? 'unknown'} saved title`,
    },
  }));
  const traces = [
    ...Array.from({ length: 201 }, (_, index) => ({
      traceId: `unowned-${index}`,
      sessionId: 'missing-session',
      runId: 'missing-root',
      rootRunId: 'missing-root',
    })),
    ...records.map(({ sessionId }) => ({
      traceId: sessionId.replace('-session', '-trace'),
      sessionId,
      runId: sessionId,
      rootRunId: sessionId,
    })),
  ];
  const host = {
    projectId: 'same-app',
    provider: 'openai',
    model: 'fixture-model',
    userCode,
    engineId: 'claude',
    workspace: { cwd: () => '/workspace' },
    session: {
      id: `${userCode}-session`,
      dispose: vi.fn(async () => {}),
      send: vi.fn(),
      enqueueUserInput: vi.fn(),
      listUserInputQueue: async () => [],
      getMessages: async () => [
        { id: 'private-message', role: 'user', content: `${userCode} private history` },
      ],
      listSubagents: () => [],
      subscribeSubagents: () => () => {},
    },
    runtime: { capabilities: {}, dispose: vi.fn(async () => {}) },
    dispose: vi.fn(async () => {}),
    createSession: vi.fn(),
    db: {
      sessions: {
        toArray: async () => records,
        get: async (id: string) => records.find((r) => r.sessionId === id),
      },
      aiRequestLogs: { where: () => ({ anyOf: () => ({ toArray: async () => [] }) }) },
      subagentRuns: { where: () => ({ anyOf: () => ({ toArray: async () => [] }) }) },
      agentTraceEvents: { where: () => ({ equals: () => ({ count: async () => 0 }) }) },
    },
    subagentStore: { list: async () => [] },
    traceRecorder: {
      flush: async () => {},
      listRuns: async (query: { traceId?: string; limit?: number }) =>
        traces
          .filter((r) => !query.traceId || query.traceId === r.traceId)
          .slice(0, query.limit ?? traces.length),
      listEvents: vi.fn(async (_query: { traceId: string }) => []),
      exportTrace: vi.fn(),
      clear: vi.fn(async ({ traceId }: { traceId: string }) => {
        const index = traces.findIndex((trace) => trace.traceId === traceId);
        if (index >= 0) traces.splice(index, 1);
      }),
      getMirrorStatus: () => ({}),
      getServerBuildId: () => undefined,
    },
    runtimeIdentity: {
      clientBuildId: 'fixture',
      hostInstanceId: 'fixture',
      toolRegistryFingerprint: 'fixture',
      pageWorkflowProtocolVersion: 'fixture',
    },
  };
  return host;
}
