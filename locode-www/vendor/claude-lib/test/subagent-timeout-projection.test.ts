import 'fake-indexeddb/auto';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AgentStreamEvent, SubagentRun } from '../packages/core/src/browser.js';
import { SubagentCoordinator } from '../packages/core/src/runtime/SubagentCoordinator.js';
import { ClaudeWebDatabase } from '../packages/web/src/database.js';
import { createBrowserSubagentRunStore } from '../packages/web/src/subagentStore.js';
import {
  subagentRunView,
  upsertSubagentRunView,
} from '../packages/locode-bridge/src/subagentRunView.js';
import { SubagentPersistenceQueue } from '../packages/locode-bridge/src/subagentPersistenceQueue.js';
import { reduceTimelineEvent } from '../packages/web-ui/src/chat/timelineReducer.js';
import {
  LocodeAgentPanel,
  type LocodeAgentPanelProps,
} from '../packages/locode-bridge/src/LocodeAgentPanel.js';
import type { ChatSnapshot } from '../packages/web-ui/src/chat/chatPanelTypes.js';
import type { WebUiEventBus } from '../packages/web-ui/src/protocol.js';

const panel = vi.hoisted(() => ({
  createHost: vi.fn(),
  snapshot: undefined as ChatSnapshot | undefined,
  bus: undefined as WebUiEventBus | undefined,
}));
vi.mock('../packages/locode-bridge/src/runtimeHost.js', () => ({
  createLocodeRuntimeHost: panel.createHost,
  listRuntimeAttachmentHistory: async () => [],
  runtimeAttachmentsFromFiles: async () => [],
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
    panel.snapshot = snapshot;
    panel.bus = bus;
    return null;
  },
}));

const databases: ClaudeWebDatabase[] = [];
const queues: SubagentPersistenceQueue[] = [];
let root: Root | undefined;
const context = {
  projectId: 'fixture',
  sessionId: 'original-session',
  rootSessionId: 'original-session',
  engineId: 'claude' as const,
};
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
function fixture() {
  const db = new ClaudeWebDatabase(`p075-timeout-${crypto.randomUUID()}`);
  databases.push(db);
  return { db, store: createBrowserSubagentRunStore({ db }) };
}
function run(overrides: Partial<SubagentRun> = {}): SubagentRun {
  return {
    runId: 'child',
    rootRunId: 'parent',
    traceId: 'trace',
    agentId: 'agent',
    agentType: 'writer',
    description: 'Synthetic',
    access: 'read',
    writeScopes: [],
    depth: 1,
    state: 'running',
    background: false,
    createdAt: '2026-10-16T03:00:00.000Z',
    startedAt: '2026-10-16T03:00:00.000Z',
    ...overrides,
  };
}
function request(sessionId = context.sessionId) {
  return {
    traceId: 'trace',
    rootRunId: 'parent',
    sessionId,
    rootSessionId: sessionId,
    agentType: 'writer',
    access: 'read' as const,
    writeScopes: [],
    description: 'Pure-memory fixture',
    prompt: 'No external work',
    cwd: '/workspace',
    background: false,
  };
}

afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = undefined;
  for (const queue of queues.splice(0)) {
    queue.close();
    await queue.flush();
  }
  vi.useRealTimers();
  for (const db of databases.splice(0)) await db.delete();
  panel.createHost.mockReset();
  panel.snapshot = undefined;
  panel.bus = undefined;
  vi.unstubAllGlobals();
});

