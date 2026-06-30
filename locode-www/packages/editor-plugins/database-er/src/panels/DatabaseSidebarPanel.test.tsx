import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyDatabaseDocument } from '../document';
import { useDatabaseErStore } from '../store';
import type { DatabaseResourceDraftOpenResult, DatabaseResourceListResult } from '../types';
import { DatabaseSidebarPanel } from './DatabaseSidebarPanel';

vi.setConfig({ testTimeout: 15_000 });

const {
  executeMock,
  queryFileOptionsMock,
  readFileMock,
  getPluginCommandAccessMock,
  feedbackAccess,
  getPluginFeedbackAccessMock,
  getPluginStorageAccessMock,
} = vi.hoisted(() => {
  const executeMock = vi.fn();
  const queryFileOptionsMock = vi.fn(() => []);
  const readFileMock = vi.fn();
  const feedbackAccess = {
    notifications: {
      warning: vi.fn(),
      error: vi.fn(),
      success: vi.fn(),
    },
    dialogs: {
      confirm: vi.fn(),
    },
  };

  return {
    executeMock,
    queryFileOptionsMock,
    readFileMock,
    getPluginCommandAccessMock: vi.fn(() => ({ execute: executeMock })),
    feedbackAccess,
    getPluginFeedbackAccessMock: vi.fn(() => feedbackAccess),
    getPluginStorageAccessMock: vi.fn(() => ({
      filesystem: {
        queryFileOptions: queryFileOptionsMock,
        readFile: readFileMock,
        writeFile: vi.fn(),
      },
    })),
  };
});

vi.mock('@shenbi/editor-plugin-api', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('@shenbi/editor-plugin-api');
  return {
    ...actual,
    getPluginCommandAccess: getPluginCommandAccessMock,
    getPluginFeedbackAccess: getPluginFeedbackAccessMock,
    getPluginStorageAccess: getPluginStorageAccessMock,
  };
});

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

function resetStore() {
  useDatabaseErStore.setState({
    activeDatabaseId: undefined,
    documentsByFileId: {},
    selectedGroupByFileId: {},
    compareResultsByFileId: {},
    comparePanelOpenByFileId: {},
    compareFiltersByFileId: {},
    focusedCompareTableByFileId: {},
  });
}

function createContext(file?: { id: string; name: string; type: string }) {
  return {
    environment: {
      pluginContext: {
        workspace: {
          getWorkspaceId: () => 'workspace-1',
        },
      },
    },
    ...(file ? { file } : {}),
  } as any;
}

function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((innerResolve, innerReject) => {
    resolve = innerResolve;
    reject = innerReject;
  });
  return { promise, resolve, reject };
}

