import 'fake-indexeddb/auto';
import { createElement } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClaudeWebDatabase, createBrowserAgentTraceRecorder } from '@local/claude-code-agent-web';
import { createMemoryStorageAdapter, emitAgentTrace } from '../packages/core/src/browser.js';
import type {
  AgentSession,
  AgentStreamEvent,
  RuntimeMessage,
} from '../packages/core/src/browser.js';
import { artifactDiffDigest } from '../packages/locode-mcp/src/artifactDiff.js';
import { parseMarkdownPlan } from '../packages/locode-mcp/src/planMarkdown.js';
import { LocodeBusinessProgressStore } from '../packages/locode-bridge/src/locodeBusinessProgressStore.js';
import {
  LocodeAgentPanel,
  type LocodeAgentPanelProps,
} from '../packages/locode-bridge/src/LocodeAgentPanel.js';
import { readLocodeRunOutcome } from '../packages/locode-bridge/src/locodeRunOutcome.js';
import type { ChatSnapshot } from '../packages/web-ui/src/chat/chatPanelTypes.js';
import type { WebUiEventBus } from '../packages/web-ui/src/protocol.js';

const state = vi.hoisted(() => ({
  createHost: vi.fn(),
  snapshot: undefined as ChatSnapshot | undefined,
  bus: undefined as WebUiEventBus | undefined,
}));
vi.mock('../packages/locode-bridge/src/runtimeHost.js', () => ({
  createLocodeRuntimeHost: state.createHost,
  listRuntimeAttachmentHistory: vi.fn(async () => []),
  runtimeAttachmentsFromFiles: vi.fn(async () => [
    { type: 'file', name: 'fixture.txt', uri: 'attachment://fixture' },
  ]),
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
    return createElement('pre', null, JSON.stringify(snapshot.items));
  },
}));

let root: Root | undefined;
let container: HTMLDivElement;
let closeFixture: (() => Promise<void>) | undefined;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
  vi.stubGlobal('window', dom.window);
  vi.stubGlobal('document', dom.window.document);
  vi.stubGlobal('sessionStorage', dom.window.sessionStorage);
  vi.stubGlobal('navigator', {
    locks: { request: async (_name, _options, callback) => callback({}) },
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input) => {
      if (String(input).includes('fixture.invalid')) throw new TypeError('fetch failed');
      return Response.json({
        defaultProvider: 'openai',
        defaultModel: 'fixture',
        providers: [{ provider: 'openai', models: ['fixture'] }],
      });
    }),
  );
  container = document.createElement('div');
  document.body.append(container);
});
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = undefined;
  await closeFixture?.();
  closeFixture = undefined;
  container.remove();
  state.createHost.mockReset();
  state.snapshot = undefined;
  state.bus = undefined;
  vi.unstubAllGlobals();
});

