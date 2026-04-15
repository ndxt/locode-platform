import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyDatabaseDocument } from '../document';
import { useDatabaseErStore } from '../store';
import { DatabaseSidebarPanel } from './DatabaseSidebarPanel';

const {
  executeMock,
  queryFileOptionsMock,
  getPluginCommandAccessMock,
  feedbackAccess,
  getPluginFeedbackAccessMock,
  getPluginStorageAccessMock,
} = vi.hoisted(() => {
  const executeMock = vi.fn();
  const queryFileOptionsMock = vi.fn(() => []);
  const feedbackAccess = {
    notifications: {
      warning: vi.fn(),
      error: vi.fn(),
      success: vi.fn(),
    },
  };

  return {
    executeMock,
    queryFileOptionsMock,
    getPluginCommandAccessMock: vi.fn(() => ({ execute: executeMock })),
    feedbackAccess,
    getPluginFeedbackAccessMock: vi.fn(() => feedbackAccess),
    getPluginStorageAccessMock: vi.fn(() => ({
      filesystem: {
        queryFileOptions: queryFileOptionsMock,
        readFile: vi.fn(),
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

function createContext() {
  return {
    environment: {
      pluginContext: {
        workspace: {
          getWorkspaceId: () => 'workspace-1',
        },
      },
    },
  } as any;
}

describe('DatabaseSidebarPanel', () => {
  beforeEach(() => {
    resetStore();
    executeMock.mockReset();
    queryFileOptionsMock.mockClear();
    feedbackAccess.notifications.warning.mockReset();
    feedbackAccess.notifications.error.mockReset();
    feedbackAccess.notifications.success.mockReset();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  it('shows only the reference entry in locode mode and keeps row actions', async () => {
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
      return undefined;
    });

    render(<DatabaseSidebarPanel context={createContext()} />);

    expect(await screen.findByRole('button', { name: '引用资源' })).toBeInTheDocument();
    expect(screen.queryByTitle('新建数据库连接')).not.toBeInTheDocument();
    expect(screen.getByText('测试数据库')).toBeInTheDocument();
    expect(screen.getByTitle('编辑连接')).toBeInTheDocument();
    expect(screen.getByTitle('解除绑定')).toBeInTheDocument();
  });

  it('applies reference selection changes by unbinding first and binding new resources without auto-open', async () => {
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
            resources: allResources.filter(
              (resource) =>
                !boundResources.some(
                  (boundResource) => boundResource.serviceId === resource.serviceId,
                ),
            ),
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

    fireEvent.click(await screen.findByLabelText('选择资源 已绑定 PostgreSQL'));
    fireEvent.click(screen.getByLabelText('选择资源 共享 MySQL'));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '保存引用' })).toBeEnabled();
    });

    fireEvent.click(screen.getByRole('button', { name: '保存引用' }));

    await waitFor(() => {
      expect(callOrder).toEqual(['unbind:svc-1', 'bind:svc-2']);
    });

    expect(executeMock).toHaveBeenCalledWith('locode.database.bindResource', {
      resource: expect.objectContaining({
        serviceId: 'svc-2',
        serviceName: '共享 MySQL',
      }),
      openTab: false,
    });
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
    fireEvent.click((await screen.findAllByRole('button', { name: '查看信息' }))[1]!);

    await waitFor(() => {
      expect(screen.getByText('资源信息 · 共享 MySQL')).toBeInTheDocument();
    });
    expect(screen.getByText('••••••••')).toBeInTheDocument();
    expect(screen.queryByText('secret')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /关\s*闭/ }));
    fireEvent.click(screen.getByRole('button', { name: '新增资源' }));

    expect(await screen.findByText('新建数据库连接')).toBeInTheDocument();
  });
});
