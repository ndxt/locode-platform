/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocodeShellContext } from './context';
import { useLocodePreviewHost, type LocodePreviewHostBindings } from './useLocodePreviewHost';

const mocks = vi.hoisted(() => ({
  auth: undefined as any,
  closeCustom: vi.fn(),
  createAndHydrateLocodeApplication: vi.fn(),
  custom: vi.fn(),
  ensureLocodeFileModule: vi.fn(),
  ensureLocodeFlowModule: vi.fn(),
  ensureLocodeProjectBootstrap: vi.fn(),
  getLocodeApplicationDetail: vi.fn(),
  listLocodeApplications: vi.fn(),
  loadProjectList: vi.fn(),
  notifyWarning: vi.fn(),
  upsertProjectInList: vi.fn(),
  vfsOptions: [] as any[],
}));

vi.mock('@shenbi/editor-core', () => ({
  IndexedDBFileSystemAdapter: class IndexedDBFileSystemAdapter {},
}));

vi.mock('../../../preview/src/locode/LocodeLoginDialog', () => ({
  LocodeLoginDialog: () => null,
}));

vi.mock('./auth', () => ({
  useLocodeAuth: () => mocks.auth,
}));

vi.mock('./application', () => ({
  createAndHydrateLocodeApplication: (...args: unknown[]) =>
    mocks.createAndHydrateLocodeApplication(...args),
  ensureLocodeFileModule: (...args: unknown[]) => mocks.ensureLocodeFileModule(...args),
  ensureLocodeFlowModule: (...args: unknown[]) => mocks.ensureLocodeFlowModule(...args),
  getLocodeApplicationDetail: (...args: unknown[]) => mocks.getLocodeApplicationDetail(...args),
  listLocodeApplications: (...args: unknown[]) => mocks.listLocodeApplications(...args),
}));

vi.mock('./client', () => ({
  LocodeApiClient: class LocodeApiClient {},
}));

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

    constructor(options: any) {
      this.options = options;
      mocks.vfsOptions.push(options);
    }
  },
}));

function createAuth(topUnit?: string) {
  return {
    state: {
      status: 'authenticated',
      ...(topUnit ? { loginInfo: { topUnit } } : { loginInfo: {} }),
      user: {
        userCode: 'user-1',
        displayName: '用户一',
      },
    },
    ldapDirectories: [],
    ldapDirectoriesLoading: false,
    loadCaptcha: vi.fn(),
    login: vi.fn(),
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
  });
  return null;
}

async function renderHost(context: LocodeShellContext) {
  latestResult = undefined;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);

  await act(async () => {
    root.render(<HostHarness context={context} />);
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
    mocks.vfsOptions.length = 0;
    mocks.auth = createAuth('user-unit');
    mocks.ensureLocodeFileModule.mockResolvedValue(undefined);
    mocks.ensureLocodeFlowModule.mockResolvedValue(undefined);
    mocks.getLocodeApplicationDetail.mockResolvedValue({ raw: {} });
    mocks.listLocodeApplications.mockResolvedValue([]);
    mocks.loadProjectList.mockResolvedValue([]);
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
    document.body.innerHTML = '';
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

    const host = await renderHost(createContext('url-unit'));

    await waitForAssertion(() => {
      expect(mocks.ensureLocodeFileModule).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ topUnit: 'Tudaelci' }),
      );
    });
    expect(host.result.previewShellProps.resolvedTopUnit).toBe('Tudaelci');
    expect((host.result.previewShellProps.vfsAdapter as any).options.getTopUnit()).toBe('Tudaelci');
    await waitForAssertion(() => {
      expect(mocks.listLocodeApplications).toHaveBeenCalledWith(expect.anything(), {
        topUnit: 'Tudaelci',
      });
    });
    expect(mocks.listLocodeApplications).not.toHaveBeenCalledWith(expect.anything(), {
      topUnit: 'user-unit',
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
      expect(mocks.ensureLocodeFileModule).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ topUnit: 'user-unit' }),
      );
    });
    expect(host.result.previewShellProps.resolvedTopUnit).toBe('user-unit');
    expect((host.result.previewShellProps.vfsAdapter as any).options.getTopUnit()).toBe(
      'user-unit',
    );

    await host.unmount();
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
      const calls = mocks.ensureLocodeFileModule.mock.calls;
      expect(calls.length).toBeGreaterThan(0);
      const lastCall = calls[calls.length - 1];
      expect(lastCall?.[1]).toMatchObject({ topUnit: 'list-unit' });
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
      expect(mocks.ensureLocodeFileModule).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ topUnit: 'url-unit' }),
      );
    });
    expect(host.result.previewShellProps.resolvedTopUnit).toBe('url-unit');
    expect((host.result.previewShellProps.vfsAdapter as any).options.getTopUnit()).toBe('url-unit');

    await host.unmount();
  });
});
