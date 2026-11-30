import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import type {
  AgentStreamEvent,
  AgentTraceContext,
  UserInput,
} from '../packages/core/src/browser.js';
import type { WebAgentTraceRunRecord } from '../packages/web/src/database.js';
import type { ChatSnapshot } from '../packages/web-ui/src/chat/chatPanelTypes.js';
import type { WebUiEvent, WebUiEventBus } from '../packages/web-ui/src/protocol.js';
import { DebugEventDrawer } from '../packages/web-ui/src/chat/DebugEventDrawer.js';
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
  runtimeAttachmentsFromFiles: vi.fn(async () => []),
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
    return createElement(DebugEventDrawer, {
      events: snapshot.rawEvents,
      debug: snapshot.agentDebug,
      open: true,
      onClose() {},
      onLevelChange() {},
      onConsoleMirrorChange() {},
      onTraceSelect: (traceId, runId) =>
        bus.publish({ type: 'chat.debug.trace.select', traceId, runId }),
      onExport: (traceId) => bus.publish({ type: 'chat.debug.export', traceId }),
      onClear() {},
    });
  },
}));

let root: Root;
let container: HTMLDivElement;
let cleanupHost: (() => void) | undefined;
beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
  dom.window.HTMLElement.prototype.scrollTo = vi.fn();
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
  await changeLanguage('en-US');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => {
    cleanupHost?.();
    root.unmount();
  });
  cleanupHost = undefined;
  container.remove();
  state.createHost.mockReset();
  state.snapshot = undefined;
  state.bus = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function oldRun(runId = 'old-root', parentRunId?: string): WebAgentTraceRunRecord {
  const startedAt = Date.parse('2026-10-15T15:29:00Z');
  return {
    id: `old-trace:${runId}`,
    traceId: 'old-trace',
    runId,
    rootRunId: 'old-root',
    parentRunId,
    projectId: 'app',
    sessionId: 'original-session',
    rootSessionId: 'original-session',
    agentId: parentRunId ? runId : 'main',
    level: 'metadata',
    status: runId === 'old-child' ? 'completed' : runId === 'old-child-2' ? 'aborted' : 'error',
    startedAt: new Date(startedAt).toISOString(),
    endedAt: new Date(
      startedAt + (runId === 'old-child-2' ? 17000 : parentRunId ? 2000 : 4_527_000),
    ).toISOString(),
    updatedAt: new Date(startedAt + 4_527_000).toISOString(),
    eventCount: 20,
    errorCode:
      runId === 'old-child-2'
        ? 'SECOND_CHILD_DIAGNOSTIC'
        : parentRunId
          ? 'CHILD_DIAGNOSTIC'
          : 'AGENT_FILE_READ_INCOMPLETE',
  };
}

