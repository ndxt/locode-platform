import { changeLanguage } from '@shenbi/i18n/core';
/** @vitest-environment jsdom */
import { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocodeShellContext } from './context';
import { resolveLocodeHostTopUnit } from './context';
import {
  prioritizeTenantOptions,
  selectAvailableTopUnit,
  useLocodePreviewHost,
  type LocodePreviewHostBindings,
} from './useLocodePreviewHost';

const mocks = vi.hoisted(() => ({
  auth: undefined as any,
  closeCustom: vi.fn(),
  custom: vi.fn(),
  ensureLocodeInternalModules: vi.fn(),
  ensureLocodeProjectBootstrap: vi.fn(),
  getLocodeApplicationDetail: vi.fn(),
  getLocodePersonalAppSet: vi.fn(),
  listLocodeApplications: vi.fn(),
  listLocodeUserTenants: vi.fn(),
  loadProjectList: vi.fn(),
  notifyWarning: vi.fn(),
  request: vi.fn(),
  saveLocodePersonalAppSet: vi.fn(),
  upsertProjectInList: vi.fn(),
  indexedDBPreferences: undefined as { theme?: string } | undefined,
  vfsDispose: vi.fn(),
  vfsInstances: [] as any[],
  vfsOptions: [] as any[],
  mcpStatusToken: undefined as string | undefined,
}));

vi.mock('@shenbi/editor-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@shenbi/editor-core')>();
  return {
    ...actual,
    IndexedDBFileSystemAdapter: class IndexedDBFileSystemAdapter {},
  };
});

vi.mock('@shenbi/editor-ui', () => ({
  IndexedDBWorkspacePersistenceAdapter: class IndexedDBWorkspacePersistenceAdapter {
    async getJSON() {
      return mocks.indexedDBPreferences;
    }
  },
}));

vi.mock('../../../preview/src/locode/LocodeLoginBackground', () => ({
  LocodeLoginBackground: () => <div data-testid="login-background" />,
}));

vi.mock('../../../preview/src/locode/LocodeLoginDialog', () => ({
  LocodeLoginDialog: () => <div data-testid="login-dialog" />,
}));

vi.mock('../../../preview/src/locode/LocodeRegisterDialog', () => ({
  LocodeRegisterDialog: () => <div data-testid="register-dialog" />,
}));

vi.mock('../../../preview/src/locode/LocodeRecoverDialog', () => ({
  LocodeRecoverDialog: () => <div data-testid="forgot-dialog" />,
}));

vi.mock('../../../preview/src/locode/LocodeSetPassDialog', () => ({
  LocodeSetPassDialog: () => <div data-testid="set-password-dialog" />,
}));

vi.mock('./auth', () => ({
  useLocodeAuth: () => mocks.auth,
  isPasswordExpiredError: (error: unknown) =>
    error instanceof Error && error.message.includes('密码已过期'),
}));

vi.mock('./application', () => ({
  ensureLocodeInternalModules: (...args: unknown[]) => mocks.ensureLocodeInternalModules(...args),
  getLocodeApplicationDetail: (...args: unknown[]) => mocks.getLocodeApplicationDetail(...args),
  getLocodePersonalAppSet: (...args: unknown[]) => mocks.getLocodePersonalAppSet(...args),
  listLocodeApplications: (...args: unknown[]) => mocks.listLocodeApplications(...args),
  listLocodeUserTenants: (...args: unknown[]) => mocks.listLocodeUserTenants(...args),
  saveLocodePersonalAppSet: (...args: unknown[]) => mocks.saveLocodePersonalAppSet(...args),
}));

vi.mock('./client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./client')>();
  return {
    ...actual,
    getAccessToken: () => undefined,
    LocodeApiClient: class LocodeApiClient {
      request(...args: unknown[]) {
        return mocks.request(...args);
      }
    },
  };
});

vi.mock('../../../preview/src/project-registry', () => ({
  loadProjectList: (...args: unknown[]) => mocks.loadProjectList(...args),
  upsertProjectInList: (...args: unknown[]) => mocks.upsertProjectInList(...args),
}));

vi.mock('./project-bootstrap', () => ({
  ensureLocodeProjectBootstrap: (...args: unknown[]) => mocks.ensureLocodeProjectBootstrap(...args),
}));

vi.mock('./synced-vfs', () => ({
  LocodeSyncedVfsAdapter: class LocodeSyncedVfsAdapter {
    options: any;
    disposed = false;

    constructor(options: any) {
      this.options = options;
      mocks.vfsOptions.push(options);
      mocks.vfsInstances.push(this);
    }

    dispose() {
      this.disposed = true;
      mocks.vfsDispose(this);
    }
  },
}));

function createAuth(topUnit?: string, loginName = 'user-1', avatarUrl?: string) {
  return {
    state: {
      status: 'authenticated',
      ...(topUnit ? { loginInfo: { topUnit } } : { loginInfo: {} }),
      user: {
        userCode: 'user-1',
        loginName,
        displayName: '用户一',
        ...(avatarUrl ? { avatarUrl } : {}),
      },
    },
    ldapDirectories: [],
    ldapDirectoriesLoading: false,
    loadCaptcha: vi.fn(),
    loadFreshCaptcha: vi.fn(),
    login: vi.fn(),
    sendVerifyCode: vi.fn(),
    register: vi.fn(),
    resetPassword: vi.fn(),
    logout: vi.fn(),
  };
}

function createUnauthenticatedAuth() {
  return {
    state: {
      status: 'unauthenticated',
    },
    ldapDirectories: [],
    ldapDirectoriesLoading: false,
    loadCaptcha: vi.fn(),
    loadFreshCaptcha: vi.fn(),
    login: vi.fn(),
    sendVerifyCode: vi.fn(),
    register: vi.fn(),
    resetPassword: vi.fn(),
    logout: vi.fn(),
  };
}

function createContext(bootstrapTopUnit?: string): LocodeShellContext {
  return {
    source: 'locode',
    projectId: 'app-1',
    applicationId: 'app-1',
    ...(bootstrapTopUnit ? { bootstrapTopUnit } : {}),
  };
}

let latestResult: LocodePreviewHostBindings | undefined;

function HostHarness({ context }: { context: LocodeShellContext }) {
  latestResult = useLocodePreviewHost({
    context,
    custom: mocks.custom,
    closeCustom: mocks.closeCustom,
    notifyWarning: mocks.notifyWarning,
    mcpStatusToken: mocks.mcpStatusToken,
  });
  return null;
}

async function renderHost(context: LocodeShellContext, strictMode = false) {
  latestResult = undefined;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);

  await act(async () => {
    root.render(
      strictMode ? (
        <StrictMode>
          <HostHarness context={context} />
        </StrictMode>
      ) : (
        <HostHarness context={context} />
      ),
    );
  });

  return {
    get result() {
      if (!latestResult) {
        throw new Error('hook result is not ready');
      }
      return latestResult;
    },
    async unmount() {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    },
  };
}

async function waitForAssertion(assertion: () => void) {
  const startedAt = Date.now();
  let lastError: unknown;

  while (Date.now() - startedAt < 1000) {
    try {
      assertion();
      return;
    } catch (error) {
      lastError = error;
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }
  }

  throw lastError;
}

