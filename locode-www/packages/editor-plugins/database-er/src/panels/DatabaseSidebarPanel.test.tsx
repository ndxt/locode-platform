import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyDatabaseDocument } from '../document';
import { useDatabaseErStore } from '../store';
import type {
  DatabaseResourceDraftOpenResult,
  DatabaseResourceListResult,
  DatabaseTableDesignDocumentListResult,
} from '../types';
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
      info: vi.fn(),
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

/** 绑定资源 svc-1 的应用级文档 + 一个模块级文档 */
const BOUND_RESOURCE = {
  serviceId: 'svc-1',
  serviceName: '测试数据库',
  dbtype: 'postgresql' as const,
  serviceUrl: 'jdbc:postgresql://db.local:5432/demo',
};

function createApplicationLevelDocument(overrides: Record<string, unknown> = {}) {
  return {
    docId: 'doc-app-1-svc-1',
    docName: '测试数据库',
    moduleId: 'app-1',
    resourceId: 'svc-1',
    resource: { ...BOUND_RESOURCE },
    ...overrides,
  };
}

function createModuleLevelDocument(overrides: Record<string, unknown> = {}) {
  return {
    docId: 'doc-module-1-orders',
    docName: '订单模块',
    moduleId: 'module-orders',
    ...overrides,
  };
}

function mockLocodeDocumentList(options?: {
  documents?: DatabaseTableDesignDocumentListResult['documents'];
  resources?: DatabaseResourceListResult['resources'];
}) {
  executeMock.mockImplementation(async (command: string) => {
    if (command === 'locode.database.listResources') {
      return {
        resources: options?.resources ?? [{ ...BOUND_RESOURCE }],
        canCreate: true,
      };
    }
    if (command === 'locode.database.listTableDesignDocuments') {
      return {
        documents: options?.documents ?? [
          createApplicationLevelDocument(),
          createModuleLevelDocument(),
        ],
        canCreate: true,
      };
    }
    return undefined;
  });
}