describe('DatabaseSidebarPanel', () => {
  beforeEach(() => {
    resetStore();
    executeMock.mockReset();
    queryFileOptionsMock.mockClear();
    readFileMock.mockReset();
    feedbackAccess.notifications.warning.mockReset();
    feedbackAccess.notifications.error.mockReset();
    feedbackAccess.notifications.success.mockReset();
    feedbackAccess.dialogs.confirm.mockReset();
    feedbackAccess.dialogs.confirm.mockResolvedValue(true);
  });

  it('shows only the reference entry in locode mode and keeps row actions', async () => {
    executeMock.mockImplementation(async (command: string) => {
      if (command === 'locode.database.listResources') {
        return {
          resources: [
            {
              serviceId: 'svc-1',
              serviceName: '测试数据库',
              dbtype: 'postgresql',
              serviceUrl: 'jdbc:mysql://db.local:3306/demo?useSSL=false',
              draftFileId: 'file-1',
            },
          ],
          canCreate: true,
        };
      }
      return undefined;
    });

    render(<DatabaseSidebarPanel context={createContext()} />);

    expect(await screen.findByRole('button', { name: '引用资源' })).toBeInTheDocument();
    expect(screen.queryByTitle('新建数据库连接')).not.toBeInTheDocument();
    expect(screen.getByText('测试数据库')).toBeInTheDocument();
    expect(screen.getByLabelText('MySQL')).toHaveStyle({
      color: 'rgb(0, 117, 143)',
      backgroundColor: 'rgb(231, 243, 247)',
    });
    expect(screen.getByTitle('编辑连接')).toBeInTheDocument();
    expect(screen.getByTitle('解除绑定')).toBeInTheDocument();
  });

  it('shows row loading and deduplicates repeated clicks while opening a resource', async () => {
    const openDeferred = createDeferred<DatabaseResourceDraftOpenResult | undefined>();
    executeMock.mockImplementation(async (command: string) => {
      if (command === 'locode.database.listResources') {
        return {
          resources: [
            {
              serviceId: 'svc-1',
              serviceName: '测试数据库',
              dbtype: 'mysql',
              draftFileId: 'file-1',
            },
          ],
          canCreate: true,
        };
      }
      if (command === 'locode.database.openResourceDraft') {
        return await openDeferred.promise;
      }
      return undefined;
    });

    render(<DatabaseSidebarPanel context={createContext()} />);

    const resourceButton = (await screen.findByText('测试数据库')).closest('button');
    expect(resourceButton).toBeTruthy();

    fireEvent.click(resourceButton!);
    fireEvent.click(resourceButton!);

    expect(await screen.findByText('打开中...')).toBeInTheDocument();
    expect(resourceButton).toBeDisabled();
    expect(screen.getByTitle('编辑连接')).toBeDisabled();
    expect(screen.getByTitle('解除绑定')).toBeDisabled();
    expect(
      executeMock.mock.calls.filter(([command]) => command === 'locode.database.openResourceDraft'),
    ).toHaveLength(1);

    openDeferred.resolve({
      resource: {
        serviceId: 'svc-1',
        serviceName: '测试数据库',
        dbtype: 'mysql',
      },
      fileId: 'file-1',
      document: createEmptyDatabaseDocument('测试数据库', 'mysql'),
    });

    await waitFor(() => {
      expect(screen.queryByText('打开中...')).not.toBeInTheDocument();
    });
    expect(useDatabaseErStore.getState().activeDatabaseId).toBe('file-1');
  });

  it('restores row loading state when resource opening fails', async () => {
    const openDeferred = createDeferred<DatabaseResourceDraftOpenResult | undefined>();
    executeMock.mockImplementation(async (command: string) => {
      if (command === 'locode.database.listResources') {
        return {
          resources: [
            {
              serviceId: 'svc-1',
              serviceName: '测试数据库',
              dbtype: 'mysql',
            },
          ],
          canCreate: true,
        };
      }
      if (command === 'locode.database.openResourceDraft') {
        return await openDeferred.promise;
      }
      return undefined;
    });

    render(<DatabaseSidebarPanel context={createContext()} />);

    const resourceButton = (await screen.findByText('测试数据库')).closest('button');
    fireEvent.click(resourceButton!);

    expect(await screen.findByText('打开中...')).toBeInTheDocument();

    openDeferred.reject(new Error('打开失败'));

    await waitFor(() => {
      expect(feedbackAccess.notifications.error).toHaveBeenCalledWith('打开失败');
    });
    expect(screen.queryByText('打开中...')).not.toBeInTheDocument();
    expect(resourceButton).not.toBeDisabled();
  });

  it('dedupes the initial locode resource request under StrictMode remounts', async () => {
    let resolveListResources: ((value: DatabaseResourceListResult) => void) | undefined;
    const listResourcesPromise = new Promise<DatabaseResourceListResult>((resolve) => {
      resolveListResources = resolve;
    });

    executeMock.mockImplementation(async (command: string) => {
      if (command === 'locode.database.listResources') {
        return await listResourcesPromise;
      }
      return undefined;
    });

    render(
      <React.StrictMode>
        <DatabaseSidebarPanel context={createContext()} />
      </React.StrictMode>,
    );

    await waitFor(() => {
      expect(executeMock).toHaveBeenCalledTimes(1);
    });

    resolveListResources?.({
      resources: [
        {
          serviceId: 'svc-1',
          serviceName: '测试数据库',
          dbtype: 'mysql',
          draftFileId: 'file-1',
        },
      ],
      canCreate: true,
    });

    expect(await screen.findByText('测试数据库')).toBeInTheDocument();
  });

  it('marks the active locode resource by module file id before draft binding is hydrated', async () => {
    executeMock.mockImplementation(async (command: string) => {
      if (command === 'locode.database.listResources') {
        return {
          resources: [
            {
              serviceId: 'svc-1',
              serviceName: 'AI测试库',
              dbtype: 'mysql',
            },
          ],
          canCreate: true,
        };
      }
      return undefined;
    });

    render(
      <DatabaseSidebarPanel
        context={createContext({
          id: 'app-1_svc-1',
          name: 'AI测试库',
          type: 'db',
        })}
      />,
    );

    const resourceTitle = await screen.findByText('AI测试库');
    expect(resourceTitle.closest('.database-sidebar__resource-item')).toHaveClass(
      'database-sidebar__resource-item--active',
    );
  });

  it('marks the active locode resource by the current db document identity', async () => {
    readFileMock.mockResolvedValue({
      id: 'db-1',
      name: 'AI测试库',
      databaseType: 'mysql',
      locodeResource: {
        applicationId: 'app-1',
        serviceId: 'svc-1',
        moduleId: 'app-1_svc-1',
        serviceName: 'AI测试库',
      },
      nodes: [],
      edges: [],
      groups: [],
    });
    executeMock.mockImplementation(async (command: string) => {
      if (command === 'locode.database.listResources') {
        return {
          resources: [
            {
              serviceId: 'svc-1',
              serviceName: 'AI测试库',
              dbtype: 'mysql',
            },
          ],
          canCreate: true,
        };
      }
      return undefined;
    });

    render(
      <DatabaseSidebarPanel
        context={createContext({
          id: 'random-local-db-file',
          name: 'AI测试库',
          type: 'db',
        })}
      />,
    );

    const resourceTitle = await screen.findByText('AI测试库');
    await waitFor(() => {
      expect(resourceTitle.closest('.database-sidebar__resource-item')).toHaveClass(
        'database-sidebar__resource-item--active',
      );
    });
  });

  it('uses the shared confirm dialog before unbinding a resource', async () => {
    executeMock.mockImplementation(async (command: string) => {
      if (command === 'locode.database.listResources') {
        return {
          resources: [
            {
              serviceId: 'svc-1',
              serviceName: '测试数据库',
              dbtype: 'mysql',
              draftFileId: 'file-1',
            },
          ],
          canCreate: true,
        };
      }
      if (command === 'locode.database.unbindResource') {
        return undefined;
      }
      if (command === 'locode.database.listReferenceableResources') {
        return {
          resources: [],
          canBind: true,
        };
      }
      return undefined;
    });

    const locodeResource = {
      applicationId: 'app-1',
      serviceId: 'svc-1',
      moduleId: 'app-1_svc-1',
      serviceName: '测试数据库',
    };
    useDatabaseErStore.getState().setDocument('file-1', {
      ...createEmptyDatabaseDocument('测试数据库', 'mysql'),
      locodeResource,
    });
    useDatabaseErStore.getState().setDocument('context-file-1', {
      ...createEmptyDatabaseDocument('测试数据库上下文', 'mysql'),
      locodeResource,
    });
    useDatabaseErStore.getState().setActiveDatabaseId('file-1');

    render(<DatabaseSidebarPanel context={createContext()} />);

    fireEvent.click(await screen.findByTitle('解除绑定'));

    await waitFor(() => {
      expect(feedbackAccess.dialogs.confirm).toHaveBeenCalledWith(
        '确认解除应用与资源「测试数据库」的绑定吗？资源本身不会被删除。',
      );
    });

    await waitFor(() => {
      expect(executeMock).toHaveBeenCalledWith('locode.database.unbindResource', {
        resourceId: 'svc-1',
      });
    });

    await waitFor(() => {
      const state = useDatabaseErStore.getState();
      expect(state.activeDatabaseId).toBeUndefined();
      expect(state.documentsByFileId['file-1']).toBeUndefined();
      expect(state.documentsByFileId['context-file-1']).toBeUndefined();
    });
  });

  it('shows only unbound resources in the reference modal and binds selected cards without auto-open', async () => {
    let boundResources = [
      {
        serviceId: 'svc-1',
        serviceName: '已绑定 PostgreSQL',
        dbtype: 'postgresql' as const,
        draftFileId: 'file-1',
      },
    ];
    const allResources = [
      ...boundResources,
      {
        serviceId: 'svc-2',
        serviceName: '共享 MySQL',
        dbtype: 'mysql' as const,
      },
    ];
    const callOrder: string[] = [];

    executeMock.mockImplementation(async (command: string, payload?: any) => {
      switch (command) {
        case 'locode.database.listResources':
          return {
            resources: boundResources,
            canCreate: true,
          };
        case 'locode.database.listReferenceableResources':
          return {
            resources: allResources,
            canBind: true,
          };
        case 'locode.database.unbindResource':
          callOrder.push(`unbind:${payload.resourceId}`);
          boundResources = boundResources.filter(
            (resource) => resource.serviceId !== payload.resourceId,
          );
          return undefined;
        case 'locode.database.bindResource':
          callOrder.push(`bind:${payload.resource.serviceId}`);
          boundResources = [
            ...boundResources,
            {
              ...payload.resource,
              draftFileId: `file-${payload.resource.serviceId}`,
            },
          ];
          return {
            resource: payload.resource,
            fileId: `file-${payload.resource.serviceId}`,
            document: createEmptyDatabaseDocument(payload.resource.serviceName, 'mysql'),
          };
        default:
          return undefined;
      }
    });

    render(<DatabaseSidebarPanel context={createContext()} />);

    fireEvent.click(await screen.findByRole('button', { name: '引用资源' }));

    expect(screen.queryByLabelText('选择资源 已绑定 PostgreSQL')).not.toBeInTheDocument();

    fireEvent.click(await screen.findByLabelText('选择资源 共享 MySQL'));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '关联资源' })).toBeEnabled();
    });

    fireEvent.click(screen.getByRole('button', { name: '关联资源' }));

    await waitFor(() => {
      expect(callOrder).toEqual(['bind:svc-2']);
    });

    expect(executeMock).toHaveBeenCalledWith('locode.database.bindResource', {
      resource: expect.objectContaining({
        serviceId: 'svc-2',
        serviceName: '共享 MySQL',
      }),
      openTab: false,
    });
    expect(executeMock).not.toHaveBeenCalledWith(
      'locode.database.unbindResource',
      expect.anything(),
    );
  });

  it('opens resource detail and can launch create flow from the reference modal', async () => {
    let boundResources = [
      {
        serviceId: 'svc-1',
        serviceName: '已绑定 PostgreSQL',
        dbtype: 'postgresql' as const,
        draftFileId: 'file-1',
      },
    ];
    const allResources = [
      ...boundResources,
      {
        serviceId: 'svc-2',
        serviceName: '共享 MySQL',
        dbtype: 'mysql' as const,
        serviceUrl: 'jdbc:mysql://db.local:3306/demo',
        serviceDesc: '共享联调库',
      },
    ];

    executeMock.mockImplementation(async (command: string, payload?: any) => {
      switch (command) {
        case 'locode.database.listResources':
          return {
            resources: boundResources,
            canCreate: true,
          };
        case 'locode.database.listReferenceableResources':
          return {
            resources: allResources.filter(
              (resource) =>
                !boundResources.some(
                  (boundResource) => boundResource.serviceId === resource.serviceId,
                ),
            ),
            canBind: true,
          };
        case 'locode.database.getResourceDetail':
          return {
            serviceId: payload.resourceId,
            serviceName: '共享 MySQL',
            dbtype: 'mysql',
            serviceUrl: 'jdbc:mysql://db.local:3306/demo',
            serviceDesc: '共享联调库',
            username: 'root',
            password: 'secret',
          };
        default:
          return undefined;
      }
    });

    render(<DatabaseSidebarPanel context={createContext()} />);

    fireEvent.click(await screen.findByRole('button', { name: '引用资源' }));
    fireEvent.click(await screen.findByRole('button', { name: '查看信息' }));

    await waitFor(() => {
      expect(screen.getByText('资源信息 · 共享 MySQL')).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByDisplayValue('root')).toBeInTheDocument();
    });
    expect(screen.queryByText('secret')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '测试连接' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '创建并绑定' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /关\s*闭/ }));
    fireEvent.click(screen.getByRole('button', { name: '新增资源' }));

    expect(await screen.findByText('新建数据库连接')).toBeInTheDocument();
  });

  it('keeps the reference dialog open when launching the create resource dialog', async () => {
    executeMock.mockImplementation(async (command: string) => {
      switch (command) {
        case 'locode.database.listResources':
          return {
            resources: [],
            canCreate: true,
          };
        case 'locode.database.listReferenceableResources':
          return {
            resources: [],
            canCreate: true,
            canBind: true,
          };
        default:
          return undefined;
      }
    });

    render(<DatabaseSidebarPanel context={createContext()} />);

    fireEvent.click(await screen.findByRole('button', { name: '引用资源' }));
    fireEvent.click(await screen.findByRole('button', { name: '新增资源' }));

    expect(await screen.findByText('新建数据库连接')).toBeInTheDocument();
    expect(screen.getByText('当前没有可引用的数据库资源')).toBeInTheDocument();
  });

  it('marks a resource as selected from the detail dialog footer before saving references', async () => {
    let boundResources = [
      {
        serviceId: 'svc-1',
        serviceName: '已绑定 PostgreSQL',
        dbtype: 'postgresql' as const,
        draftFileId: 'file-1',
      },
    ];
    const allResources = [
      ...boundResources,
      {
        serviceId: 'svc-2',
        serviceName: '共享 MySQL',
        dbtype: 'mysql' as const,
        serviceUrl: 'jdbc:mysql://db.local:3306/demo',
        serviceDesc: '共享联调库',
      },
    ];

    executeMock.mockImplementation(async (command: string, payload?: any) => {
      switch (command) {
        case 'locode.database.listResources':
          return {
            resources: boundResources,
            canCreate: true,
          };
        case 'locode.database.listReferenceableResources':
          return {
            resources: allResources.filter(
              (resource) =>
                !boundResources.some(
                  (boundResource) => boundResource.serviceId === resource.serviceId,
                ),
            ),
            canBind: true,
          };
        case 'locode.database.getResourceDetail':
          return {
            serviceId: payload.resourceId,
            serviceName: '共享 MySQL',
            dbtype: 'mysql',
            serviceUrl: 'jdbc:mysql://db.local:3306/demo',
            serviceDesc: '共享联调库',
            username: 'root',
            password: 'secret',
          };
        case 'locode.database.bindResource':
          boundResources = [
            ...boundResources,
            {
              ...payload.resource,
              draftFileId: `file-${payload.resource.serviceId}`,
            },
          ];
          return {
            resource: payload.resource,
            fileId: `file-${payload.resource.serviceId}`,
            document: createEmptyDatabaseDocument(payload.resource.serviceName, 'mysql'),
          };
        default:
          return undefined;
      }
    });

    render(<DatabaseSidebarPanel context={createContext()} />);

    fireEvent.click(await screen.findByRole('button', { name: '引用资源' }));
    fireEvent.click(await screen.findByRole('button', { name: '查看信息' }));

    await waitFor(() => {
      expect(screen.getByText('资源信息 · 共享 MySQL')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '加入待关联' }));

    await waitFor(() => {
      expect(screen.queryByText('资源信息 · 共享 MySQL')).not.toBeInTheDocument();
    });

    expect(
      executeMock.mock.calls.some(([command]) => command === 'locode.database.bindResource'),
    ).toBe(false);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '关联资源' })).toBeEnabled();
    });

    fireEvent.click(screen.getByRole('button', { name: '关联资源' }));

    await waitFor(() => {
      expect(executeMock).toHaveBeenCalledWith('locode.database.bindResource', {
        resource: expect.objectContaining({
          serviceId: 'svc-2',
          serviceName: '共享 MySQL',
        }),
        openTab: false,
      });
    });
  });
});
