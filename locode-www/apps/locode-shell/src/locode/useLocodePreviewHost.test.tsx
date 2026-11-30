import { changeLanguage } from '@shenbi/i18n/core';
import { applicationImSettingsChanges } from '@shenbi/editor-plugin-app-settings';
/** @vitest-environment jsdom */
import { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocodeShellContext } from './context';
import { resolveLocodeHostTopUnit } from './context';
import { readProjectLastOpenedAt } from '../../../preview/src/recent-project-history';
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
  ensureLocodeProjectBootstrap: vi.fn(),
  getLocodePersonalAppSet: vi.fn(),
  listLocodeApplications: vi.fn(),
  listLocodeUserTenants: vi.fn(),
  notifyWarning: vi.fn(),
  request: vi.fn(),
  saveLocodePersonalAppSet: vi.fn(),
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

vi.mock('@shenbi/editor-plugin-app-settings', () => ({
  applicationImSettingsChanges: new EventTarget(),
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
      getApiScope() {
        return 'http://localhost/apis/locode';
      }
      request(...args: unknown[]) {
        return mocks.request(...args);
      }
    },
  };
});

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
        raw: {},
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

  function render(nextContext: LocodeShellContext) {
    return root.render(
      strictMode ? (
        <StrictMode>
          <HostHarness context={nextContext} />
        </StrictMode>
      ) : (
        <HostHarness context={nextContext} />
      ),
    );
  }
  await act(async () => render(context));

  return {
    get result() {
      if (!latestResult) {
        throw new Error('hook result is not ready');
      }
      return latestResult;
    },
    async setContext(next: LocodeShellContext) {
      await act(async () => render(next));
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
    window.history.replaceState(null, '', '/admin');
    vi.clearAllMocks();
    vi.stubGlobal('WebSocket', undefined);
    mocks.vfsInstances.length = 0;
    mocks.vfsOptions.length = 0;
    mocks.indexedDBPreferences = undefined;
    mocks.mcpStatusToken = undefined;
    mocks.auth = createAuth('user-unit');
    mocks.request.mockResolvedValue({});
    mocks.getLocodePersonalAppSet.mockResolvedValue({});
    mocks.listLocodeApplications.mockResolvedValue([]);
    mocks.listLocodeUserTenants.mockResolvedValue([]);
    mocks.saveLocodePersonalAppSet.mockResolvedValue(undefined);
    mocks.ensureLocodeProjectBootstrap.mockResolvedValue({
      status: 'ready',
      project: {
        id: 'app-1',
        vfsProjectId: 'app-1',
        applicationId: 'app-1',
      },
      application: {
        topUnit: 'app-owner',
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

  it('updates IM configuration after the current account saves the target application settings', async () => {
    const host = await renderHost(createContext());
    await waitForAssertion(() => {
      expect(host.result.previewShellProps.resolvedApplicationTopUnit).toBe('app-owner');
    });

    const matchingReadback = {
      applicationId: 'app-1',
      topUnit: 'app-owner',
      userCode: 'user-1',
      appSetUp: { im: { unitAsImGroup: true } },
    };
    function readback(from: Partial<typeof matchingReadback>) {
      applicationImSettingsChanges.dispatchEvent(
        new CustomEvent('saved', { detail: { ...matchingReadback, ...from } }),
      );
    }
    await act(async () => {
      readback({ topUnit: 'login-tenant' });
      readback({ applicationId: 'another-app' });
      readback({ userCode: 'another-account' });
    });
    expect(host.result.previewShellProps.applicationSetup).toBeUndefined();

    await act(async () => readback({}));
    expect(host.result.previewShellProps.applicationSetup).toEqual(matchingReadback.appSetUp);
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
      '/app/module/tableDesign/business-module',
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
      production: false,
      pathname: '/ide?id=app-1',
      agentPrefix: '',
      healthPath: '/api/agent/health',
      websocketPath: '/api/agent/mcp/status/ws',
    },
    {
      name: 'the default production deployment',
      production: true,
      pathname: '/ide?id=app-1',
      agentPrefix: '',
      healthPath: '/locode2/agents/health',
      websocketPath: '/locode2/agents/mcp/status/ws',
    },
    {
      name: 'the Cloud deployment',
      production: true,
      pathname: '/locode/shenbi/ide?id=app-1',
      agentPrefix: '/locode/shenbi/api/agent',
      healthPath: '/locode/shenbi/api/agent/health',
      websocketPath: '/locode/shenbi/api/agent/mcp/status/ws',
    },
  ])(
    'resolves MCP health and realtime endpoints for $name',
    async ({ pathname, agentPrefix, healthPath, websocketPath, production }) => {
      vi.stubEnv('PROD', production);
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
    vi.stubEnv('PROD', true);
    window.history.replaceState(null, '', '/ide?id=app-1');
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
    vi.stubEnv('PROD', true);
    window.history.replaceState(null, '', '/ide?id=app-1');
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

    mocks.auth = createAuth('system');
    const host = await renderHost(createContext('url-unit'));

    await waitForAssertion(() => {
      expect(host.result.previewShellProps.resolvedTopUnit).toBe('Tudaelci');
      expect(host.result.previewShellProps.resolvedApplicationTopUnit).toBe('Tudaelci');
    });
    expect(host.result.previewShellProps.selectedTopUnit).toBe('Tudaelci');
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
        topUnit: 'other-selected-tenant',
        involved: true,
      });
    });

    await host.unmount();
  });

  it('keeps each workspace adapter bound to its application owner across project switches', async () => {
    mocks.auth = createAuth('system');
    mocks.ensureLocodeProjectBootstrap.mockImplementation(async (_client, { applicationId }) => ({
      status: 'ready',
      project: { id: applicationId },
      application: { applicationId, topUnit: `owner-${applicationId}` },
    }));
    const host = await renderHost(createContext());
    const first = (host.result.previewShellProps.vfsAdapter as any).options;
    await host.setContext({ source: 'locode', projectId: 'app-2', applicationId: 'app-2' });
    const second = (host.result.previewShellProps.vfsAdapter as any).options;
    expect([first.getTopUnit(), second.getTopUnit()]).toEqual(['owner-app-1', 'owner-app-2']);
    expect(mocks.request).toHaveBeenCalledWith('/sys/auth/userPower/owner-app-2');
    expect(mocks.request).not.toHaveBeenCalledWith('/sys/auth/userPower/system');
    await host.unmount();
  });

  it('records an explicit route visit once, without counting another account revalidating the tab', async () => {
    const context = createContext();
    const setUser = (code: string) => {
      mocks.auth = createAuth('app-owner', code);
      mocks.auth.state.user.userCode = code;
      localStorage.setItem('locode2_store', JSON.stringify({ user: { userCode: code } }));
    };
    const lastOpened = (host: Awaited<ReturnType<typeof renderHost>>) =>
      readProjectLastOpenedAt(host.result.previewShellProps.ideHistoryOwner, 'app-owner', 'app-1');
    setUser('U');
    mocks.ensureLocodeProjectBootstrap.mockRejectedValueOnce(new Error('temporary failure'));
    const host = await renderHost(context, true);
    expect(lastOpened(host)).toBe(0);
    mocks.auth = createUnauthenticatedAuth();
    await host.setContext(context);
    setUser('U');
    await host.setContext(context);
    const openedAt = lastOpened(host);
    expect(openedAt).toBeGreaterThan(0);

    setUser('V');
    await host.setContext(context);
    expect(host.result.previewShellProps.resolvedApplicationTopUnit).toBe('app-owner');
    expect(lastOpened(host)).toBe(0);
    setUser('U');
    await host.setContext(context);
    expect(lastOpened(host)).toBe(openedAt);
    await host.unmount();

    setUser('V');
    const newTab = await renderHost(context, true);
    expect(lastOpened(newTab)).toBeGreaterThan(0);
    await newTab.unmount();
  });

  it('keeps the picker on the selected tenant when an earlier list request finishes late', async () => {
    mocks.listLocodeUserTenants.mockResolvedValue([
      { topUnit: 'tenant-a', tenantName: 'A' },
      { topUnit: 'tenant-b', tenantName: 'B' },
    ]);
    let resolveFirst!: (applications: { applicationId: string }[]) => void;
    mocks.listLocodeApplications
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValueOnce([{ applicationId: 'app-b' }])
      .mockResolvedValueOnce([{ applicationId: 'app-a' }]);
    mocks.ensureLocodeProjectBootstrap.mockResolvedValue({
      status: 'ready',
      project: { id: 'app-1' },
      application: { applicationId: 'app-1', topUnit: 'tenant-a' },
    });
    const host = await renderHost(createContext());
    await waitForAssertion(() =>
      expect(mocks.listLocodeApplications).toHaveBeenCalledWith(expect.anything(), {
        topUnit: 'tenant-a',
        involved: true,
      }),
    );

    await act(async () => host.result.previewShellProps.onSelectTenant('tenant-b'));
    await act(async () => resolveFirst([{ applicationId: 'outdated-a' }]));
    expect(host.result.previewShellProps.backendApplications).toEqual([
      { applicationId: 'app-b', topUnit: 'tenant-b', tenantName: 'B' },
    ]);
    expect(host.result.previewShellProps.resolvedApplicationTopUnit).toBe('tenant-a');
    await act(async () => host.result.previewShellProps.onSelectTenant('tenant-a'));
    expect(host.result.previewShellProps.backendApplications).toEqual([
      { applicationId: 'app-a', topUnit: 'tenant-a', tenantName: 'A' },
    ]);
    await act(async () => host.result.previewShellProps.onSelectTenant('tenant-b'));
    expect(host.result.previewShellProps.backendApplications).toEqual([]);
    expect(mocks.listLocodeApplications).toHaveBeenCalledTimes(4);
    await host.unmount();
  });

  it('hides revoked projects while refreshing and after a failed directory request', async () => {
    mocks.listLocodeApplications.mockResolvedValueOnce([
      { applicationId: 'authorized', topUnit: 'app-owner', raw: {} },
    ]);
    const host = await renderHost(createContext());
    expect(host.result.previewShellProps.backendApplications.map((app) => app.applicationId)).toEqual([
      'authorized',
    ]);
    let rejectDirectory!: (error: Error) => void;
    mocks.listLocodeApplications.mockReturnValueOnce(
      new Promise((_, reject) => {
        rejectDirectory = reject;
      }),
    );
    await act(async () => host.result.previewShellProps.refreshApplicationDirectory());
    expect(host.result.previewShellProps.tenantApplicationsLoading).toBe(true);
    expect(host.result.previewShellProps.backendApplications).toEqual([]);
    await act(async () => rejectDirectory(new Error('access revoked')));
    expect(host.result.previewShellProps.tenantApplicationsLoading).toBe(false);
    expect(host.result.previewShellProps.backendApplications).toEqual([]);
    await host.unmount();
  });

  it('resolves tenant role from userPower and exposes it to preview shell props', async () => {
    mocks.listLocodeUserTenants.mockResolvedValue([{ topUnit: 'user-unit', raw: {} }]);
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

    const host = await renderHost({ source: 'locode' });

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

    const hostAgain = await renderHost({ source: 'locode' });
    await waitForAssertion(() => {
      expect(hostAgain.result.previewShellProps.resolvedTenantRole).toBe('tenantOwner');
      expect(mocks.request).toHaveBeenCalledTimes(3);
    });

    await hostAgain.unmount();
  });

  it('uses the available admin tenant when the login audit names another available tenant', async () => {
    mocks.auth = createAuth('login-tenant');
    mocks.listLocodeUserTenants.mockResolvedValue([
      { topUnit: 'first-tenant', raw: {} },
      { topUnit: 'login-tenant', raw: {} },
    ]);
    const host = await renderHost({ source: 'locode' });
    await waitForAssertion(() =>
      expect(host.result.previewShellProps.selectedTopUnit).toBe('first-tenant'),
    );
    expect(mocks.listLocodeApplications).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ topUnit: 'login-tenant' }),
    );
    await host.unmount();
  });

  it('uses locode appSet as the default tenant for lazy application loading', async () => {
    window.localStorage.setItem('locode.lastSelectedTopUnit', 'tenant-2');
    window.localStorage.setItem('locode.lastSelectedTopUnit:other-user', 'tenant-2');
    mocks.getLocodePersonalAppSet.mockResolvedValue({ topUnit: 'appset-unit', raw: {} });
    mocks.listLocodeUserTenants.mockResolvedValue([
      { topUnit: 'appset-unit', tenantName: '偏好租户', raw: {} },
      { topUnit: 'tenant-2', tenantName: '测试租户', raw: {} },
    ]);

    const host = await renderHost({ source: 'locode' });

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

  it.each([
    [
      '/',
      '',
      '/ide?id=app-1&fileId=doc-1&token=secret#editor',
      '/ide?id=app-1&fileId=doc-1#editor',
    ],
    ['/', '', '/ide', '/ide'],
    ['/', '', '/admin?topUnit=tenant-2', '/admin?topUnit=tenant-2'],
    ['https://assets.example/locode2/', '/locode2', '/ide?id=project', '/ide?id=project'],
  ])(
    'keeps the requested workbench through login, registration and reload (%s · %s%s)',
    async (publicBase, prefix, url, target) => {
      vi.stubEnv('BASE_URL', publicBase);
      const origin = window.location.origin;
      window.history.replaceState(null, '', prefix + url);
      mocks.auth = createUnauthenticatedAuth();
      const host = await renderHost({ source: 'locode' });
      expect(window.location.origin).toBe(origin);
      expect(window.location.pathname).toBe(prefix + '/admin');
      expect(window.location.hash).toBe('#login');
      expect(new URLSearchParams(window.location.search).get('redirect')).toBe(prefix + target);
      const login = mocks.custom.mock.calls.at(-1)?.[0].content.props;
      await act(async () => login.onOpenRegister());
      expect(window.location.hash).toBe('#register');
      await host.unmount();

      const reloaded = await renderHost({ source: 'locode' });
      const registration = mocks.custom.mock.calls.at(-1)?.[0].content.props;
      expect(registration.onSubmit).toBe(mocks.auth.register);
      await act(async () => registration.onReturnToLogin());
      expect(new URLSearchParams(window.location.search).get('redirect')).toBe(prefix + target);
      expect(window.location.hash).toBe('#login');
      await reloaded.unmount();
    },
  );

  it('shows the selected tenant first for platform admins', async () => {
    mocks.auth = createAuth('tenant-1', 'admin');
    mocks.getLocodePersonalAppSet.mockResolvedValue({ topUnit: 'system', raw: {} });
    mocks.listLocodeUserTenants.mockResolvedValue([
      { topUnit: 'system', tenantName: '乐扣平台', raw: {} },
      { topUnit: 'tenant-1', tenantName: '业务租户', raw: {} },
    ]);

    const host = await renderHost({ source: 'locode', bootstrapTopUnit: 'tenant-1' });

    await waitForAssertion(() => {
      expect(host.result.previewShellProps.selectedTopUnit).toBe('tenant-1');
      expect(host.result.previewShellProps.tenantOptions).toEqual([
        expect.objectContaining({ topUnit: 'tenant-1', tenantName: '业务租户' }),
        expect.objectContaining({ topUnit: 'system', tenantName: '乐扣平台' }),
      ]);
      expect(mocks.listLocodeApplications).toHaveBeenCalledWith(expect.anything(), {
        topUnit: 'tenant-1',
        involved: true,
      });
    });

    await host.unmount();
  });

  it('allows members to select the system tenant and retains it when the list refreshes', async () => {
    mocks.auth = createAuth('tenant-1', '陶荣');
    mocks.getLocodePersonalAppSet.mockResolvedValue({ topUnit: 'tenant-1', raw: {} });
    mocks.listLocodeUserTenants.mockResolvedValue([
      { topUnit: 'system', tenantName: '乐扣平台', raw: {} },
      { topUnit: 'tenant-1', tenantName: '业务租户', raw: {} },
    ]);

    const host = await renderHost({ source: 'locode', bootstrapTopUnit: 'tenant-1' });

    await waitForAssertion(() => {
      expect(host.result.previewShellProps.tenantOptions).toEqual([
        expect.objectContaining({ topUnit: 'tenant-1', tenantName: '业务租户' }),
        expect.objectContaining({ topUnit: 'system', tenantName: '乐扣平台' }),
      ]);
    });

    await act(async () => host.result.previewShellProps.onSelectTenant('system'));
    expect(mocks.listLocodeApplications).toHaveBeenCalledWith(expect.anything(), {
      topUnit: 'system',
      involved: true,
    });

    await act(async () => {
      window.dispatchEvent(new Event('locode:tenant-list-changed'));
    });
    expect(mocks.listLocodeUserTenants).toHaveBeenCalledTimes(2);
    expect(host.result.previewShellProps.selectedTopUnit).toBe('system');
    expect(host.result.previewShellProps.tenantOptions).toEqual([
      expect.objectContaining({ topUnit: 'system', tenantName: '乐扣平台' }),
      expect.objectContaining({ topUnit: 'tenant-1', tenantName: '业务租户' }),
    ]);

    await host.unmount();
  });

  it('restores system after a member follows a link to a different tenant', async () => {
    const preferenceKey = 'locode.lastSelectedTopUnit:user-1';
    mocks.auth = createAuth('tenant-1');
    mocks.getLocodePersonalAppSet.mockResolvedValue({ topUnit: 'tenant-1', raw: {} });
    mocks.listLocodeUserTenants.mockResolvedValue([
      { topUnit: 'tenant-1', tenantName: '业务租户', raw: {} },
      { topUnit: 'system', tenantName: '乐扣平台', raw: {} },
    ]);

    const firstSession = await renderHost({ source: 'locode' });
    expect(firstSession.result.previewShellProps.selectedTopUnit).toBe('tenant-1');
    await act(async () => firstSession.result.previewShellProps.onSelectTenant('system'));
    expect(window.localStorage.getItem(preferenceKey)).toBe('system');
    expect(mocks.saveLocodePersonalAppSet).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      topUnit: 'system',
    });
    await firstSession.unmount();

    mocks.getLocodePersonalAppSet.mockResolvedValue({ topUnit: 'system', raw: {} });
    const tenantLink = await renderHost({ source: 'locode', bootstrapTopUnit: 'tenant-1' });
    expect(tenantLink.result.previewShellProps.selectedTopUnit).toBe('tenant-1');
    await tenantLink.unmount();

    const nextSession = await renderHost({ source: 'locode' });
    expect(nextSession.result.previewShellProps.selectedTopUnit).toBe('system');
    await nextSession.unmount();

    window.localStorage.removeItem(preferenceKey);
    const newBrowser = await renderHost({ source: 'locode' });
    expect(newBrowser.result.previewShellProps.selectedTopUnit).toBe('system');
    await newBrowser.unmount();
    expect(mocks.saveLocodePersonalAppSet).toHaveBeenCalledTimes(1);
  });

  it('falls back to the first available tenant when saved defaults are not selectable', async () => {
    mocks.auth = createAuth('missing-login-unit');
    mocks.getLocodePersonalAppSet.mockResolvedValue({ topUnit: 'missing-appset-unit', raw: {} });
    mocks.listLocodeUserTenants.mockResolvedValue([
      { topUnit: 'tenant-1', tenantName: '业务租户一', raw: {} },
      { topUnit: 'tenant-2', tenantName: '业务租户二', raw: {} },
    ]);

    const host = await renderHost({ source: 'locode', bootstrapTopUnit: 'missing-url-unit' });

    await waitForAssertion(() => {
      expect(host.result.previewShellProps.selectedTopUnit).toBe('tenant-1');
      expect(host.result.previewShellProps.resolvedTopUnit).toBe('tenant-1');
      expect(mocks.listLocodeApplications).toHaveBeenCalledWith(expect.anything(), {
        topUnit: 'tenant-1',
        involved: true,
      });
    });
    expect(window.localStorage.getItem('locode.lastSelectedTopUnit:user-1')).toBeNull();

    await host.unmount();
  });

  it('restores the last selected tenant when it is still available', async () => {
    window.localStorage.setItem('locode.lastSelectedTopUnit:user-1', 'tenant-2');
    mocks.getLocodePersonalAppSet.mockResolvedValue({ topUnit: 'tenant-1', raw: {} });
    mocks.listLocodeUserTenants.mockResolvedValue([
      { topUnit: 'tenant-1', tenantName: '业务租户一', raw: {} },
      { topUnit: 'tenant-2', tenantName: '业务租户二', raw: {} },
    ]);

    const host = await renderHost({ source: 'locode' });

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
      name: 'uses the verified application tenant for an IDE entry with an application ID',
      context: { source: 'locode', applicationId: 'app-1', bootstrapTopUnit: 'tenant-2' },
      expectedTopUnit: 'app-owner',
    },
    {
      name: 'uses the verified application tenant for an IDE entry with a project ID',
      context: { source: 'locode', projectId: 'app-1', bootstrapTopUnit: 'tenant-2' },
      expectedTopUnit: 'app-owner',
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

    if (context.applicationId || context.projectId) {
      expect(window.localStorage.getItem('locode.lastSelectedTopUnit:user-1')).toBe('tenant-1');
      expect(mocks.saveLocodePersonalAppSet).not.toHaveBeenCalled();
    } else {
      expect(
        mocks.listLocodeApplications.mock.calls.every(
          ([, options]) => options.topUnit === expectedTopUnit,
        ),
      ).toBe(true);
    }

    await host.unmount();
  });

  it('saves selected tenant and lazily loads that tenant application list', async () => {
    mocks.getLocodePersonalAppSet.mockResolvedValue({ topUnit: 'appset-unit', raw: {} });
    mocks.listLocodeUserTenants.mockResolvedValue([
      { topUnit: 'appset-unit', tenantName: '偏好租户', raw: {} },
      { topUnit: 'tenant-2', tenantName: '测试租户', raw: {} },
    ]);

    const host = await renderHost({ source: 'locode', bootstrapTopUnit: 'url-unit' });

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

    const host = await renderHost({ source: 'locode' });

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

  it('opens registration directly and keeps the documentation return address when switching to login', async () => {
    const article = '/documents/guide/ide-overview#toolbar';
    const params = new URLSearchParams({ redirect: article, topUnit: 'tenant-1' });
    window.history.replaceState(null, '', `/admin?${params}#register`);
    mocks.auth = createUnauthenticatedAuth();
    const host = await renderHost({ source: 'locode' });

    const registration = mocks.custom.mock.calls.at(-1)?.[0].content.props;
    expect(registration.onSubmit).toBe(mocks.auth.register);
    expect(new URLSearchParams(window.location.search).get('redirect')).toBe(article);
    expect(new URLSearchParams(window.location.search).has('topUnit')).toBe(false);
    await act(async () => registration.onReturnToLogin({ loginName: 'new-user' }));
    expect(window.location.hash).toBe('#login');
    expect(mocks.custom.mock.calls.at(-1)?.[0].content.props.initialUsername).toBe('new-user');
    await host.unmount();
    window.history.replaceState(null, '', '/');
  });

  it('switches to the set-password dialog when login reports an expired password', async () => {
    mocks.auth = createUnauthenticatedAuth();
    mocks.auth.login.mockRejectedValue(new Error('密码已过期，请重新设置密码！'));

    const host = await renderHost({ source: 'locode' });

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
    window.history.replaceState(null, '', '/admin?token=secret#login');
    mocks.auth = createUnauthenticatedAuth();

    const host = await renderHost({ source: 'locode', bootstrapTopUnit: 'tenant-1' });

    await waitForAssertion(() => {
      expect(window.location.pathname).toBe('/admin');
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

    const host = await renderHost({ source: 'locode' });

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

    const host = await renderHost({ source: 'locode' });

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

    const host = await renderHost({ source: 'locode' });

    await waitForAssertion(() => {
      const dialogOptions = mocks.custom.mock.calls.at(-1)?.[0];
      expect(dialogOptions.maskStyle).toEqual(expect.objectContaining({ background: '#eaf0f8' }));
    });

    await host.unmount();
  });

  it('keeps the auth dialog background fixed to light when the document theme class changes', async () => {
    mocks.auth = createUnauthenticatedAuth();

    const host = await renderHost({ source: 'locode' });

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

    const host = await renderHost({ source: 'locode' });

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