describe('DatabaseSidebarPanel', () => {
  beforeEach(() => {
    resetStore();
    executeMock.mockReset();
    queryFileOptionsMock.mockClear();
    readFileMock.mockReset();
    feedbackAccess.notifications.info.mockReset();
    feedbackAccess.notifications.warning.mockReset();
    feedbackAccess.notifications.error.mockReset();
    feedbackAccess.notifications.success.mockReset();
    feedbackAccess.dialogs.confirm.mockReset();
    feedbackAccess.dialogs.confirm.mockResolvedValue(true);
    vi.spyOn(window, 'prompt').mockReset();
  });

  it('lists design documents without module-based groups in locode mode', async () => {
    mockLocodeDocumentList();

    render(<DatabaseSidebarPanel context={createContext()} />);

    expect(await screen.findByText('测试数据库')).toBeInTheDocument();
    expect(screen.queryByText('模块设计')).not.toBeInTheDocument();
    expect(screen.getByText('订单模块')).toBeInTheDocument();
    expect(screen.getByTitle('新建设计文档')).toBeInTheDocument();
    expect(screen.getByTitle('编辑连接')).toBeInTheDocument();
    expect(screen.getAllByTitle('删除设计文档')).toHaveLength(2);
    expect(screen.queryByTitle('解除绑定')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '引用资源' })).not.toBeInTheDocument();
  });

  it('opens the bound resource when clicking an application-level document', async () => {
    mockLocodeDocumentList();

    render(<DatabaseSidebarPanel context={createContext()} />);

    fireEvent.click((await screen.findByText('测试数据库')).closest('button')!);

    await waitFor(() => {
      expect(executeMock).toHaveBeenCalledWith('locode.database.openTableDesignNode', {
        docId: 'doc-app-1-svc-1',
        openTab: true,
      });
    });
  });

  it('opens a module-level document through the unified node command', async () => {
    const openDeferred = createDeferred<DatabaseResourceDraftOpenResult | undefined>();
    mockLocodeDocumentList();
    executeMock.mockImplementation(async (command: string) => {
      if (command === 'locode.database.listResources') {
        return { resources: [{ ...BOUND_RESOURCE }], canCreate: true };
      }
      if (command === 'locode.database.listTableDesignDocuments') {
        return {
          documents: [createApplicationLevelDocument(), createModuleLevelDocument()],
          canCreate: true,
        };
      }
      if (command === 'locode.database.openTableDesignNode') {
        return await openDeferred.promise;
      }
      return undefined;
    });

    render(<DatabaseSidebarPanel context={createContext()} />);

    const documentButton = (await screen.findByText('订单模块')).closest('button');
    fireEvent.click(documentButton!);

    expect(await screen.findByText('打开中...')).toBeInTheDocument();
    await waitFor(() => {
      expect(executeMock).toHaveBeenCalledWith('locode.database.openTableDesignNode', {
        docId: 'doc-module-1-orders',
        openTab: true,
      });
    });

    openDeferred.resolve({
      resource: {
        serviceId: 'doc-module-1-orders',
        serviceName: '订单模块',
      },
      fileId: 'file-doc-1',
      document: createEmptyDatabaseDocument('订单模块', 'mysql'),
    });

    await waitFor(() => {
      expect(screen.queryByText('打开中...')).not.toBeInTheDocument();
    });
    expect(useDatabaseErStore.getState().activeDatabaseId).toBe('file-doc-1');
  });

  it('falls back to the legacy two-command dispatch when openTableDesignNode is unavailable', async () => {
    executeMock.mockImplementation(async (command: string) => {
      if (command === 'locode.database.listResources') {
        return { resources: [{ ...BOUND_RESOURCE }], canCreate: true };
      }
      if (command === 'locode.database.listTableDesignDocuments') {
        return {
          documents: [createApplicationLevelDocument(), createModuleLevelDocument()],
          canCreate: true,
        };
      }
      if (command === 'locode.database.openTableDesignNode') {
        throw new Error('Command not found: locode.database.openTableDesignNode');
      }
      return undefined;
    });

    render(<DatabaseSidebarPanel context={createContext()} />);

    fireEvent.click((await screen.findByText('测试数据库')).closest('button')!);

    await waitFor(() => {
      expect(executeMock).toHaveBeenCalledWith(
        'locode.database.openResourceDraft',
        expect.objectContaining({
          resource: expect.objectContaining({ serviceId: 'svc-1' }),
          openTab: true,
        }),
      );
    });

    fireEvent.click((await screen.findByText('订单模块')).closest('button')!);

    await waitFor(() => {
      expect(executeMock).toHaveBeenCalledWith('locode.database.openTableDesignDocument', {
        docId: 'doc-module-1-orders',
        openTab: true,
      });
    });
  });

  it('shows row loading and deduplicates repeated clicks while opening a resource', async () => {
    const openDeferred = createDeferred<DatabaseResourceDraftOpenResult | undefined>();
    mockLocodeDocumentList();
    executeMock.mockImplementation(async (command: string) => {
      if (command === 'locode.database.listResources') {
        return { resources: [{ ...BOUND_RESOURCE }], canCreate: true };
      }
      if (command === 'locode.database.listTableDesignDocuments') {
        return {
          documents: [createApplicationLevelDocument(), createModuleLevelDocument()],
          canCreate: true,
        };
      }
      if (command === 'locode.database.openTableDesignNode') {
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
    expect(
      executeMock.mock.calls.filter(([command]) => command === 'locode.database.openTableDesignNode'),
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
        return { resources: [{ ...BOUND_RESOURCE }], canCreate: true };
      }
      if (command === 'locode.database.listTableDesignDocuments') {
        return {
          documents: [createApplicationLevelDocument()],
          canCreate: true,
        };
      }
      if (command === 'locode.database.openTableDesignNode') {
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
      if (command === 'locode.database.listTableDesignDocuments') {
        return {
          documents: [createApplicationLevelDocument({ docName: '测试数据库' })],
          canCreate: true,
        };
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
    mockLocodeDocumentList({
      documents: [createApplicationLevelDocument({ docName: 'AI测试库' })],
      resources: [{ ...BOUND_RESOURCE, serviceName: 'AI测试库' }],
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
    mockLocodeDocumentList({
      documents: [createApplicationLevelDocument({ docName: 'AI测试库' })],
      resources: [{ ...BOUND_RESOURCE, serviceName: 'AI测试库' }],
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

  it('opens the resource editor in create mode from the header action and reloads after save', async () => {
    let documents = [createApplicationLevelDocument()];
    executeMock.mockImplementation(async (command: string, payload?: any) => {
      if (command === 'locode.database.listResources') {
        return { resources: [{ ...BOUND_RESOURCE }], canCreate: true };
      }
      if (command === 'locode.database.listTableDesignDocuments') {
        return { documents, canCreate: true };
      }
      if (command === 'locode.database.openResourceEditor') {
        expect(payload).toEqual({ mode: 'create' });
        documents = [
          ...documents,
          createApplicationLevelDocument({
            docId: 'doc-app-1-new',
            docName: '新设计',
            resourceId: undefined,
            resource: undefined,
            draftFileId: undefined,
          }),
        ];
        return {
          saved: true,
          resource: { serviceId: 'svc-new', serviceName: '新设计' },
        };
      }
      return undefined;
    });

    render(<DatabaseSidebarPanel context={createContext()} />);

    await screen.findByText('测试数据库');
    fireEvent.click(screen.getByTitle('新建设计文档'));

    await waitFor(() => {
      expect(executeMock).toHaveBeenCalledWith('locode.database.openResourceEditor', {
        mode: 'create',
      });
    });
    expect(await screen.findByText('新设计')).toBeInTheDocument();
  });

  it('does not reload documents when the resource editor is cancelled', async () => {
    let listTableDesignDocumentsCalls = 0;
    executeMock.mockImplementation(async (command: string) => {
      if (command === 'locode.database.listResources') {
        return { resources: [{ ...BOUND_RESOURCE }], canCreate: true };
      }
      if (command === 'locode.database.listTableDesignDocuments') {
        listTableDesignDocumentsCalls += 1;
        return { documents: [createApplicationLevelDocument()], canCreate: true };
      }
      if (command === 'locode.database.openResourceEditor') {
        return { saved: false };
      }
      return undefined;
    });

    render(<DatabaseSidebarPanel context={createContext()} />);

    await screen.findByText('测试数据库');
    fireEvent.click(screen.getByTitle('新建设计文档'));

    await waitFor(() => {
      expect(executeMock).toHaveBeenCalledWith('locode.database.openResourceEditor', {
        mode: 'create',
      });
    });
    // flush the post-command continuation, then assert no reload happened
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(listTableDesignDocumentsCalls).toBe(1);
  });

  it('opens the resource editor in edit mode from the edit action and reloads after save', async () => {
    let listResourcesCalls = 0;
    executeMock.mockImplementation(async (command: string, payload?: any) => {
      if (command === 'locode.database.listResources') {
        listResourcesCalls += 1;
        return { resources: [{ ...BOUND_RESOURCE }], canCreate: true };
      }
      if (command === 'locode.database.listTableDesignDocuments') {
        return { documents: [createApplicationLevelDocument()], canCreate: true };
      }
      if (command === 'locode.database.openResourceEditor') {
        expect(payload).toEqual({ mode: 'edit', resourceId: 'svc-1' });
        return {
          saved: true,
          resource: { serviceId: 'svc-1', serviceName: '测试数据库' },
        };
      }
      return undefined;
    });

    render(<DatabaseSidebarPanel context={createContext()} />);

    await screen.findByText('测试数据库');
    fireEvent.click(screen.getByTitle('编辑连接'));

    await waitFor(() => {
      expect(executeMock).toHaveBeenCalledWith('locode.database.openResourceEditor', {
        mode: 'edit',
        resourceId: 'svc-1',
      });
    });
    await waitFor(() => {
      expect(listResourcesCalls).toBeGreaterThanOrEqual(2);
    });
  });

  it('deletes a design document after confirmation', async () => {
    mockLocodeDocumentList({
      documents: [createApplicationLevelDocument(), createModuleLevelDocument()],
    });

    render(<DatabaseSidebarPanel context={createContext()} />);

    await screen.findByText('测试数据库');
    fireEvent.click(screen.getAllByTitle('删除设计文档')[0]!);

    await waitFor(() => {
      expect(feedbackAccess.dialogs.confirm).toHaveBeenCalledWith(
        expect.stringContaining('确认删除「测试数据库」的设计文档吗？'),
      );
    });
    await waitFor(() => {
      expect(executeMock).toHaveBeenCalledWith('locode.database.deleteTableDesignDocument', {
        docId: 'doc-app-1-svc-1',
      });
    });
    await waitFor(() => {
      expect(feedbackAccess.notifications.success).toHaveBeenCalledWith(
        '已删除设计文档「测试数据库」。',
      );
    });
  });

  it('skips document deletion when confirmation is dismissed', async () => {
    feedbackAccess.dialogs.confirm.mockResolvedValue(false);
    mockLocodeDocumentList({
      documents: [createApplicationLevelDocument()],
    });

    render(<DatabaseSidebarPanel context={createContext()} />);

    await screen.findByText('测试数据库');
    fireEvent.click(screen.getByTitle('删除设计文档'));

    await waitFor(() => {
      expect(feedbackAccess.dialogs.confirm).toHaveBeenCalled();
    });
    expect(
      executeMock.mock.calls.some(
        ([command]) => command === 'locode.database.deleteTableDesignDocument',
      ),
    ).toBe(false);
    expect(screen.getByText('测试数据库')).toBeInTheDocument();
  });
});