async function fixture(
  engineId: 'claude' | 'pi',
  engineOutcome?: 'completed' | 'error' | 'aborted',
  traceOffline = false,
) {
  const db = new ClaudeWebDatabase('preflight-fixture-' + crypto.randomUUID());
  const messages: RuntimeMessage[] = Array.from({ length: 139 }, (_, index) => ({
    id: `fixture-message-${index}`,
    role: index % 2 ? 'assistant' : 'user',
    content: `fixture ${index}`,
    createdAt: index + 1,
  }));
  await db.sessions.put({
    sessionId: 'original-session',
    engineId,
    cwd: '/workspace',
    createdAt: new Date(1).toISOString(),
    updatedAt: new Date(139).toISOString(),
    messageCount: messages.length,
    messages,
    metadata: { userCode: 'alice', locodeProjectId: 'app' },
  });
  const recorder = createBrowserAgentTraceRecorder({
    db,
    projectId: 'app',
    sessionId: 'original-session',
    level: 'detailed',
    fetchImpl: vi.fn(async () => {
      if (traceOffline) throw new TypeError('Trace sidecar unavailable');
      return Response.json({ enabled: false });
    }),
  });
  closeFixture = async () => {
    await recorder.close();
    db.close();
    await db.delete();
  };
  const source =
    '# Plan\n\n### T01 Preserve original work\n- 核对：T01-A01 Preserve original work.\n';
  const snapshot = {
    identity: {
      applicationId: 'app',
      planDocId: 'plan',
      generation: '0',
      nodeRevision: '1',
      contentRevision: '1',
    },
    name: 'Plan',
    source,
  };
  const service = {
    readBusinessProgressRecord: vi.fn(async () => ({
      snapshot,
      plan: await parseMarkdownPlan(source),
      digest: await artifactDiffDigest(source),
    })),
  };
  const store = new LocodeBusinessProgressStore({
    storage: createMemoryStorageAdapter(),
    service: service as never,
    owner: { applicationId: 'app', topUnit: 'tenant', userCode: 'alice' },
    engineId,
  });
  await store.bind('original-session', {
    planDocId: 'plan',
    selectedTaskIds: ['T01'],
    expectedGeneration: '0',
    expectedNodeRevision: '1',
    expectedContentRevision: '1',
    expectedDigest: await artifactDiffDigest(source),
  });
  service.readBusinessProgressRecord.mockImplementation(async () => {
    await fetch('https://fixture.invalid/native-plan');
    throw new Error('unreachable');
  });
  const engineSend = vi.fn(async function* (input): AsyncGenerator<AgentStreamEvent> {
    emitAgentTrace(recorder, {
      source: engineId === 'claude' ? 'core.runtime' : 'pi-runtime',
      category: 'run',
      name: engineId === 'claude' ? 'agent.run.started' : 'started',
      context: input.trace,
      level: 'info',
    });
    emitAgentTrace(recorder, {
      source: engineId === 'claude' ? 'core.runtime' : 'pi-runtime',
      category: 'run',
      name:
        engineId === 'claude'
          ? engineOutcome === 'completed'
            ? 'agent.run.completed'
            : 'agent.run.failed'
          : engineOutcome === 'completed'
            ? 'completed'
            : engineOutcome === 'aborted'
              ? 'aborted'
              : 'failed',
      context: input.trace,
      level: engineOutcome === 'completed' ? 'info' : 'error',
      data: {
        stopReason: engineOutcome === 'completed' ? 'batch_checkpoint' : engineOutcome,
        ...(engineOutcome === 'aborted' ? { errors: ['Stopped by user.'] } : {}),
      },
      ...(engineOutcome === 'aborted'
        ? { error: { message: 'Stopped by user.', code: 'CLIENT_ABORTED' } }
        : {}),
    });
    throw new Error('engine owns this failure');
  });
  const rawSession = {
    id: 'original-session',
    engineId,
    send: engineSend,
    getMessages: async () => messages,
    listSubagents: () => [],
    subscribeSubagents: () => () => {},
    listUserInputQueue: async () => [],
    interrupt: vi.fn(),
    resolvePermission: vi.fn(),
    dispose: vi.fn(async () => {}),
  };
  const session = engineOutcome
    ? rawSession
    : store.guardSession(rawSession as unknown as AgentSession);
  const host = {
    session,
    engineId,
    projectId: 'app',
    userCode: 'alice',
    provider: 'openai',
    model: 'fixture',
    workspace: { cwd: () => '/workspace', listFiles: async () => [] },
    db,
    traceRecorder: recorder,
    subagentStore: { list: async () => [] },
    runtime: { capabilities: {}, dispose: vi.fn(async () => {}) },
    dispose: vi.fn(async () => {}),
    createSession: vi.fn(),
    runtimeIdentity: {
      clientBuildId: 'fixture',
      hostInstanceId: 'fixture',
      toolRegistryFingerprint: 'fixture',
      pageWorkflowProtocolVersion: 'v2',
    },
  };
  state.createHost.mockResolvedValue(host);
  const props = {
    options: {
      getProjectId: () => 'app',
      getLocodeContext: () => ({ applicationId: 'app', topUnit: 'tenant', userCode: 'alice' }),
      vfs: {},
    },
    pluginContext: { persistence: { getJSON: async () => undefined, setJSON: async () => {} } },
  } as unknown as LocodeAgentPanelProps;
  root = createRoot(container);
  await act(async () => root!.render(createElement(LocodeAgentPanel, props)));
  return { host, messages, recorder, db, engineSend, service };
}