function fakeHost(indexCurrent = true) {
  let stopped = false;
  let release: ((event?: AgentStreamEvent) => void) | undefined;
  let currentTrace: AgentTraceContext | undefined;
  const fixture = {
    records: [oldRun(), oldRun('old-child', 'old-root'), oldRun('old-child-2', 'old-root')],
    trace: () => currentTrace!,
    deliver: (event: AgentStreamEvent) => release?.(event),
    finish: () => stop(),
  };
  const stop = () => {
    stopped = true;
    release?.();
  };
  cleanupHost = stop;
  const session = {
    id: 'original-session',
    engineId: 'claude',
    send: vi.fn(async function* (input: UserInput) {
      if (typeof input === 'string' || !input.trace) throw new Error('Expected actual Panel trace');
      currentTrace = input.trace;
      if (indexCurrent) {
        fixture.records.unshift({
          ...oldRun(),
          id: `${input.trace!.traceId}:${input.trace!.runId}`,
          traceId: input.trace!.traceId,
          runId: input.trace!.runId,
          rootRunId: input.trace!.rootRunId,
          status: 'running',
          endedAt: undefined,
          errorCode: undefined,
          startedAt: new Date().toISOString(),
        });
      }
      yield {
        type: 'permission_request',
        requestId: 'original-permission',
        toolName: 'Write',
        input: {},
        message: 'Keep permission pending during debug observation',
      } as AgentStreamEvent;
      while (!stopped) {
        const event = await new Promise<AgentStreamEvent | undefined>((resolve) => {
          release = resolve;
        });
        if (event) yield event;
      }
    }),
    interrupt: vi.fn(stop),
    dispose: vi.fn(async () => stop()),
    resolvePermission: vi.fn(),
    listUserInputQueue: async () => [],
    getMessages: async () => [],
    listSubagents: () => [],
    subscribeSubagents: () => () => {},
  };
  const host = {
    projectId: 'app',
    userCode: 'alice',
    engineId: 'claude',
    workspace: { cwd: () => '/workspace' },
    session,
    runtime: { capabilities: {}, dispose: vi.fn(async () => stop()) },
    dispose: vi.fn(async () => stop()),
    createSession: vi.fn(),
    db: {
      sessions: {
        toArray: async () => [
          {
            sessionId: session.id,
            metadata: { locodeProjectId: 'app', userCode: 'alice' },
            messages: [],
            messageCount: 0,
          },
        ],
        get: async () => undefined,
      },
      aiRequestLogs: { where: () => ({ anyOf: () => ({ toArray: async () => [] }) }) },
      subagentRuns: { where: () => ({ anyOf: () => ({ toArray: async () => [] }) }) },
      agentTraceEvents: { where: () => ({ equals: () => ({ count: async () => 0 }) }) },
    },
    subagentStore: { list: async () => [] },
    traceRecorder: {
      emit: vi.fn(async () => {}),
      // Continuous event production or an unsettled mirror can keep full flush
      // pending. Debug reads must not use that export/persistence barrier.
      flush: vi.fn(async () => {}),
      listRuns: vi.fn(async (query: { traceId?: string }) =>
        fixture.records.filter((record) => !query.traceId || record.traceId === query.traceId),
      ),
      listEvents: vi.fn(async () => []),
      clear: vi.fn(async ({ traceId }: { traceId: string }) => {
        const remaining = fixture.records.filter((record) => record.traceId !== traceId);
        fixture.records.splice(0, fixture.records.length, ...remaining);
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
  return { host, ...fixture };
}

async function publish(event: WebUiEvent) {
  await act(async () => state.bus!.publish(event));
}
async function mount(fixture: ReturnType<typeof fakeHost>) {
  state.createHost.mockResolvedValue(fixture.host);
  const props = {
    options: {
      getProjectId: () => 'app',
      getLocodeContext: () => ({ applicationId: 'app', topUnit: 'tenant', userCode: 'alice' }),
      vfs: {},
    },
    pluginContext: { persistence: { getJSON: async () => undefined, setJSON: async () => {} } },
  } as unknown as LocodeAgentPanelProps;
  await act(async () => root.render(createElement(LocodeAgentPanel, props)));
}
async function start(fixture: ReturnType<typeof fakeHost>) {
  await mount(fixture);
  fixture.host.traceRecorder.flush.mockImplementation(() => new Promise<void>(() => {}));
  fixture.host.traceRecorder.flush.mockClear();
  await publish({ type: 'chat.prompt.change', value: 'Continue original development' });
  await publish({ type: 'chat.send' });
  expect(state.snapshot?.running).toBe(true);
}
function summary() {
  return container.querySelector('.debug-trace-summary')!.textContent!;
}

describe('Locode debug selection during an active run', () => {
  it('keeps the active run when clearing history and releases its selection after completion', async () => {
    const fixture = fakeHost();
    await start(fixture);
    const traceId = fixture.trace().traceId;
    await publish({ type: 'chat.debug.clear', traceId });
    expect(fixture.host.traceRecorder.clear).not.toHaveBeenCalled();
    expect(state.snapshot?.agentDebug?.warning).toMatch(/still running/);
    await publish({ type: 'chat.debug.clear' });
    expect(fixture.records.map((run) => run.traceId)).toEqual([traceId]);
    expect(state.snapshot?.agentDebug?.selectedTraceId).toBe(traceId);
    await act(async () => fixture.finish());
    expect(state.snapshot?.running).toBe(false);
    await publish({ type: 'chat.debug.clear', traceId });
    expect(fixture.records).toEqual([]);
    expect(state.snapshot?.agentDebug).toMatchObject({
      selectedTraceId: undefined,
      activeTraceId: undefined,
      runs: [],
    });
    await publish({ type: 'chat.debug.visibility', open: true });
    expect(state.snapshot?.agentDebug?.selectedTraceId).toBeUndefined();
  });

  it('preserves a new active selection while clearing an older trace', async () => {
    const fixture = fakeHost();
    await mount(fixture);
    let finishClear!: () => void;
    fixture.host.traceRecorder.clear.mockImplementationOnce(
      ({ traceId }) =>
        new Promise<void>((resolve) => {
          finishClear = () => {
            const remaining = fixture.records.filter((run) => run.traceId !== traceId);
            fixture.records.splice(0, fixture.records.length, ...remaining);
            resolve();
          };
        }),
    );
    await publish({ type: 'chat.debug.clear', traceId: 'old-trace' });
    await publish({ type: 'chat.prompt.change', value: 'Start another run' });
    await publish({ type: 'chat.send' });
    const traceId = fixture.trace().traceId;
    await act(async () => finishClear());
    expect(state.snapshot?.agentDebug).toMatchObject({
      selectedTraceId: traceId,
      activeTraceId: traceId,
    });
    expect(state.snapshot?.running).toBe(true);
  });

  it('rejects an inconsistent trace/run pair at the actual Drawer boundary', async () => {
    await act(async () =>
      root.render(
        createElement(DebugEventDrawer, {
          events: [],
          debug: {
            openToken: 1,
            level: 'metadata',
            consoleMirror: false,
            selectedTraceId: 'new-trace',
            selectedRunId: 'old-root',
            runs: [{ ...oldRun(), status: 'error', durationMs: 4_527_000 }],
            events: [],
          },
          open: true,
          onClose() {},
          onLevelChange() {},
          onConsoleMirrorChange() {},
          onTraceSelect() {},
          onExport() {},
          onClear() {},
        }),
      ),
    );
    expect(summary()).toContain('new-trace');
    expect(summary()).not.toContain('AGENT_FILE_READ_INCOMPLETE');
    expect(summary()).not.toContain('4527');
    expect(container.querySelector('.trace-status-loading')).not.toBeNull();
    expect((container.querySelector('select') as HTMLSelectElement).value).toBe('');
  });

  it('never combines a new trace with an old run summary while the new index is not available', async () => {
    const fixture = fakeHost(false);
    await start(fixture);
    expect(state.snapshot?.agentDebug).toMatchObject({
      selectedTraceId: fixture.trace().traceId,
      selectedRunId: fixture.trace().runId,
    });
    expect(summary()).toContain(fixture.trace().traceId);
    expect(summary()).not.toContain('AGENT_FILE_READ_INCOMPLETE');
    expect(summary()).not.toContain('4527');
    expect(container.querySelector('.trace-status-loading')).not.toBeNull();
    expect((container.querySelector('select') as HTMLSelectElement).value).toBe(
      fixture.trace().runId,
    );
    await publish({ type: 'chat.debug.visibility', open: true });
    expect(state.snapshot?.agentDebug?.selectedTraceId).toBe(fixture.trace().traceId);
    expect(fixture.host.session.send).toHaveBeenCalledOnce();
    expect(fixture.host.session.interrupt).not.toHaveBeenCalled();
  });

  it('resolves the same pending pair when its current-run index arrives later', async () => {
    const fixture = fakeHost(false);
    await start(fixture);
    await publish({ type: 'chat.debug.visibility', open: true });
    const trace = fixture.trace();
    fixture.records.unshift({
      ...oldRun(),
      id: `${trace.traceId}:${trace.runId}`,
      traceId: trace.traceId,
      runId: trace.runId,
      rootRunId: trace.rootRunId,
      status: 'running',
      startedAt: new Date().toISOString(),
      endedAt: undefined,
      errorCode: undefined,
    });
    await act(async () => vi.advanceTimersByTimeAsync(2001));
    expect(state.snapshot?.agentDebug).toMatchObject({
      selectedTraceId: trace.traceId,
      selectedRunId: trace.runId,
    });
    expect(container.querySelector('.trace-status-running')).not.toBeNull();
    expect(summary()).not.toContain('AGENT_FILE_READ_INCOMPLETE');
    expect(fixture.host.session.send).toHaveBeenCalledOnce();
    expect(fixture.host.session.interrupt).not.toHaveBeenCalled();
  });

  it('refreshes local current-run records during continuous events without waiting for a full flush', async () => {
    const fixture = fakeHost();
    await start(fixture);
    await publish({ type: 'chat.debug.visibility', open: true });
    expect(container.querySelector('.trace-status-running')).not.toBeNull();
    for (let index = 0; index < 3; index++) {
      await act(async () =>
        fixture.deliver({
          type: 'thinking_delta',
          messageId: 'current-assistant',
          text: `part ${index}`,
        }),
      );
      await act(async () => vi.advanceTimersByTimeAsync(2001));
      expect(state.snapshot?.agentDebug?.selectedRunId).toBe(fixture.trace().runId);
    }
    expect(fixture.host.traceRecorder.flush).not.toHaveBeenCalled();
    expect(fixture.host.traceRecorder.listRuns.mock.calls.length).toBeGreaterThan(3);
    expect(state.snapshot?.running).toBe(true);
    expect(state.snapshot?.pendingPermissions).toHaveLength(1);
    expect(fixture.host.session.resolvePermission).not.toHaveBeenCalled();
  });

  it('keeps an explicit historical child selection through polling without mixing sibling or active metrics', async () => {
    const fixture = fakeHost();
    await start(fixture);
    fixture.host.traceRecorder.flush.mockResolvedValue(undefined);
    await publish({ type: 'chat.debug.visibility', open: true });
    const select = container.querySelector('select') as HTMLSelectElement;
    await act(async () => {
      select.value = 'old-child';
      select.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
    await act(async () => vi.advanceTimersByTimeAsync(2001));
    expect(state.snapshot?.agentDebug).toMatchObject({
      selectedTraceId: 'old-trace',
      selectedRunId: 'old-child',
    });
    expect(container.querySelector('.trace-status-success')).not.toBeNull();
    expect(summary()).toContain('2.00s');
    expect(summary()).toContain('CHILD_DIAGNOSTIC');
    expect(summary()).not.toContain('4527');
    expect(summary()).not.toContain('AGENT_FILE_READ_INCOMPLETE');
    await act(async () => {
      select.value = 'old-child-2';
      select.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
    await act(async () => vi.advanceTimersByTimeAsync(2001));
    expect(state.snapshot?.agentDebug?.selectedRunId).toBe('old-child-2');
    expect(container.querySelector('.trace-status-aborted')).not.toBeNull();
    expect(summary()).toContain('17.00s');
    expect(summary()).toContain('SECOND_CHILD_DIAGNOSTIC');
    expect(summary()).not.toContain('4527');
    expect(state.snapshot?.running).toBe(true);
    expect(fixture.host.session.send).toHaveBeenCalledOnce();
    await act(async () => fixture.finish());
    expect(state.snapshot?.running).toBe(false);
    expect(state.snapshot?.agentDebug).toMatchObject({
      selectedTraceId: 'old-trace',
      selectedRunId: 'old-child-2',
    });
    expect(container.querySelector('.trace-status-aborted')).not.toBeNull();
  });

  it('retains an explicit pair when the next local list is empty and ignores a late older read', async () => {
    const fixture = fakeHost();
    await start(fixture);
    fixture.host.traceRecorder.flush.mockResolvedValue(undefined);
    await publish({ type: 'chat.debug.visibility', open: true });
    let finishOld!: (records: WebAgentTraceRunRecord[]) => void;
    fixture.host.traceRecorder.listRuns.mockImplementationOnce(
      () => new Promise((resolve) => (finishOld = resolve)),
    );
    await publish({ type: 'chat.debug.trace.select', traceId: 'old-trace', runId: 'old-root' });
    await publish({
      type: 'chat.debug.trace.select',
      traceId: fixture.trace().traceId,
      runId: fixture.trace().runId,
    });
    await act(async () => finishOld([oldRun()]));
    expect(state.snapshot?.agentDebug?.selectedRunId).toBe(fixture.trace().runId);
    fixture.host.traceRecorder.listRuns.mockResolvedValueOnce([]);
    await publish({ type: 'chat.debug.visibility', open: true });
    expect(state.snapshot?.agentDebug).toMatchObject({
      selectedTraceId: fixture.trace().traceId,
      selectedRunId: fixture.trace().runId,
      runs: [],
    });
    expect(container.querySelector('.trace-status-loading')).not.toBeNull();
    expect(fixture.host.session.send).toHaveBeenCalledOnce();
    expect(fixture.host.session.interrupt).not.toHaveBeenCalled();
  });

  it('ignores a late failure from a superseded selection without replacing its warning or loading state', async () => {
    const fixture = fakeHost();
    await start(fixture);
    fixture.host.traceRecorder.flush.mockResolvedValue(undefined);
    await publish({ type: 'chat.debug.visibility', open: true });
    let rejectOld!: (error: Error) => void;
    fixture.host.traceRecorder.listRuns.mockImplementationOnce(
      () => new Promise((_resolve, reject) => (rejectOld = reject)),
    );
    await publish({ type: 'chat.debug.trace.select', traceId: 'old-trace', runId: 'old-root' });
    await publish({
      type: 'chat.debug.trace.select',
      traceId: fixture.trace().traceId,
      runId: fixture.trace().runId,
    });
    await act(async () => rejectOld(new Error('superseded older read failed')));
    expect(state.snapshot?.agentDebug).toMatchObject({
      selectedTraceId: fixture.trace().traceId,
      selectedRunId: fixture.trace().runId,
      loading: false,
    });
    expect(state.snapshot?.agentDebug?.warning).toBeUndefined();
    expect(container.querySelector('.trace-status-running')).not.toBeNull();
    expect(fixture.host.session.interrupt).not.toHaveBeenCalled();
  });
});