describe('useLocodePreviewHost topUnit resolution', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('WebSocket', undefined);
    mocks.vfsInstances.length = 0;
    mocks.vfsOptions.length = 0;
    mocks.indexedDBPreferences = undefined;
    mocks.mcpStatusToken = undefined;
    mocks.auth = createAuth('user-unit');
    mocks.request.mockResolvedValue({});
    mocks.ensureLocodeInternalModules.mockResolvedValue([]);
    mocks.getLocodeApplicationDetail.mockResolvedValue({ raw: {} });
    mocks.getLocodePersonalAppSet.mockResolvedValue({});
    mocks.listLocodeApplications.mockResolvedValue([]);
    mocks.listLocodeUserTenants.mockResolvedValue([]);
    mocks.loadProjectList.mockResolvedValue([]);
    mocks.saveLocodePersonalAppSet.mockResolvedValue(undefined);
    mocks.upsertProjectInList.mockResolvedValue(undefined);
    mocks.ensureLocodeProjectBootstrap.mockResolvedValue({
      status: 'ready',
      project: {
        id: 'app-1',
        vfsProjectId: 'app-1',
        applicationId: 'app-1',
      },
      application: {
        applicationId: 'app-1',
        appName: '考勤管理系统',
        raw: {
          applicationId: 'app-1',
          appName: '考勤管理系统',
        },
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    document.body.innerHTML = '';
    document.documentElement.className = '';
    window.localStorage?.clear?.();
    window.sessionStorage?.clear?.();
  });

  it('exposes user name and avatar preview URL to the preview shell', async () => {
    vi.stubEnv('VITE_LOCODE_API_PREFIX', '/apis/locode');
    mocks.auth = createAuth('user-unit', 'user-1', 'avatar-file-id');

    const host = await renderHost(createContext());

    await waitForAssertion(() => {
      expect(host.result.previewShellProps.userName).toBe('用户一');
      expect(host.result.previewShellProps.userAvatarUrl).toBe(
        '/apis/locode/file/download/preview/avatar-file-id',
      );
    });

    await host.unmount();
  });

  it('keeps the active VFS alive during StrictMode effect replay and disposes it on unmount', async () => {
    const host = await renderHost(createContext(), true);
    await waitForAssertion(() => {
      expect(host.result.previewShellProps.vfsAdapter).toBeTruthy();
    });

    const activeAdapter = host.result.previewShellProps.vfsAdapter as unknown as {
      disposed: boolean;
    };
    expect(activeAdapter.disposed).toBe(false);

    await host.unmount();
    expect(activeAdapter.disposed).toBe(true);
  });

  it('reports an external workspace change from realtime WebSocket events without tableDesign polling', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-17T10:00:00.000Z'));
    let instance:
      | {
          url: string;
          onmessage?: (event: { data: string }) => void;
          close: () => void;
        }
      | undefined;
    class FakeWebSocket {
      url: string;
      onmessage?: (event: { data: string }) => void;

      constructor(url: string) {
        this.url = url;
        instance = this;
      }

      close() {}
    }
    vi.stubGlobal('WebSocket', FakeWebSocket);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true })),
    );

    const host = await renderHost(createContext());
    await act(async () => {
      await Promise.resolve();
    });
    await waitForAssertion(() => {
      expect(instance).toBeTruthy();
    });

    expect(host.result.previewShellProps.externalWorkspaceChange).toBeUndefined();
    const statusScope = new URL(instance!.url).searchParams.get('statusScope');
    expect(statusScope).toBeTruthy();

    await act(async () => {
      instance?.onmessage?.({
        data: JSON.stringify({
          type: 'workspace-change',
          applicationId: 'app-1',
          statusScope,
          source: 'stdio',
          fileTreeUpdatedAt: '2026-06-17T10:00:01.500Z',
          fileTreeRevision: 'revision-1',
          changeId: 'change-1',
          reason: 'file-tree-manifest-updated',
          detectedAt: Date.parse('2026-06-17T10:00:01.500Z'),
        }),
      });
    });

    expect(host.result.previewShellProps.externalWorkspaceChange).toEqual(
      expect.objectContaining({
        applicationId: 'app-1',
        statusScope,
        source: 'locode-mcp-realtime',
        fileTreeUpdatedAt: '2026-06-17T10:00:01.500Z',
        fileTreeRevision: 'revision-1',
        changeId: 'change-1',
        reason: 'file-tree-manifest-updated',
      }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });

    expect(mocks.request).not.toHaveBeenCalledWith(
      '/app/module/tableDesign/app-1_files',
      expect.anything(),
    );

    await host.unmount();
  });

  it('replays activity snapshots after the persisted sequence, merges updates, authenticates, and acks', async () => {
    vi.useFakeTimers();
    const now = Date.parse('2026-06-17T10:00:00.000Z');
    vi.setSystemTime(now);
    mocks.mcpStatusToken = 'status-secret';
    window.localStorage.setItem('locode.mcp.statusScope:user-1', 'scope-activity');
    window.localStorage.setItem(
      'locode.mcp.activity:app-1:scope-activity',
      JSON.stringify({ lastSequence: 7 }),
    );
    let instance:
      | {
          url: string;
          onopen?: () => void;
          onmessage?: (event: { data: string }) => void;
          send: ReturnType<typeof vi.fn>;
          close: () => void;
        }
      | undefined;
    class FakeWebSocket {
      url: string;
      onopen?: () => void;
      onmessage?: (event: { data: string }) => void;
      send = vi.fn();

      constructor(url: string) {
        this.url = url;
        instance = this;
      }

      close() {}
    }
    vi.stubGlobal('WebSocket', FakeWebSocket);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true })),
    );

    const host = await renderHost(createContext());
    await act(async () => {
      await Promise.resolve();
    });
    await waitForAssertion(() => expect(instance).toBeTruthy());
    expect(new URL(instance!.url).searchParams.get('afterSequence')).toBe('7');
    instance?.onopen?.();
    expect(instance?.send).toHaveBeenCalledWith(
      JSON.stringify({ type: 'auth', token: 'status-secret' }),
    );

    const update = (sequence: number) => ({
      type: 'mcp-activity',
      schemaVersion: 1,
      eventId: `event-${sequence}`,
      operationId: `operation-${sequence}`,
      phase: 'succeeded',
      applicationId: 'app-1',
      statusScope: 'scope-activity',
      occurredAt: new Date(now).toISOString(),
      toolName: 'artifact_commit',
      targets: [
        {
          targetId: `page-${sequence}`,
          kind: 'file',
          fileId: `page-${sequence}`,
          surface: 'page',
          action: 'updated',
        },
      ],
      sequence,
      detectedAt: now,
      expiresAt: now + 120_000,
    });
    await act(async () => {
      instance?.onmessage?.({
        data: JSON.stringify({
          type: 'snapshot',
          applicationId: 'app-1',
          statusScope: 'scope-activity',
          clients: [],
          activities: [update(8)],
        }),
      });
      instance?.onmessage?.({ data: JSON.stringify(update(9)) });
    });

    expect(host.result.previewShellProps.externalMcpActivityBatch?.activities).toEqual([
      expect.objectContaining({ sequence: 8, eventId: 'event-8' }),
      expect.objectContaining({ sequence: 9, eventId: 'event-9' }),
    ]);
    const batchId = host.result.previewShellProps.externalMcpActivityBatch?.batchId;
    expect(batchId).toBeTruthy();
    await act(async () => {
      host.result.previewShellProps.acknowledgeMcpActivityBatch?.(batchId!);
    });
    expect(host.result.previewShellProps.externalMcpActivityBatch).toBeUndefined();
    await host.unmount();
  });

  it.each([
    {
      name: 'local development',
      pathname: '/?id=app-1',
      agentPrefix: '',
      healthPath: '/api/agent/health',
      websocketPath: '/api/agent/mcp/status/ws',
    },
    {
      name: 'the /locode2 deployment',
      pathname: '/locode2/?id=app-1',
      agentPrefix: '',
      healthPath: '/locode2/agents/health',
      websocketPath: '/locode2/agents/mcp/status/ws',
    },
    {
      name: 'the Cloud deployment',
      pathname: '/locode/shenbi/?id=app-1',
      agentPrefix: '/locode/shenbi/api/agent',
      healthPath: '/locode/shenbi/api/agent/health',
      websocketPath: '/locode/shenbi/api/agent/mcp/status/ws',
    },
  ])(
    'resolves MCP health and realtime endpoints for $name',
    async ({ pathname, agentPrefix, healthPath, websocketPath }) => {
      window.history.replaceState(null, '', pathname);
      vi.stubEnv('VITE_LOCODE_AGENT_PREFIX', agentPrefix);
      let socketUrl: string | undefined;
      class FakeWebSocket {
        onopen?: () => void;
        onmessage?: (event: { data: string }) => void;
        onclose?: () => void;
        onerror?: () => void;

        constructor(url: string) {
          socketUrl = url;
        }

        close() {}
      }
      const fetchMock = vi.fn(async () => ({ ok: true }));
      vi.stubGlobal('WebSocket', FakeWebSocket);
      vi.stubGlobal('fetch', fetchMock);

      const host = await renderHost(createContext());
      await waitForAssertion(() => {
        expect(socketUrl).toBeTruthy();
      });

      expect(fetchMock).toHaveBeenCalledWith(
        new URL(healthPath, window.location.href).toString(),
        expect.objectContaining({ method: 'GET', cache: 'no-store' }),
      );
      const resolvedSocketUrl = new URL(socketUrl!);
      expect(resolvedSocketUrl.pathname).toBe(websocketPath);
      expect(resolvedSocketUrl.searchParams.get('applicationId')).toBe('app-1');
      expect(resolvedSocketUrl.searchParams.get('statusScope')).toBeTruthy();

      await host.unmount();
    },
  );

  it('uses local receipt time for realtime MCP status when server and browser clocks differ', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-17T10:00:00.000Z'));
    window.history.replaceState(null, '', '/locode2/?id=app-1');
    let instance:
      | {
          url: string;
          onmessage?: (event: { data: string }) => void;
          onclose?: () => void;
          onerror?: () => void;
          close: () => void;
        }
      | undefined;
    class FakeWebSocket {
      url: string;
      onmessage?: (event: { data: string }) => void;
      onopen?: () => void;
      onclose?: () => void;
      onerror?: () => void;

      constructor(url: string) {
        this.url = url;
        instance = this;
      }

      close() {}
    }
    vi.stubGlobal('WebSocket', FakeWebSocket);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true })),
    );

    const host = await renderHost(createContext());
    await act(async () => {
      await Promise.resolve();
    });
    await waitForAssertion(() => {
      expect(instance).toBeTruthy();
    });
    expect(instance?.url).toContain('/locode2/agents/mcp/status/ws?applicationId=app-1');
    const statusScope = new URL(instance!.url).searchParams.get('statusScope');
    expect(statusScope).toBeTruthy();

    await act(async () => {
      instance?.onmessage?.({
        data: JSON.stringify({
          type: 'status',
          status: {
            applicationId: 'app-1',
            statusScope,
            clientId: 'codex',
            clientName: 'Codex',
            source: 'stdio',
            connected: true,
            active: true,
            lastSeenAt: '2026-06-17T09:59:45.000Z',
            lastActivityAt: '2026-06-17T09:59:45.000Z',
            lastToolName: 'mcp__locode_context__get',
          },
        }),
      });
    });

    expect(host.result.previewShellProps.codexMcpStatus).toEqual(
      expect.objectContaining({
        connected: true,
        active: true,
        lastToolName: 'mcp__locode_context__get',
      }),
    );

    await act(async () => {
      instance?.onmessage?.({
        data: JSON.stringify({
          type: 'status',
          status: {
            applicationId: 'app-1',
            statusScope,
            clientId: 'another-codex',
            clientName: 'Codex',
            source: 'stdio',
            connected: true,
            active: false,
            lastSeenAt: '2026-06-17T09:59:45.500Z',
          },
        }),
      });
    });

    expect(host.result.previewShellProps.codexMcpStatus).toEqual(
      expect.objectContaining({
        connected: true,
        active: true,
        lastToolName: 'mcp__locode_context__get',
      }),
    );

    await act(async () => {
      instance?.onmessage?.({
        data: JSON.stringify({
          type: 'status',
          status: {
            applicationId: 'app-1',
            statusScope,
            clientId: 'codex',
            clientName: 'Codex',
            source: 'stdio',
            connected: true,
            active: false,
            lastSeenAt: '2026-06-17T09:59:46.000Z',
            lastActivityAt: '2026-06-17T09:59:45.000Z',
            lastToolName: 'mcp__locode_context__get',
          },
        }),
      });
    });

    expect(host.result.previewShellProps.codexMcpStatus).toEqual(
      expect.objectContaining({
        connected: true,
        active: true,
        lastToolName: 'mcp__locode_context__get',
      }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });

    expect(host.result.previewShellProps.codexMcpStatus).toEqual(
      expect.objectContaining({
        connected: true,
        active: false,
      }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(70_000);
    });

    expect(host.result.previewShellProps.codexMcpConnected).toBe(false);
    await host.unmount();
  });

  it('replaces MCP clients from snapshots and removes explicitly disconnected clients', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-17T10:00:00.000Z'));
    let instance:
      | {
          url: string;
          onmessage?: (event: { data: string }) => void;
          close: () => void;
        }
      | undefined;
    class FakeWebSocket {
      url: string;
      onmessage?: (event: { data: string }) => void;

      constructor(url: string) {
        this.url = url;
        instance = this;
      }

      close() {}
    }
    vi.stubGlobal('WebSocket', FakeWebSocket);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true })),
    );

    const host = await renderHost(createContext());
    await waitForAssertion(() => expect(instance).toBeTruthy());
    const statusScope = new URL(instance!.url).searchParams.get('statusScope');
    const activeClient = {
      applicationId: 'app-1',
      statusScope,
      clientId: 'active-codex',
      connected: true,
      active: true,
      lastSeenAt: '2026-06-17T09:59:45.000Z',
      lastActivityAt: '2026-06-17T09:59:45.000Z',
      lastToolName: 'context_get',
    };
    const idleClient = {
      applicationId: 'app-1',
      statusScope,
      clientId: 'idle-codex',
      connected: true,
      active: false,
      lastSeenAt: '2026-06-17T09:59:45.500Z',
    };

    await act(async () => {
      instance?.onmessage?.({
        data: JSON.stringify({
          type: 'snapshot',
          applicationId: 'app-1',
          statusScope,
          clients: [activeClient, idleClient],
        }),
      });
    });
    expect(host.result.previewShellProps.codexMcpStatus).toEqual(
      expect.objectContaining({ connected: true, active: true, lastToolName: 'context_get' }),
    );

    await act(async () => {
      instance?.onmessage?.({
        data: JSON.stringify({
          type: 'snapshot',
          applicationId: 'app-1',
          statusScope,
          clients: [idleClient],
        }),
      });
    });
    expect(host.result.previewShellProps.codexMcpStatus).toEqual({
      connected: true,
      active: false,
      lastSeenAt: '2026-06-17T09:59:45.500Z',
    });

    await act(async () => {
      instance?.onmessage?.({
        data: JSON.stringify({
          type: 'status',
          status: { ...idleClient, connected: false },
        }),
      });
    });
    expect(host.result.previewShellProps.codexMcpStatus).toEqual({
      connected: false,
      active: false,
    });
    await host.unmount();
  });

  it('disconnects on close and ignores late events from a replaced MCP status socket', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-17T10:00:00.000Z'));
    class FakeWebSocket {
      url: string;
      onopen?: () => void;
      onmessage?: (event: { data: string }) => void;
      onclose?: () => void;
      onerror?: () => void;
      close = vi.fn();

      constructor(url: string) {
        this.url = url;
        instances.push(this);
      }
    }
    const instances: FakeWebSocket[] = [];
    vi.stubGlobal('WebSocket', FakeWebSocket);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true })),
    );

    const host = await renderHost(createContext());
    await waitForAssertion(() => expect(instances).toHaveLength(1));
    const firstSocket = instances[0]!;
    const statusScope = new URL(firstSocket.url).searchParams.get('statusScope');
    firstSocket.onopen?.();
    await act(async () => {
      firstSocket.onmessage?.({
        data: JSON.stringify({
          type: 'status',
          status: {
            applicationId: 'app-1',
            statusScope,
            clientId: 'first-codex',
            connected: true,
            active: true,
            lastSeenAt: '2026-06-17T10:00:00.000Z',
            lastActivityAt: '2026-06-17T10:00:00.000Z',
            lastToolName: 'context_get',
          },
        }),
      });
    });
    expect(host.result.previewShellProps.codexMcpStatus).toEqual(
      expect.objectContaining({ connected: true, active: true }),
    );

    await act(async () => {
      firstSocket.onclose?.();
    });
    expect(host.result.previewShellProps.codexMcpStatus).toEqual({
      connected: false,
      active: false,
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    await waitForAssertion(() => expect(instances).toHaveLength(2));
    const secondSocket = instances[1]!;

    await act(async () => {
      firstSocket.onmessage?.({
        data: JSON.stringify({
          type: 'status',
          status: {
            applicationId: 'app-1',
            statusScope,
            clientId: 'late-codex',
            connected: true,
            active: true,
            lastSeenAt: '2026-06-17T10:00:03.000Z',
            lastActivityAt: '2026-06-17T10:00:03.000Z',
            lastToolName: 'late_context_get',
          },
        }),
      });
      firstSocket.onerror?.();
    });
    expect(host.result.previewShellProps.codexMcpStatus).toEqual({
      connected: false,
      active: false,
    });
    expect(secondSocket.close).not.toHaveBeenCalled();

    await act(async () => {
      secondSocket.onmessage?.({
        data: JSON.stringify({
          type: 'snapshot',
          applicationId: 'app-1',
          statusScope,
          clients: [
            {
              applicationId: 'app-1',
              statusScope,
              clientId: 'second-codex',
              connected: true,
              active: false,
              lastSeenAt: '2026-06-17T10:00:03.000Z',
            },
          ],
        }),
      });
    });
    expect(host.result.previewShellProps.codexMcpStatus).toEqual({
      connected: true,
      active: false,
      lastSeenAt: '2026-06-17T10:00:03.000Z',
    });
    await host.unmount();
  });

  it('ignores realtime MCP status from another user scope or application', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-17T10:00:00.000Z'));
    let instance:
      | {
          url: string;
          onmessage?: (event: { data: string }) => void;
          close: () => void;
        }
      | undefined;
    class FakeWebSocket {
      url: string;
      onmessage?: (event: { data: string }) => void;

      constructor(url: string) {
        this.url = url;
        instance = this;
      }

      close() {}
    }
    vi.stubGlobal('WebSocket', FakeWebSocket);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true })),
    );

    const host = await renderHost(createContext());
    await act(async () => {
      await Promise.resolve();
    });
    await waitForAssertion(() => {
      expect(instance).toBeTruthy();
    });
    const statusScope = new URL(instance!.url).searchParams.get('statusScope');
    expect(statusScope).toBeTruthy();

    await act(async () => {
      instance?.onmessage?.({
        data: JSON.stringify({
          type: 'status',
          status: {
            applicationId: 'app-1',
            statusScope: 'another-user-scope',
            clientId: 'codex',
            clientName: 'Codex',
            source: 'stdio',
            connected: true,
            active: true,
            lastSeenAt: '2026-06-17T10:00:00.000Z',
            lastActivityAt: '2026-06-17T10:00:00.000Z',
            lastToolName: 'mcp__locode_context__get',
          },
        }),
      });
    });

    expect(host.result.previewShellProps.codexMcpConnected).toBe(false);

    await act(async () => {
      instance?.onmessage?.({
        data: JSON.stringify({
          type: 'status',
          status: {
            applicationId: 'app-2',
            statusScope,
            clientId: 'opencode',
            clientName: 'OpenCode',
            source: 'stdio',
            connected: true,
            active: true,
            lastSeenAt: '2026-06-17T10:00:00.000Z',
            lastActivityAt: '2026-06-17T10:00:00.000Z',
            lastToolName: 'context_get',
          },
        }),
      });
    });

    expect(host.result.previewShellProps.codexMcpConnected).toBe(false);
    await host.unmount();
  });

  it('does not create the realtime WebSocket while the agent API is unavailable', async () => {
    vi.useFakeTimers();
    window.history.replaceState(null, '', '/locode2/?id=app-1');
    let connectionCount = 0;
    class FakeWebSocket {
      constructor() {
        connectionCount += 1;
      }

      close() {}
    }
    const fetchMock = vi.fn<() => Promise<{ ok: boolean }>>(async () => {
      throw new Error('agent api unavailable');
    });
    vi.stubGlobal('WebSocket', FakeWebSocket);
    vi.stubGlobal('fetch', fetchMock);

    const host = await renderHost(createContext());
    await act(async () => {
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/locode2/agents/health'),
      expect.objectContaining({ method: 'GET', cache: 'no-store' }),
    );
    expect(connectionCount).toBe(0);

    fetchMock.mockResolvedValue({ ok: true });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });

    expect(connectionCount).toBe(1);
    await host.unmount();
  });

  it('prefers the application detail topUnit over the user login topUnit', async () => {
    mocks.ensureLocodeProjectBootstrap.mockResolvedValue({
      status: 'ready',
      applicationTopUnit: 'Tudaelci',
      project: {
        id: 'app-1',
        vfsProjectId: 'app-1',
        applicationId: 'app-1',
      },
      application: {
        applicationId: 'app-1',
        appName: '考勤管理系统',
        topUnit: 'Tudaelci',
        raw: {
          applicationId: 'app-1',
          appName: '考勤管理系统',
          topUnit: 'Tudaelci',
        },
      },
    });

    const host = await renderHost(createContext('url-unit'));

    await waitForAssertion(() => {
      expect(host.result.previewShellProps.resolvedTopUnit).toBe('Tudaelci');
      expect(host.result.previewShellProps.resolvedApplicationTopUnit).toBe('Tudaelci');
      expect(mocks.ensureLocodeInternalModules).not.toHaveBeenCalled();
    });
    expect(host.result.previewShellProps.resolvedTopUnit).toBe('Tudaelci');
    expect((host.result.previewShellProps.vfsAdapter as any).options.getTopUnit()).toBe('Tudaelci');

    await act(async () => {
      await host.result.previewShellProps.onSelectTenant('other-selected-tenant');
    });
    await waitForAssertion(() => {
      expect(host.result.previewShellProps.selectedTopUnit).toBe('other-selected-tenant');
      expect(host.result.previewShellProps.resolvedTopUnit).toBe('Tudaelci');
    });
    expect(
      resolveLocodeHostTopUnit({
        projectId: host.result.projectBootstrap.projectId,
        resolvedApplicationTopUnit: host.result.previewShellProps.resolvedApplicationTopUnit,
        selectedTopUnit: host.result.previewShellProps.selectedTopUnit,
        resolvedTopUnit: host.result.previewShellProps.resolvedTopUnit,
      }),
    ).toBe('Tudaelci');
    expect((host.result.previewShellProps.vfsAdapter as any).options.getTopUnit()).toBe('Tudaelci');
    await waitForAssertion(() => {
      expect(mocks.listLocodeApplications).toHaveBeenCalledWith(expect.anything(), {
        topUnit: 'user-unit',
        involved: true,
      });
    });

    await host.unmount();
  });

  it('hydrates tenant metadata for cached application projects outside the current list topUnit', async () => {
    mocks.ensureLocodeProjectBootstrap.mockResolvedValue({
      status: 'ready',
      project: {
        id: 'app-1',
        vfsProjectId: 'app-1',
        applicationId: 'app-1',
      },
      application: {
        applicationId: 'app-1',
        appName: '考勤管理系统',
        topUnit: 'Tudaelci',
        raw: {
          applicationId: 'app-1',
          appName: '考勤管理系统',
          topUnit: 'Tudaelci',
        },
      },
    });
    mocks.listLocodeApplications.mockResolvedValue([
      {
        applicationId: 'app-1',
        appName: '考勤管理系统',
        topUnit: 'Tudaelci',
        tenantName: '南大先腾',
        raw: {
          applicationId: 'app-1',
          appName: '考勤管理系统',
          topUnit: 'Tudaelci',
          tenantName: '南大先腾',
        },
      },
    ]);
    mocks.loadProjectList.mockResolvedValue([
      {
        id: 'locode',
        vfsProjectId: 'locode',
        applicationId: 'locode',
        projectName: '乐扣平台应用',
        lastOpenedAt: 1,
      },
    ]);
    mocks.getLocodeApplicationDetail.mockResolvedValue({
      applicationId: 'locode',
      appName: '乐扣平台应用',
      topUnit: 'system',
      tenantName: '乐扣平台',
      raw: {
        applicationId: 'locode',
        appName: '乐扣平台应用',
        topUnit: 'system',
        tenantName: '乐扣平台',
      },
    });

    const host = await renderHost(createContext('url-unit'));

    await waitForAssertion(() => {
      expect(host.result.previewShellProps.backendApplications).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            applicationId: 'locode',
            topUnit: 'system',
            tenantName: '乐扣平台',
          }),
        ]),
      );
    });
    expect(mocks.upsertProjectInList).toHaveBeenCalledWith(
      expect.objectContaining({
        applicationId: 'locode',
        topUnit: 'system',
        tenantName: '乐扣平台',
      }),
    );

    await host.unmount();
  });

  it('falls back to the user login topUnit when the application detail has no topUnit', async () => {
    const host = await renderHost(createContext('url-unit'));

    await waitForAssertion(() => {
      expect(host.result.previewShellProps.resolvedTopUnit).toBe('user-unit');
      expect(mocks.ensureLocodeInternalModules).not.toHaveBeenCalled();
    });
    expect(host.result.previewShellProps.resolvedTopUnit).toBe('user-unit');
    expect((host.result.previewShellProps.vfsAdapter as any).options.getTopUnit()).toBe(
      'user-unit',
    );

    await host.unmount();
  });

  it('resolves tenant role from userPower and exposes it to preview shell props', async () => {
    mocks.request.mockImplementation(async (path: string) => {
      if (path === '/sys/auth/userPower/tenant-2') {
        return {
          userGroupRoles: {
            'tenant-2': {
              roleCode: 'tenantAdmin',
            },
          },
        };
      }
      return {
        userGroupRoles: {
          'user-unit': {
            roleCode: 'tenantOwner',
            roleName: '租户拥有者',
          },
        },
      };
    });

    const host = await renderHost(createContext('url-unit'));

    await waitForAssertion(() => {
      expect(mocks.request).toHaveBeenCalledWith('/sys/auth/userPower/user-unit');
      expect(host.result.previewShellProps.resolvedTenantRole).toBe('tenantOwner');
      expect(host.result.previewShellProps.resolvedTenantRoleName).toBe('租户拥有者');
    });
    await act(async () => {
      await changeLanguage('en-US');
    });
    expect(host.result.previewShellProps.resolvedTenantRoleName).toBe('租户拥有者'); // Backend-provided caption remains verbatim.
    expect(mocks.request).toHaveBeenCalledTimes(1);
    await act(async () => {
      await changeLanguage('zh-CN');
    });
    expect(host.result.previewShellProps.resolvedTenantRoleName).toBe('租户拥有者');

    await act(async () => {
      await host.result.previewShellProps.onSelectTenant('tenant-2');
    });

    await waitForAssertion(() => {
      expect(mocks.request).toHaveBeenCalledWith('/sys/auth/userPower/tenant-2');
      expect(host.result.previewShellProps.resolvedTenantRole).toBe('tenantAdmin');
      expect(host.result.previewShellProps.resolvedTenantRoleName).toBe('租户管理员');
    });

    await act(async () => {
      await changeLanguage('en-US');
    });
    expect(host.result.previewShellProps.resolvedTenantRoleName).toBe('Tenant administrator');
    expect(mocks.request).toHaveBeenCalledTimes(2);
    await act(async () => {
      await changeLanguage('zh-CN');
    });

    await host.unmount();

    const hostAgain = await renderHost(createContext('url-unit'));
    await waitForAssertion(() => {
      expect(hostAgain.result.previewShellProps.resolvedTenantRole).toBe('tenantOwner');
      expect(mocks.request).toHaveBeenCalledTimes(3);
    });

    await hostAgain.unmount();
  });

  it('uses the matched backend application topUnit before the user login topUnit', async () => {
    mocks.listLocodeApplications.mockResolvedValue([
      {
        applicationId: 'app-1',
        appName: '考勤管理系统',
        topUnit: 'list-unit',
        raw: {
          applicationId: 'app-1',
          appName: '考勤管理系统',
          topUnit: 'list-unit',
        },
      },
    ]);

    const host = await renderHost(createContext('url-unit'));

    await waitForAssertion(() => {
      expect(host.result.previewShellProps.resolvedTopUnit).toBe('list-unit');
      expect(mocks.ensureLocodeInternalModules).not.toHaveBeenCalled();
    });
    expect((host.result.previewShellProps.vfsAdapter as any).options.getTopUnit()).toBe(
      'list-unit',
    );

    await host.unmount();
  });

  it('falls back to the bootstrap topUnit when application and user topUnit are missing', async () => {
    mocks.auth = createAuth();

    const host = await renderHost(createContext('url-unit'));

    await waitForAssertion(() => {
      expect(host.result.previewShellProps.resolvedTopUnit).toBe('url-unit');
      expect(mocks.ensureLocodeInternalModules).not.toHaveBeenCalled();
    });
    expect(host.result.previewShellProps.resolvedTopUnit).toBe('url-unit');
    expect((host.result.previewShellProps.vfsAdapter as any).options.getTopUnit()).toBe('url-unit');
    expect(host.result.previewShellProps.resolvedApplicationTopUnit).toBeUndefined();
    expect(
      resolveLocodeHostTopUnit({
        projectId: host.result.projectBootstrap.projectId,
        resolvedApplicationTopUnit: host.result.previewShellProps.resolvedApplicationTopUnit,
        selectedTopUnit: host.result.previewShellProps.selectedTopUnit,
        resolvedTopUnit: host.result.previewShellProps.resolvedTopUnit,
      }),
    ).toBeUndefined();

    await host.unmount();
  });

  it('uses locode appSet as the default tenant for lazy application loading', async () => {
    mocks.getLocodePersonalAppSet.mockResolvedValue({ topUnit: 'appset-unit', raw: {} });
    mocks.listLocodeUserTenants.mockResolvedValue([
      { topUnit: 'appset-unit', tenantName: '偏好租户', raw: {} },
      { topUnit: 'tenant-2', tenantName: '测试租户', raw: {} },
    ]);

    const host = await renderHost(createContext());

    await waitForAssertion(() => {
      expect(host.result.previewShellProps.selectedTopUnit).toBe('appset-unit');
      expect(mocks.listLocodeApplications).toHaveBeenCalledWith(expect.anything(), {
        topUnit: 'appset-unit',
        involved: true,
      });
    });
    expect(host.result.previewShellProps.tenantOptions).toEqual([
      expect.objectContaining({ topUnit: 'appset-unit', tenantName: '偏好租户' }),
      expect.objectContaining({ topUnit: 'tenant-2', tenantName: '测试租户' }),
    ]);

    await host.unmount();
  });

  it('redirects to the admin page after login and uses the first tenant when URL topUnit is missing', async () => {
    window.history.replaceState(null, '', '/?id=app-1');
    mocks.auth = createUnauthenticatedAuth();
    mocks.auth.login.mockResolvedValue(true);
    mocks.listLocodeUserTenants.mockResolvedValue([
      { topUnit: 'tenant-1', tenantName: '业务租户一', raw: {} },
      { topUnit: 'tenant-2', tenantName: '业务租户二', raw: {} },
    ]);

    const host = await renderHost(createContext());

    await waitForAssertion(() => {
      const dialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
      expect(dialogOptions.content.props.onSubmit).toBeTypeOf('function');
    });

    const dialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
    await act(async () => {
      await dialogOptions.content.props.onSubmit({
        username: 'admin',
        password: '123456',
        mode: 'password',
      });
    });

    expect(mocks.auth.login).toHaveBeenCalledWith({
      username: 'admin',
      password: '123456',
      mode: 'password',
    });
    expect(mocks.saveLocodePersonalAppSet).toHaveBeenCalledWith(expect.anything(), {
      topUnit: 'tenant-1',
    });
    expect(window.location.search).toBe('?topUnit=tenant-1');

    await host.unmount();
  });

  it('redirects to the last selected tenant after login when it remains selectable', async () => {
    window.history.replaceState(null, '', '/?id=app-1');
    window.localStorage.setItem('locode.lastSelectedTopUnit', 'tenant-2');
    mocks.auth = createUnauthenticatedAuth();
    mocks.auth.login.mockResolvedValue(true);
    mocks.listLocodeUserTenants.mockResolvedValue([
      { topUnit: 'tenant-1', tenantName: '业务租户一', raw: {} },
      { topUnit: 'tenant-2', tenantName: '业务租户二', raw: {} },
    ]);

    const host = await renderHost(createContext());

    await waitForAssertion(() => {
      const dialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
      expect(dialogOptions.content.props.onSubmit).toBeTypeOf('function');
    });

    const dialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
    await act(async () => {
      await dialogOptions.content.props.onSubmit({
        username: 'admin',
        password: '123456',
        mode: 'password',
      });
    });

    expect(mocks.saveLocodePersonalAppSet).toHaveBeenCalledWith(expect.anything(), {
      topUnit: 'tenant-2',
    });
    expect(window.location.search).toBe('?topUnit=tenant-2');

    await host.unmount();
  });

  it('prefers the one-time post-login tenant over stale personal appSet defaults', async () => {
    window.sessionStorage.setItem('locode.postLoginTopUnit', 'tenant-1');
    mocks.getLocodePersonalAppSet.mockResolvedValue({ topUnit: 'appset-unit', raw: {} });
    mocks.listLocodeUserTenants.mockResolvedValue([
      { topUnit: 'tenant-1', tenantName: '业务租户一', raw: {} },
      { topUnit: 'appset-unit', tenantName: '偏好租户', raw: {} },
    ]);

    const host = await renderHost(createContext());

    await waitForAssertion(() => {
      expect(host.result.previewShellProps.selectedTopUnit).toBe('tenant-1');
      expect(window.sessionStorage.getItem('locode.postLoginTopUnit')).toBeNull();
    });

    await host.unmount();
  });

  it('shows the system tenant first for platform admins', async () => {
    mocks.auth = createAuth('tenant-1', 'admin');
    mocks.getLocodePersonalAppSet.mockResolvedValue({ topUnit: 'system', raw: {} });
    mocks.listLocodeUserTenants.mockResolvedValue([
      { topUnit: 'system', tenantName: '乐扣平台', raw: {} },
      { topUnit: 'tenant-1', tenantName: '业务租户', raw: {} },
    ]);

    const host = await renderHost(createContext('tenant-1'));

    await waitForAssertion(() => {
      expect(host.result.previewShellProps.selectedTopUnit).toBe('tenant-1');
      expect(host.result.previewShellProps.tenantOptions).toEqual([
        expect.objectContaining({ topUnit: 'system', tenantName: '乐扣平台' }),
        expect.objectContaining({ topUnit: 'tenant-1', tenantName: '业务租户' }),
      ]);
      expect(mocks.listLocodeApplications).toHaveBeenCalledWith(expect.anything(), {
        topUnit: 'tenant-1',
        involved: true,
      });
    });

    await host.unmount();
  });

  it('hides the system tenant for non-admin users', async () => {
    mocks.auth = createAuth('tenant-1', '陶荣');
    mocks.getLocodePersonalAppSet.mockResolvedValue({ topUnit: 'tenant-1', raw: {} });
    mocks.listLocodeUserTenants.mockResolvedValue([
      { topUnit: 'system', tenantName: '乐扣平台', raw: {} },
      { topUnit: 'tenant-1', tenantName: '业务租户', raw: {} },
    ]);

    const host = await renderHost(createContext('tenant-1'));

    await waitForAssertion(() => {
      expect(host.result.previewShellProps.tenantOptions).toEqual([
        expect.objectContaining({ topUnit: 'tenant-1', tenantName: '业务租户' }),
      ]);
    });

    await host.unmount();
  });

  it('falls back to the first available tenant when saved defaults are not selectable', async () => {
    mocks.auth = createAuth('missing-login-unit');
    mocks.getLocodePersonalAppSet.mockResolvedValue({ topUnit: 'missing-appset-unit', raw: {} });
    mocks.listLocodeUserTenants.mockResolvedValue([
      { topUnit: 'tenant-1', tenantName: '业务租户一', raw: {} },
      { topUnit: 'tenant-2', tenantName: '业务租户二', raw: {} },
    ]);

    const host = await renderHost(createContext('missing-url-unit'));

    await waitForAssertion(() => {
      expect(host.result.previewShellProps.selectedTopUnit).toBe('tenant-1');
      expect(host.result.previewShellProps.resolvedTopUnit).toBe('tenant-1');
      expect(mocks.listLocodeApplications).toHaveBeenCalledWith(expect.anything(), {
        topUnit: 'tenant-1',
        involved: true,
      });
    });
    expect(window.localStorage.getItem('locode.lastSelectedTopUnit:user-1')).toBe('tenant-1');

    await host.unmount();
  });

  it('restores the last selected tenant when it is still available', async () => {
    window.localStorage.setItem('locode.lastSelectedTopUnit:user-1', 'tenant-2');
    mocks.getLocodePersonalAppSet.mockResolvedValue({ topUnit: 'tenant-1', raw: {} });
    mocks.listLocodeUserTenants.mockResolvedValue([
      { topUnit: 'tenant-1', tenantName: '业务租户一', raw: {} },
      { topUnit: 'tenant-2', tenantName: '业务租户二', raw: {} },
    ]);

    const host = await renderHost(createContext());

    await waitForAssertion(() => {
      expect(host.result.previewShellProps.selectedTopUnit).toBe('tenant-2');
      expect(mocks.listLocodeApplications).toHaveBeenCalledWith(expect.anything(), {
        topUnit: 'tenant-2',
        involved: true,
      });
    });

    await host.unmount();
  });

  it.each<{
    name: string;
    context: LocodeShellContext;
    expectedTopUnit: string;
  }>([
    {
      name: 'honors the explicit workbench tenant over saved and login defaults',
      context: { source: 'locode', bootstrapTopUnit: 'tenant-2' },
      expectedTopUnit: 'tenant-2',
    },
    {
      name: 'ignores an explicit workbench tenant outside the available tenant list',
      context: { source: 'locode', bootstrapTopUnit: 'unavailable-tenant' },
      expectedTopUnit: 'tenant-1',
    },
    {
      name: 'keeps saved defaults for a workbench entry without an explicit tenant',
      context: { source: 'locode' },
      expectedTopUnit: 'tenant-1',
    },
    {
      name: 'keeps saved defaults for an IDE entry with an application ID',
      context: { source: 'locode', applicationId: 'app-1', bootstrapTopUnit: 'tenant-2' },
      expectedTopUnit: 'tenant-1',
    },
    {
      name: 'keeps saved defaults for an IDE entry with a project ID',
      context: { source: 'locode', projectId: 'app-1', bootstrapTopUnit: 'tenant-2' },
      expectedTopUnit: 'tenant-1',
    },
  ])('$name', async ({ context, expectedTopUnit }) => {
    mocks.auth = createAuth('tenant-1');
    window.localStorage.setItem('locode.lastSelectedTopUnit:user-1', 'tenant-1');
    mocks.getLocodePersonalAppSet.mockResolvedValue({ topUnit: 'tenant-1', raw: {} });
    mocks.listLocodeUserTenants.mockResolvedValue([
      { topUnit: 'tenant-1', tenantName: '偏好租户', raw: {} },
      { topUnit: 'tenant-2', tenantName: '目标租户', raw: {} },
    ]);

    const host = await renderHost(context);

    await waitForAssertion(() => {
      expect(host.result.previewShellProps.selectedTopUnit).toBe(expectedTopUnit);
      expect(mocks.listLocodeApplications).toHaveBeenCalledWith(expect.anything(), {
        topUnit: expectedTopUnit,
        involved: true,
      });
    });

    await host.unmount();
  });

  it('saves selected tenant and lazily loads that tenant application list', async () => {
    mocks.getLocodePersonalAppSet.mockResolvedValue({ topUnit: 'appset-unit', raw: {} });
    mocks.listLocodeUserTenants.mockResolvedValue([
      { topUnit: 'appset-unit', tenantName: '偏好租户', raw: {} },
      { topUnit: 'tenant-2', tenantName: '测试租户', raw: {} },
    ]);

    const host = await renderHost(createContext('url-unit'));

    await waitForAssertion(() => {
      expect(host.result.previewShellProps.selectedTopUnit).toBe('appset-unit');
    });

    await act(async () => {
      await host.result.previewShellProps.onSelectTenant('tenant-2');
    });

    expect(mocks.saveLocodePersonalAppSet).toHaveBeenCalledWith(expect.anything(), {
      topUnit: 'tenant-2',
    });
    await waitForAssertion(() => {
      expect(mocks.listLocodeApplications).toHaveBeenCalledWith(expect.anything(), {
        topUnit: 'tenant-2',
        involved: true,
      });
    });

    await host.unmount();
  });

  it('routes unauthenticated dialog state through the host and restores the login name after register', async () => {
    mocks.auth = createUnauthenticatedAuth();

    const host = await renderHost(createContext());

    await waitForAssertion(() => {
      const dialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
      expect(dialogOptions.content.props.onOpenRegister).toBeTypeOf('function');
      expect(dialogOptions.content.props.onOpenForgotPassword).toBeTypeOf('function');
    });

    const loginDialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
    await act(async () => {
      loginDialogOptions.content.props.onOpenRegister();
    });

    await waitForAssertion(() => {
      const registerDialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
      expect(registerDialogOptions.content.props.onSendVerifyCode).toBe(mocks.auth.sendVerifyCode);
      expect(registerDialogOptions.content.props.onSubmit).toBe(mocks.auth.register);
      expect(registerDialogOptions.content.props.onReturnToLogin).toBeTypeOf('function');
    });

    const registerDialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
    await act(async () => {
      registerDialogOptions.content.props.onReturnToLogin({ loginName: 'zhangsan' });
    });

    await waitForAssertion(() => {
      const nextLoginDialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
      expect(nextLoginDialogOptions.content.props.initialUsername).toBe('zhangsan');
      expect(nextLoginDialogOptions.content.props.onOpenForgotPassword).toBeTypeOf('function');
    });

    await act(async () => {
      const nextLoginDialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
      nextLoginDialogOptions.content.props.onOpenForgotPassword();
    });

    await waitForAssertion(() => {
      const forgotDialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
      expect(forgotDialogOptions.content.props.onSendVerifyCode).toBe(mocks.auth.sendVerifyCode);
      expect(forgotDialogOptions.content.props.onSubmit).toBe(mocks.auth.resetPassword);
      expect(forgotDialogOptions.content.props.onReturnToLogin).toBeTypeOf('function');
    });

    await host.unmount();
  });

  it('switches to the set-password dialog when login reports an expired password', async () => {
    mocks.auth = createUnauthenticatedAuth();
    mocks.auth.login.mockRejectedValue(new Error('密码已过期，请重新设置密码！'));

    const host = await renderHost(createContext());

    await waitForAssertion(() => {
      const dialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
      expect(dialogOptions.content.props.onSubmit).toBeTypeOf('function');
    });

    const loginDialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
    await act(async () => {
      await loginDialogOptions.content.props.onSubmit({
        username: 'zhangsan',
        password: 'Abc123!@#',
        mode: 'password',
      });
    });

    await waitForAssertion(() => {
      const dialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
      expect(dialogOptions.content.props.initialUsername).toBe('zhangsan');
      expect(dialogOptions.content.props.noticeMessage).toContain('密码已过期');
      expect(dialogOptions.content.props.onSuccess).toBeTypeOf('function');
      expect(dialogOptions.content.props.onReturnToLogin).toBeTypeOf('function');
    });

    await act(async () => {
      const setPasswordDialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
      setPasswordDialogOptions.content.props.onReturnToLogin({ loginName: 'zhangsan' });
    });

    await waitForAssertion(() => {
      const dialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
      expect(dialogOptions.content.props.initialUsername).toBe('zhangsan');
      expect(dialogOptions.content.props.onOpenForgotPassword).toBeTypeOf('function');
    });

    await host.unmount();
  });

  it('strips URL query params while showing login, register, and forgot-password views', async () => {
    window.history.replaceState(null, '', '/locode?id=app-1&token=secret&topUnit=tenant-1#login');
    mocks.auth = createUnauthenticatedAuth();

    const host = await renderHost(createContext('tenant-1'));

    await waitForAssertion(() => {
      expect(window.location.pathname).toBe('/locode');
      expect(window.location.search).toBe('');
      expect(window.location.hash).toBe('#login');
      const dialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
      expect(dialogOptions.content.props.onOpenRegister).toBeTypeOf('function');
      expect(dialogOptions.content.props.onOpenForgotPassword).toBeTypeOf('function');
    });

    const loginDialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
    await act(async () => {
      loginDialogOptions.content.props.onOpenRegister();
    });

    await waitForAssertion(() => {
      expect(window.location.search).toBe('');
      const registerDialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
      expect(registerDialogOptions.content.props.onReturnToLogin).toBeTypeOf('function');
    });

    const registerDialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
    await act(async () => {
      registerDialogOptions.content.props.onReturnToLogin();
    });
    await act(async () => {
      const nextLoginDialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
      nextLoginDialogOptions.content.props.onOpenForgotPassword();
    });

    await waitForAssertion(() => {
      expect(window.location.search).toBe('');
      const forgotDialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
      expect(forgotDialogOptions.content.props.onReturnToLogin).toBeTypeOf('function');
    });

    await host.unmount();
  });

  it('keeps the auth dialog background fixed to light even with cached dark preferences', async () => {
    window.localStorage.setItem(
      'locode2_store',
      JSON.stringify({
        workspacePersistence: {
          'shenbi-locode-shell:preferences:workbench': {
            theme: 'dark',
          },
        },
      }),
    );
    mocks.auth = createUnauthenticatedAuth();

    const host = await renderHost(createContext());

    await waitForAssertion(() => {
      expect(mocks.custom).toHaveBeenCalledWith(
        expect.objectContaining({
          maskStyle: expect.objectContaining({ background: '#eaf0f8' }),
        }),
      );
    });

    await host.unmount();
  });

  it('keeps the auth dialog background fixed to light even with indexedDB dark preferences', async () => {
    mocks.indexedDBPreferences = { theme: 'dark' };
    mocks.auth = createUnauthenticatedAuth();

    const host = await renderHost(createContext());

    await waitForAssertion(() => {
      const dialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
      expect(dialogOptions.maskStyle).toEqual(expect.objectContaining({ background: '#eaf0f8' }));
    });

    await host.unmount();
  });

  it('keeps the auth dialog background fixed to light for explicit light document theme', async () => {
    document.documentElement.className = 'theme-light';
    mocks.indexedDBPreferences = { theme: 'dark' };
    mocks.auth = createUnauthenticatedAuth();

    const host = await renderHost(createContext());

    await waitForAssertion(() => {
      const dialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
      expect(dialogOptions.maskStyle).toEqual(expect.objectContaining({ background: '#eaf0f8' }));
    });

    await host.unmount();
  });

  it('keeps the auth dialog background fixed to light when the document theme class changes', async () => {
    mocks.auth = createUnauthenticatedAuth();

    const host = await renderHost(createContext());

    await waitForAssertion(() => {
      expect(mocks.custom.mock.calls.at(-1)?.[0].maskStyle).toEqual(
        expect.objectContaining({ background: '#eaf0f8' }),
      );
    });

    await act(async () => {
      document.documentElement.className = 'theme-dark';
    });

    await waitForAssertion(() => {
      const dialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
      expect(dialogOptions.maskStyle).toEqual(expect.objectContaining({ background: '#eaf0f8' }));
    });

    await host.unmount();
  });
});