async function submit(
  f: Awaited<ReturnType<typeof fixture>>,
  type: 'chat.send' | 'chat.retryLastError',
) {
  let finish!: () => void;
  const completed = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const readRuns = f.recorder.listRuns.bind(f.recorder);
  let sawSubmittedTrace = false;
  const runsSpy = vi.spyOn(f.recorder, 'listRuns').mockImplementation(async (query) => {
    const runs = await readRuns(query);
    sawSubmittedTrace ||= runs.length > 0;
    return runs;
  });
  const readBuild = f.recorder.getServerBuildId.bind(f.recorder);
  const buildSpy = vi.spyOn(f.recorder, 'getServerBuildId').mockImplementation(() => {
    if (sawSubmittedTrace) finish();
    return readBuild();
  });
  await act(async () => {
    state.bus!.publish({ type });
    await completed;
  });
  runsSpy.mockRestore();
  buildSpy.mockRestore();
}

describe('Locode root submission preflight', () => {
  it.each(['claude', 'pi'] as const)(
    'persists a %s preflight failure before engine/model/tools and restores it without running again',
    async (engineId) => {
      const f = await fixture(engineId);
      const before = structuredClone((await f.db.sessions.get('original-session'))!.messages);
      await act(async () =>
        state.bus!.publish({ type: 'chat.prompt.change', value: 'Unsent draft' }),
      );
      await submit(f, 'chat.retryLastError');
      await f.recorder.flush();
      expect(f.engineSend).not.toHaveBeenCalled();
      expect(f.host.createSession).not.toHaveBeenCalled();
      expect((await f.db.sessions.get('original-session'))!.messages).toEqual(before);
      expect(state.snapshot?.running).toBe(false);
      expect(state.snapshot?.prompt).toBe('Unsent draft');
      expect(
        state.snapshot?.items.some(
          (item) => item.type === 'runtime_error' && item.message.includes('fetch failed'),
        ),
      ).toBe(true);
      const runs = await f.recorder.listRuns({ sessionId: 'original-session' });
      expect(runs).toHaveLength(1);
      expect(runs[0]).toMatchObject({ status: 'error', sessionId: 'original-session' });
      expect(runs[0]!.endedAt).toBeTruthy();
      const outcome = await readLocodeRunOutcome(f.recorder, 'original-session', 'app', f.messages);
      expect(outcome).toMatchObject({
        isError: true,
        stopReason: 'error',
        errors: ['fetch failed'],
        runId: runs[0]!.runId,
      });
      const events = await f.recorder.listEvents({ runId: runs[0]!.runId, includeDetail: false });
      expect(events.filter((event) => event.event === 'locode.run.preflight_failed')).toHaveLength(
        1,
      );
      expect(
        events.some((event) => event.source === 'core.runtime' || event.source === 'pi-runtime'),
      ).toBe(false);
      await act(async () => root!.unmount());
      root = undefined;
      expect(f.engineSend).not.toHaveBeenCalled();
      expect(await readLocodeRunOutcome(f.recorder, 'original-session', 'app', f.messages)).toEqual(
        outcome,
      );
    },
  );

  it('restores an unaccepted ordinary draft and its attachments without changing history or auto-sending', async () => {
    const f = await fixture('claude');
    await act(async () =>
      state.bus!.publish({ type: 'chat.prompt.change', value: 'Preserve original input' }),
    );
    await act(async () =>
      state.bus!.publish({
        type: 'chat.attachFiles',
        files: [new File(['x'], 'fixture.txt')],
        source: 'uploaded',
      }),
    );
    const inputAttachments = state.snapshot!.attachments;
    await submit(f, 'chat.send');
    expect(state.snapshot?.prompt).toBe('Preserve original input');
    expect(state.snapshot?.attachments).toEqual(inputAttachments);
    expect(f.engineSend).not.toHaveBeenCalled();
    expect((await f.db.sessions.get('original-session'))!.messages).toEqual(f.messages);
  });

  it('restores a trusted preflight failure even when the first attempt never reached an empty transcript', async () => {
    const f = await fixture('claude');
    f.messages.splice(0);
    await submit(f, 'chat.retryLastError');
    expect(await readLocodeRunOutcome(f.recorder, 'original-session', 'app', [])).toMatchObject({
      isError: true,
      stopReason: 'error',
      errors: ['fetch failed'],
    });
    expect(f.engineSend).not.toHaveBeenCalled();
  });

  it('persists the original bounded error diagnostics through the existing secret redactor', async () => {
    const f = await fixture('claude');
    const failure = Object.assign(
      new TypeError(
        'fetch failed https://fixture-user:fixture-password@example.invalid?token=fixture-token',
      ),
      { code: 'ECONNREFUSED', source: 'native-plan-preflight' },
    );
    f.service.readBusinessProgressRecord.mockRejectedValue(failure);
    await submit(f, 'chat.retryLastError');
    const [run] = await f.recorder.listRuns({ sessionId: 'original-session' });
    const events = await f.recorder.listEvents({ runId: run!.runId, includeDetail: true });
    const terminal = events.find(
      (event) => event.detail && event.event === 'locode.run.preflight_failed',
    );
    expect(terminal?.data?.error).toMatchObject({
      name: 'TypeError',
      code: 'ECONNREFUSED',
      source: 'native-plan-preflight',
    });
    expect(JSON.stringify(events)).not.toMatch(/fixture-password|fixture-token|fixture-user/);
    expect(f.engineSend).not.toHaveBeenCalled();
  });

  it('does not overwrite typing or attachments added while the native preflight read was pending', async () => {
    const f = await fixture('claude');
    let rejectRead!: (error: Error) => void;
    let reading!: () => void;
    const entered = new Promise<void>((resolve) => {
      reading = resolve;
    });
    vi.mocked(fetch).mockImplementation(async (input) => {
      if (String(input).includes('fixture.invalid')) {
        reading();
        return new Promise<Response>((_resolve, reject) => {
          rejectRead = reject;
        });
      }
      return Response.json({});
    });
    await act(async () =>
      state.bus!.publish({ type: 'chat.prompt.change', value: 'Earlier input' }),
    );
    const pending = submit(f, 'chat.send');
    await entered;
    await act(async () => {
      state.bus!.publish({ type: 'chat.prompt.change', value: 'Newer input' });
      state.bus!.publish({
        type: 'chat.attachFiles',
        files: [new File(['x'], 'fixture.txt')],
        source: 'uploaded',
      });
      rejectRead(new TypeError('fetch failed'));
    });
    await pending;
    expect(state.snapshot?.prompt).toBe('Newer input');
    expect(state.snapshot?.attachments).toHaveLength(1);
    expect(f.engineSend).not.toHaveBeenCalled();
  });

  it('retains the local failure terminal when the Trace sidecar is unavailable too', async () => {
    const f = await fixture('claude', undefined, true);
    await submit(f, 'chat.retryLastError');
    const [run] = await f.recorder.listRuns({ sessionId: 'original-session' });
    expect(run!.status).toBe('error');
    expect(f.recorder.getMirrorStatus().pendingEvents).toBeGreaterThan(0);
    expect(
      await readLocodeRunOutcome(f.recorder, 'original-session', 'app', f.messages),
    ).toMatchObject({ errors: ['fetch failed'], stopReason: 'error' });
    expect(f.engineSend).not.toHaveBeenCalled();
  });

  it.each(
    (['claude', 'pi'] as const).flatMap((engineId) =>
      (['completed', 'error', 'aborted'] as const).map((outcome) => ({ engineId, outcome })),
    ),
  )(
    'does not overwrite $engineId $outcome even if the engine throws before yielding a UI event',
    async ({ engineId, outcome }) => {
      const f = await fixture(engineId, outcome);
      await submit(f, 'chat.retryLastError');
      expect(f.engineSend).toHaveBeenCalledOnce();
      const [run] = await f.recorder.listRuns({ sessionId: 'original-session' });
      expect(run!.status).toBe(outcome);
      const events = await f.recorder.listEvents({ runId: run!.runId, includeDetail: false });
      expect(events.some((event) => event.event === 'locode.run.preflight_failed')).toBe(false);
      expect(
        await readLocodeRunOutcome(f.recorder, 'original-session', 'app', f.messages),
      ).toMatchObject({
        stopReason: outcome === 'completed' ? 'batch_checkpoint' : outcome,
        isError: outcome !== 'completed',
      });
    },
  );
});