describe('foreground timeout projection', () => {
  it.each(['incomplete', 'failed', 'canceled', 'interrupted'] as const)(
    'uses explicit %s on an existing foreground card even when isError is false',
    (state) => {
      let items = reduceTimelineEvent(
        [],
        {
          type: 'subagent_start',
          agentId: 'agent',
          runId: 'child',
          agentType: 'writer',
          description: 'Synthetic',
          async: false,
          state: 'running',
        },
        1000,
      );
      items = reduceTimelineEvent(
        items,
        {
          type: 'subagent_result',
          agentId: 'agent',
          runId: 'child',
          state,
          errorCode: 'AGENT_TIMEOUT',
          isError: false,
          result: 'Sub-agent timed out.',
        },
        2000,
      );
      expect(items[0]).toMatchObject({
        type: 'subagent',
        runState: state,
        status: state === 'incomplete' ? 'incomplete' : 'error',
        errorCode: 'AGENT_TIMEOUT',
        latestActivity: 'AGENT_TIMEOUT',
        async: false,
      });
    },
  );

  it('projects native timeout without reading or writing IndexedDB', () => {
    const { db, store } = fixture();
    const transaction = vi.spyOn(db, 'transaction');
    const view = subagentRunView(
      store.projectSnapshot(
        run({
          state: 'incomplete',
          completedAt: '2026-10-16T03:10:00.000Z',
          result: {
            status: 'incomplete',
            summary: 'Sub-agent timed out.',
            errorCode: 'AGENT_TIMEOUT',
            stopReason: 'timeout',
            traceId: 'trace',
            runId: 'child',
          },
        }),
        context,
      ),
    );
    expect(transaction).not.toHaveBeenCalled();
    expect(view).toMatchObject({
      state: 'incomplete',
      runId: 'child',
      agentId: 'agent',
      terminalSource: 'coordinator_timeout',
      errorCode: 'AGENT_TIMEOUT',
      completedAt: '2026-10-16T03:10:00.000Z',
    });
  });

  it('bounds a 10000-delta burst to an in-flight save and terminal while UI finishes before the controlled slow write', async () => {
    const { store } = fixture();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const coordinator = new SubagentCoordinator({ maxRunMs: 10, maxActive: 1 });
    const blocked = deferred();
    let saves = 0;
    let views: ReturnType<typeof subagentRunView>[] = [];
    const persistedStates: string[] = [];
    const queue = new SubagentPersistenceQueue(
      async (snapshot) => {
        saves++;
        if (saves === 1) await blocked.promise;
        const record = await store.upsertSnapshot(snapshot, context);
        persistedStates.push(record.state);
      },
      (error) => {
        throw error;
      },
    );
    queues.push(queue);
    coordinator.subscribe(({ run: snapshot }) => {
      views = upsertSubagentRunView(
        views,
        subagentRunView(store.projectSnapshot(snapshot, context)),
      );
      queue.enqueue(snapshot);
    });
    let emit!: (event: AgentStreamEvent) => void;
    const handle = coordinator.start(request(), async (execution) => {
      emit = execution.emit;
      await new Promise(() => {});
      return { status: 'completed', summary: 'unreachable' };
    });
    for (let i = 0; i < 10000; i++)
      emit({
        type: 'subagent_event',
        agentId: handle.run.agentId,
        event: { type: 'thinking_delta', text: 'x' },
      });
    await vi.advanceTimersByTimeAsync(111);
    const result = await handle.completion;
    expect(result).toMatchObject({
      status: 'incomplete',
      errorCode: 'AGENT_TIMEOUT',
      stopReason: 'timeout',
    });
    expect(views[0]).toMatchObject({
      state: 'incomplete',
      errorCode: 'AGENT_TIMEOUT',
      terminalSource: 'coordinator_timeout',
    });
    expect(saves).toBe(1);
    blocked.resolve();
    await queue.flush();
    expect(saves).toBe(2);
    expect(persistedStates).toEqual(['starting', 'incomplete']);
    expect(await store.get(handle.run.runId)).toMatchObject({
      state: 'incomplete',
      errorCode: 'AGENT_TIMEOUT',
      terminalSource: 'coordinator_timeout',
    });
    expect(coordinator.list()[0]?.state).toBe('incomplete');
  });

  it('prioritizes queued terminals and rejects late active snapshots without retrying failed writes', async () => {
    const blocked = deferred();
    const order: string[] = [];
    const errors: unknown[] = [];
    const queue = new SubagentPersistenceQueue(
      async (snapshot) => {
        order.push(`${snapshot.runId}:${snapshot.state}`);
        if (order.length === 1) {
          await blocked.promise;
          throw new Error('Controlled storage failure');
        }
      },
      (error) => errors.push(error),
    );
    queues.push(queue);
    queue.enqueue(run({ runId: 'first' }));
    queue.enqueue(run({ runId: 'active' }));
    queue.enqueue(run({ runId: 'timeout', state: 'incomplete' }));
    queue.enqueue(run({ runId: 'timeout', state: 'running' }));
    blocked.resolve();
    await queue.flush();
    expect(order).toEqual(['first:running', 'timeout:incomplete', 'active:running']);
    expect(errors).toHaveLength(1);
  });

  it('actual Panel follows explicit history selection and projects timeout before its slow save', async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const dom = new JSDOM('<!doctype html><html><body></body></html>', {
      url: 'http://localhost/',
    });
    vi.stubGlobal('window', dom.window);
    vi.stubGlobal('document', dom.window.document);
    vi.stubGlobal('sessionStorage', dom.window.sessionStorage);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          defaultProvider: 'openai',
          defaultModel: 'fixture',
          providers: [{ provider: 'openai', models: ['fixture'] }],
        }),
      ),
    );
    const { db, store } = fixture();
    const first = new SubagentCoordinator({ maxRunMs: 10000 });
    const second = new SubagentCoordinator({ maxRunMs: 10 });
    const makeSession = (id: string, coordinator: SubagentCoordinator) => ({
      id,
      engineId: 'claude',
      getMessages: async () => [],
      listUserInputQueue: async () => [],
      listSubagents: () => coordinator.list(),
      subscribeSubagents: coordinator.subscribe.bind(coordinator),
      dispose: vi.fn(async () => {}),
      interrupt: vi.fn(),
      resolvePermission: vi.fn(),
    });
    const initial = makeSession('original-session', first);
    const replacement = makeSession('selected-history-session', second);
    const host = {
      projectId: 'fixture',
      userCode: 'alice',
      engineId: 'claude',
      workspace: { cwd: () => '/workspace' },
      session: initial,
      runtime: { capabilities: {}, dispose: async () => {} },
      dispose: async () => {},
      createSession: vi.fn(
        async (_options: { sessionId?: string; resume?: boolean }) => replacement,
      ),
      db,
      subagentStore: store,
      traceRecorder: {
        emit: async () => {},
        flush: async () => {},
        listRuns: async () => [],
        listEvents: async () => [],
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
    panel.createHost.mockImplementation(async (options) =>
      options.sessionId === replacement.id ? { ...host, session: replacement } : host,
    );
    const props = {
      options: {
        getProjectId: () => 'fixture',
        getLocodeContext: () => ({
          applicationId: 'fixture',
          topUnit: 'tenant',
          userCode: 'alice',
        }),
        vfs: {},
      },
      pluginContext: { persistence: { getJSON: async () => undefined, setJSON: async () => {} } },
    } as unknown as LocodeAgentPanelProps;
    root = createRoot(document.body.appendChild(document.createElement('div')));
    await act(async () => root!.render(createElement(LocodeAgentPanel, props)));
    expect(panel.snapshot?.currentSessionId).toBe(initial.id);
    let original!: ReturnType<SubagentCoordinator['start']>;
    await act(async () => {
      original = first.start(request(initial.id), async () => ({
        status: 'completed',
        summary: 'Existing child of the original session',
      }));
      await original.completion;
      await vi.waitFor(async () => expect(await store.get(original.run.runId)).toBeDefined());
    });
    expect(panel.snapshot?.subagentSquad?.runs).toHaveLength(1);
    expect(panel.snapshot?.subagentSquad?.runs[0]).toMatchObject({ state: 'completed' });
    expect(panel.snapshot?.running).toBe(false);
    const delayedList = deferred();
    const list = store.list.bind(store);
    vi.spyOn(store, 'list').mockImplementation(async (filter) => {
      if (filter?.sessionId === replacement.id) await delayedList.promise;
      return list(filter);
    });
    const existing = second.start(request(replacement.id), async () => ({
      status: 'completed',
      summary: 'Native terminal before the replacement subscription',
    }));
    await existing.completion;
    const blocked = deferred();
    const save = store.upsertSnapshot.bind(store);
    let writes = 0;
    const writesSpy = vi.spyOn(store, 'upsertSnapshot').mockImplementation(async (...args) => {
      if (++writes === 1) await blocked.promise;
      return save(...args);
    });
    let active!: ReturnType<SubagentCoordinator['start']>;
    try {
      await act(async () => {
        panel.bus!.publish({ type: 'chat.session.select', sessionId: replacement.id });
        panel.bus!.publish({ type: 'chat.prompt.change', value: 'Draft remains unsent' });
      });
      await act(async () => {
        await vi.waitFor(() => expect(panel.snapshot?.currentSessionId).toBe(replacement.id));
      });
      expect(
        host.createSession.mock.calls.some(
          ([options]) => options.sessionId === replacement.id && options.resume === true,
        ) ||
          panel.createHost.mock.calls.some(
            ([options]) => options.sessionId === replacement.id && options.resume === true,
          ),
      ).toBe(true);
      expect(panel.snapshot?.currentSessionId).toBe(replacement.id);
      expect(panel.snapshot?.subagentSquad?.runs).toHaveLength(1);
      expect(panel.snapshot?.subagentSquad?.runs[0]).toMatchObject({
        runId: existing.run.runId,
        state: 'completed',
      });
      await act(async () => {
        active = second.start(request(replacement.id), async (execution) => {
          for (let i = 0; i < 1000; i++)
            execution.emit({
              type: 'subagent_event',
              agentId: execution.run.agentId,
              event: { type: 'thinking_delta', text: 'x' },
            });
          await new Promise(() => {});
          return { status: 'completed', summary: 'unreachable' };
        });
      });
      const before = panel.snapshot?.subagentSquad?.runs.length;
      await act(async () => {
        const late = first.start(request(initial.id), async () => ({
          status: 'completed',
          summary: 'Old session must be ignored',
        }));
        await late.completion;
        await active.completion;
      });
      expect(panel.snapshot?.subagentSquad?.runs).toHaveLength(before!);
      expect(
        panel.snapshot?.subagentSquad?.runs.find((item) => item.runId === active.run.runId),
      ).toMatchObject({
        runId: active.run.runId,
        state: 'incomplete',
        errorCode: 'AGENT_TIMEOUT',
      });
      expect(
        panel.snapshot?.items.find(
          (item) => item.type === 'subagent' && item.runId === active.run.runId,
        ),
      ).toMatchObject({
        status: 'incomplete',
        runState: 'incomplete',
        async: false,
        errorCode: 'AGENT_TIMEOUT',
      });
      expect(writesSpy).toHaveBeenCalledTimes(1);
    } finally {
      blocked.resolve();
      delayedList.resolve();
    }
    await act(async () => {
      await vi.waitFor(async () =>
        expect(await store.get(active.run.runId)).toMatchObject({
          state: 'incomplete',
          errorCode: 'AGENT_TIMEOUT',
        }),
      );
    });
    expect(writesSpy).toHaveBeenCalledTimes(2);
    expect(panel.snapshot?.subagentSquad?.runs).toHaveLength(2);
    expect(
      panel.snapshot?.subagentSquad?.runs.some((item) => item.runId === original.run.runId),
    ).toBe(false);
    expect(await store.get(original.run.runId)).toMatchObject({ sessionId: initial.id });
  });
});