describe('prioritizeTenantOptions', () => {
  it('moves the preferred tenant to the front without changing the other order', () => {
    expect(
      prioritizeTenantOptions(
        [
          { topUnit: 'tenant-1', tenantName: '租户一', raw: {} },
          { topUnit: 'tenant-2', tenantName: '租户二', raw: {} },
          { topUnit: 'tenant-3', tenantName: '租户三', raw: {} },
        ],
        'tenant-2',
      ).map((tenant) => tenant.topUnit),
    ).toEqual(['tenant-2', 'tenant-1', 'tenant-3']);
  });
});

describe('selectAvailableTopUnit', () => {
  it('keeps system as the selected tenant when it is still available', () => {
    expect(
      selectAvailableTopUnit(
        ['system'],
        [
          { topUnit: 'tenant-1', tenantName: '业务租户', raw: {} },
          { topUnit: 'system', tenantName: '乐扣平台', raw: {} },
        ],
      ),
    ).toBe('system');
  });

  it('restores system for platform admins after it was selected before', async () => {
    window.localStorage.setItem('locode.lastSelectedTopUnit:user-1', 'system');
    mocks.auth = createAuth('tenant-1', 'admin');
    mocks.getLocodePersonalAppSet.mockResolvedValue({ topUnit: 'tenant-1', raw: {} });
    mocks.listLocodeUserTenants.mockResolvedValue([
      { topUnit: 'system', tenantName: '乐扣平台', raw: {} },
      { topUnit: 'tenant-1', tenantName: '业务租户', raw: {} },
    ]);

    const host = await renderHost(createContext('tenant-1'));

    await waitForAssertion(() => {
      expect(host.result.previewShellProps.selectedTopUnit).toBe('system');
      expect(mocks.listLocodeApplications).toHaveBeenCalledWith(expect.anything(), {
        topUnit: 'system',
        involved: true,
      });
    });

    await host.unmount();
  });
});
