import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatSnapshot } from '../packages/web-ui/src/chat/chatPanelTypes.js';
import { readCurrentSessionId } from '../packages/locode-bridge/src/currentSessionSelection.js';
import {
  LocodeAgentPanel,
  type LocodeAgentPanelProps,
} from '../packages/locode-bridge/src/LocodeAgentPanel.js';

const state = vi.hoisted(() => ({
  createHost: vi.fn(),
  snapshot: undefined as ChatSnapshot | undefined,
}));
vi.mock('../packages/locode-bridge/src/runtimeHost.js', () => ({
  createLocodeRuntimeHost: state.createHost,
  listRuntimeAttachmentHistory: vi.fn(async () => []),
  runtimeAttachmentsFromFiles: vi.fn(),
}));
vi.mock('../packages/locode-bridge/src/locodeWorkspaceAdapter.js', () => ({
  createLocodeWorkspaceAdapter: () => ({
    cwd: () => '/workspace',
    listFiles: async () => [],
    dispose() {},
  }),
}));
vi.mock('@local/claude-code-agent-web-ui', async () => ({
  ...(await import('../packages/web-ui/src/index.js')),
  ChatPanel: ({ snapshot }: { snapshot: ChatSnapshot }) => {
    state.snapshot = snapshot;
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
  state.createHost.mockReset();
  vi.unstubAllGlobals();
});

describe('Locode Panel native session owner', () => {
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
    expect(container.textContent).not.toContain('alice');

    await act(async () => releaseSecond(second));
    expect(state.snapshot?.hostStatus).toBe('ready');
    expect(state.snapshot?.sessions.map((record) => record.title)).toEqual(['bob saved title']);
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
  const host = {
    projectId: 'same-app',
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
      sessions: { toArray: async () => records },
      aiRequestLogs: { where: () => ({ equals: () => ({ toArray: async () => [] }) }) },
    },
    subagentStore: { list: async () => [] },
    traceRecorder: {
      flush: async () => {},
      listRuns: async () => [],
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
