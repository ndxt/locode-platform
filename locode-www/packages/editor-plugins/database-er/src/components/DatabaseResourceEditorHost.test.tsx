import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { createEmptyDatabaseDocument } from '../document';
import {
  createDatabaseSchemaBundle,
  createEmptyDraftDatabaseSnapshot,
  createEmptyMetadataDatabaseSnapshot,
  createEmptyPhysicalDatabaseSnapshot,
} from '../adapters';
import { useDatabaseErStore } from '../store';
import type { DatabaseResourceCreateInput } from '../types';
import {
  DatabaseResourceEditorHost,
  requestDatabaseResourceEditor,
  resetDatabaseResourceEditorStateForTests,
} from './DatabaseResourceEditorHost';

const { modalPropsRef } = vi.hoisted(() => ({
  modalPropsRef: { current: null as null | Record<string, unknown> },
}));

vi.mock('../panels/DatabaseResourceCreateModal', () => ({
  DatabaseResourceCreateModal: (props: Record<string, unknown>) => {
    modalPropsRef.current = props;
    return <div data-testid="resource-editor-modal" />;
  },
}));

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

function createPluginContext(execute: ReturnType<typeof vi.fn>) {
  const notifications = {
    info: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
  };
  const context = {
    commands: { execute },
    notifications,
  } as unknown as PluginContext;
  return { context, notifications };
}

const CREATE_INPUT: DatabaseResourceCreateInput = {
  serviceName: '新数据库',
  serviceUrl: 'jdbc:mysql://127.0.0.1:3306/demo',
  username: 'root',
  password: 'secret',
  dbtype: 'mysql',
};

async function submitModal(input: DatabaseResourceCreateInput) {
  const onSubmit = modalPropsRef.current?.onSubmit as
    | ((value: DatabaseResourceCreateInput) => Promise<void>)
    | undefined;
  expect(onSubmit).toBeDefined();
  await act(async () => {
    await onSubmit?.(input);
  });
}

describe('DatabaseResourceEditorHost', () => {
  beforeEach(() => {
    resetStore();
    resetDatabaseResourceEditorStateForTests();
    modalPropsRef.current = null;
  });

  afterEach(() => {
    resetDatabaseResourceEditorStateForTests();
  });

  it('resolves with saved=false when no host is mounted', async () => {
    const { context } = createPluginContext(vi.fn());

    await expect(requestDatabaseResourceEditor(context, { mode: 'create' })).resolves.toEqual({
      saved: false,
    });
  });

  it('resolves with saved=false for invalid payloads', async () => {
    const { context } = createPluginContext(vi.fn());
    render(<DatabaseResourceEditorHost />);

    await expect(requestDatabaseResourceEditor(context, { mode: 'view' })).resolves.toEqual({
      saved: false,
    });
    await expect(requestDatabaseResourceEditor(context, null)).resolves.toEqual({
      saved: false,
    });
  });

  it('cancels the request when its workspace unmounts and ignores late detail reads', async () => {
    let resolveDetail!: (detail: unknown) => void;
    const detailPromise = new Promise((resolve) => {
      resolveDetail = resolve;
    });
    const { context } = createPluginContext(vi.fn(() => detailPromise));
    const { unmount } = render(<DatabaseResourceEditorHost />);
    let resultPromise!: Promise<unknown>;
    act(() => {
      resultPromise = requestDatabaseResourceEditor(context, { mode: 'edit', resourceId: 'old' });
    });

    unmount();
    await expect(resultPromise).resolves.toEqual({ saved: false });
    await act(async () => {
      resolveDetail({ serviceId: 'old', serviceName: '旧项目数据库' });
    });

    expect(screen.queryByTestId('resource-editor-modal')).not.toBeInTheDocument();
    await expect(requestDatabaseResourceEditor(context, { mode: 'create' })).resolves.toEqual({
      saved: false,
    });
  });

  it('does not open a created resource in a workspace that has already unmounted', async () => {
    let resolveCreate!: (resource: unknown) => void;
    const createPromise = new Promise((resolve) => {
      resolveCreate = resolve;
    });
    const execute = vi.fn((id: string) =>
      id === 'locode.database.createResource' ? createPromise : Promise.resolve(undefined),
    );
    const { context, notifications } = createPluginContext(execute);
    const { unmount } = render(<DatabaseResourceEditorHost />);
    let resultPromise!: Promise<unknown>;
    act(() => {
      resultPromise = requestDatabaseResourceEditor(context, { mode: 'create' });
    });
    await screen.findByTestId('resource-editor-modal');
    const onSubmit = modalPropsRef.current?.onSubmit as (
      input: DatabaseResourceCreateInput,
    ) => Promise<void>;
    let submission!: Promise<void>;
    act(() => {
      submission = onSubmit(CREATE_INPUT);
    });

    unmount();
    await expect(resultPromise).resolves.toEqual({ saved: false });
    await act(async () => {
      resolveCreate({ serviceId: 'created-old', serviceName: '旧项目数据库' });
      await submission;
    });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(notifications.success).not.toHaveBeenCalled();
  });

  it('ignores a draft refresh that finishes after the connection editor workspace unmounts', async () => {
    const resource = { serviceId: 'old-resource', serviceName: '旧项目数据库' };
    const document = {
      ...createEmptyDatabaseDocument(resource.serviceName, 'mysql'),
      locodeResource: { ...resource, applicationId: 'old-app' },
    };
    useDatabaseErStore.getState().setDocument('old-file', document);
    useDatabaseErStore.getState().setActiveDatabaseId('old-file');
    let resolveDraft!: (draft: unknown) => void;
    const draftPromise = new Promise((resolve) => {
      resolveDraft = resolve;
    });
    const execute = vi.fn(async (id: string) => {
      if (id === 'locode.database.getResourceDetail' || id === 'locode.database.updateResource')
        return resource;
      if (id === 'locode.database.openResourceDraft') return draftPromise;
      return undefined;
    });
    const { context } = createPluginContext(execute);
    const { unmount } = render(<DatabaseResourceEditorHost />);
    let resultPromise!: Promise<unknown>;
    act(() => {
      resultPromise = requestDatabaseResourceEditor(context, {
        mode: 'edit',
        resourceId: resource.serviceId,
      });
    });
    await screen.findByTestId('resource-editor-modal');
    const onSubmit = modalPropsRef.current?.onSubmit as (
      input: DatabaseResourceCreateInput,
    ) => Promise<void>;
    let submission!: Promise<void>;
    act(() => {
      submission = onSubmit(CREATE_INPUT);
    });
    await waitFor(() => {
      expect(execute).toHaveBeenCalledWith('locode.database.openResourceDraft', expect.anything());
    });

    unmount();
    await expect(resultPromise).resolves.toEqual({ saved: false });
    useDatabaseErStore.setState({ activeDatabaseId: 'new-file', documentsByFileId: {} });
    await act(async () => {
      resolveDraft({ resource, fileId: 'old-file', document });
      await submission;
    });

    expect(useDatabaseErStore.getState().activeDatabaseId).toBe('new-file');
    expect(useDatabaseErStore.getState().documentsByFileId).toEqual({});
    expect(execute).not.toHaveBeenCalledWith('locode.database.enqueueDiffScan', expect.anything());
  });

  it('hides the previous modal while a superseding edit request loads its own detail', async () => {
    let resolveDetail!: (detail: unknown) => void;
    const detailPromise = new Promise((resolve) => {
      resolveDetail = resolve;
    });
    const execute = vi.fn(() => detailPromise);
    const { context } = createPluginContext(execute);
    render(<DatabaseResourceEditorHost />);
    let firstPromise!: Promise<unknown>;
    act(() => {
      firstPromise = requestDatabaseResourceEditor(context, { mode: 'create' });
    });
    await screen.findByTestId('resource-editor-modal');
    const staleSubmit = modalPropsRef.current?.onSubmit as (
      input: DatabaseResourceCreateInput,
    ) => Promise<void>;

    let nextPromise!: Promise<unknown>;
    act(() => {
      nextPromise = requestDatabaseResourceEditor(context, { mode: 'edit', resourceId: 'next' });
    });
    await expect(firstPromise).resolves.toEqual({ saved: false });
    expect(screen.queryByTestId('resource-editor-modal')).not.toBeInTheDocument();
    await act(async () => {
      await staleSubmit(CREATE_INPUT);
    });
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute).toHaveBeenCalledWith('locode.database.getResourceDetail', {
      resourceId: 'next',
    });

    await act(async () => {
      resolveDetail({ serviceId: 'next', serviceName: '下一个数据库' });
    });
    await screen.findByTestId('resource-editor-modal');
    expect(modalPropsRef.current?.initialResource).toEqual({
      serviceId: 'next',
      serviceName: '下一个数据库',
    });
    await act(async () => {
      await staleSubmit(CREATE_INPUT);
    });
    expect(execute).toHaveBeenCalledTimes(1);
    act(() => {
      (modalPropsRef.current?.onCancel as () => void)();
    });
    await expect(nextPromise).resolves.toEqual({ saved: false });
  });

  it('create flow: creates the resource, opens its draft into the store, and refreshes the tree', async () => {
    const createdResource = {
      serviceId: 'svc-new',
      serviceName: '新数据库',
      dbtype: 'mysql' as const,
    };
    const execute = vi.fn(async (commandId: string) => {
      if (commandId === 'locode.database.createResource') {
        return createdResource;
      }
      if (commandId === 'locode.database.openResourceDraft') {
        return {
          resource: createdResource,
          fileId: 'file-new',
          document: createEmptyDatabaseDocument('新数据库', 'mysql'),
        };
      }
      return undefined;
    });
    const { context, notifications } = createPluginContext(execute);

    render(<DatabaseResourceEditorHost />);

    let resultPromise!: Promise<unknown>;
    act(() => {
      resultPromise = requestDatabaseResourceEditor(context, {
        mode: 'create',
        initialName: '初始名称',
      });
    });

    expect(await screen.findByTestId('resource-editor-modal')).toBeInTheDocument();
    expect(modalPropsRef.current?.mode).toBe('create');
    expect(modalPropsRef.current?.initialResource).toEqual({ serviceName: '初始名称' });

    await submitModal(CREATE_INPUT);

    await expect(resultPromise).resolves.toEqual({ saved: true, resource: createdResource });
    expect(execute).toHaveBeenCalledWith('locode.database.createResource', CREATE_INPUT);
    expect(execute).toHaveBeenCalledWith('locode.database.openResourceDraft', {
      resource: createdResource,
      openTab: true,
    });
    expect(execute).toHaveBeenCalledWith('fs.refreshTree');
    expect(notifications.success).toHaveBeenCalledWith('已创建数据库资源「新数据库」。');

    const state = useDatabaseErStore.getState();
    expect(state.documentsByFileId['file-new']?.name).toBe('新数据库');
    expect(state.activeDatabaseId).toBe('file-new');

    await waitFor(() => {
      expect(screen.queryByTestId('resource-editor-modal')).not.toBeInTheDocument();
    });
  });

  it('edit flow: loads detail, updates the resource, and refreshes the active draft', async () => {
    const existingDocument = {
      ...createEmptyDatabaseDocument('测试数据库', 'mysql'),
      locodeResource: {
        applicationId: 'app-1',
        serviceId: 'svc-1',
        serviceName: '测试数据库',
      },
    };
    useDatabaseErStore.getState().setDocument('file-1', existingDocument);
    useDatabaseErStore.getState().setActiveDatabaseId('file-1');

    const detail = {
      serviceId: 'svc-1',
      serviceName: '测试数据库',
      dbtype: 'mysql' as const,
      serviceUrl: 'jdbc:mysql://db.local:3306/demo',
      username: 'root',
      password: 'old',
    };
    const updatedResource = {
      serviceId: 'svc-1',
      serviceName: '测试数据库',
      dbtype: 'mysql' as const,
      serviceUrl: CREATE_INPUT.serviceUrl,
    };
    const refreshedDraft = {
      resource: updatedResource,
      fileId: 'file-1',
      document: createEmptyDatabaseDocument('测试数据库', 'mysql'),
    };
    const execute = vi.fn(async (commandId: string) => {
      if (commandId === 'locode.database.getResourceDetail') {
        return detail;
      }
      if (commandId === 'locode.database.updateResource') {
        return updatedResource;
      }
      if (commandId === 'locode.database.openResourceDraft') {
        return refreshedDraft;
      }
      return undefined;
    });
    const { context, notifications } = createPluginContext(execute);

    render(<DatabaseResourceEditorHost />);

    let resultPromise!: Promise<unknown>;
    act(() => {
      resultPromise = requestDatabaseResourceEditor(context, {
        mode: 'edit',
        resourceId: 'svc-1',
      });
    });

    expect(await screen.findByTestId('resource-editor-modal')).toBeInTheDocument();
    expect(execute).toHaveBeenCalledWith('locode.database.getResourceDetail', {
      resourceId: 'svc-1',
    });
    expect(modalPropsRef.current?.mode).toBe('edit');
    expect(modalPropsRef.current?.initialResource).toEqual(detail);

    await submitModal(CREATE_INPUT);

    await expect(resultPromise).resolves.toEqual({ saved: true, resource: updatedResource });
    expect(execute).toHaveBeenCalledWith('locode.database.updateResource', {
      serviceId: 'svc-1',
      ...CREATE_INPUT,
    });
    expect(execute).toHaveBeenCalledWith('locode.database.openResourceDraft', {
      resource: { ...detail, ...updatedResource },
      openTab: false,
      refreshSchemaBundle: true,
    });
    expect(execute.mock.calls.some(([id]) => id === 'locode.database.enqueueDiffScan')).toBe(false);
    expect(notifications.success).toHaveBeenCalledWith('已更新数据库资源「测试数据库」。');
  });

  it('edit flow: refreshes only the updated database members of an active V2 design', async () => {
    const document = {
      ...createEmptyDatabaseDocument('双库设计', 'mysql'),
      docId: 'native-design',
      resources: [
        { resourceId: 'svc-1', resourceName: '测试数据库' },
        { resourceId: 'svc-2', resourceName: '另一个数据库' },
      ],
      nodes: ['svc-1', 'svc-2'].map((resourceId) => ({
        id: resourceId,
        type: 'table' as const,
        position: { x: 450, y: 300 },
        data: { resourceId, tableName: 'ORDERS', columns: [] },
      })),
    };
    useDatabaseErStore.getState().setDocument('v2-design-file', document);
    useDatabaseErStore.getState().setActiveDatabaseId('v2-design-file');
    const detail = { serviceId: 'svc-1', serviceName: '测试数据库', dbtype: 'mysql' as const };
    const bundle = createDatabaseSchemaBundle({
      draft: createEmptyDraftDatabaseSnapshot({ id: 'svc-1', name: '测试数据库' }),
      metadata: createEmptyMetadataDatabaseSnapshot({ id: 'svc-1', name: '测试数据库' }),
      physical: createEmptyPhysicalDatabaseSnapshot({ id: 'svc-1', name: '测试数据库' }),
    });
    const execute = vi.fn(async (commandId: string) => {
      if (commandId === 'locode.database.getResourceDetail') return detail;
      if (commandId === 'locode.database.updateResource') return detail;
      if (commandId === 'locode.database.refreshTables') return bundle;
      throw new Error(`Unexpected command: ${commandId}`);
    });
    const { context } = createPluginContext(execute);
    render(<DatabaseResourceEditorHost />);
    let resultPromise!: Promise<unknown>;
    act(() => {
      resultPromise = requestDatabaseResourceEditor(context, {
        mode: 'edit',
        resourceId: 'svc-1',
      });
    });
    await screen.findByTestId('resource-editor-modal');
    await submitModal(CREATE_INPUT);
    await expect(resultPromise).resolves.toEqual({ saved: true, resource: detail });
    expect(execute).toHaveBeenCalledWith('locode.database.refreshTables', {
      fileId: 'v2-design-file',
      resourceIds: ['svc-1', 'svc-2'],
      targets: [{ resourceId: 'svc-1', tableName: 'ORDERS' }],
    });
    expect(execute.mock.calls.some(([id]) => id === 'locode.database.openResourceDraft')).toBe(
      false,
    );
    expect(execute.mock.calls.some(([id]) => id === 'locode.database.enqueueDiffScan')).toBe(false);
    expect(useDatabaseErStore.getState().documentsByFileId['v2-design-file']).toBe(document);
    expect(useDatabaseErStore.getState().compareResultsByFileId['v2-design-file']).toBeDefined();
  });

  it('keeps a saved connection update successful when its targeted refresh fails', async () => {
    const document = {
      ...createEmptyDatabaseDocument('Design', 'mysql'),
      docId: 'failure-design',
      resources: [{ resourceId: 'svc-1', resourceName: '测试数据库' }],
      nodes: [
        {
          id: 'orders',
          type: 'table' as const,
          position: { x: 120, y: 300 },
          data: { resourceId: 'svc-1', tableName: 'ORDERS', columns: [] },
        },
      ],
    };
    useDatabaseErStore.getState().setDocument('failure-design', document);
    useDatabaseErStore.getState().setActiveDatabaseId('failure-design');
    const resource = { serviceId: 'svc-1', serviceName: '测试数据库', dbtype: 'mysql' as const };
    const execute = vi.fn(async (commandId: string) => {
      if (commandId === 'locode.database.getResourceDetail') return resource;
      if (commandId === 'locode.database.updateResource') return resource;
      if (commandId === 'locode.database.refreshTables') throw new Error('JDBC unavailable');
      throw new Error(`Unexpected command: ${commandId}`);
    });
    const { context, notifications } = createPluginContext(execute);
    render(<DatabaseResourceEditorHost />);
    let resultPromise!: Promise<unknown>;
    act(() => {
      resultPromise = requestDatabaseResourceEditor(context, { mode: 'edit', resourceId: 'svc-1' });
    });
    await screen.findByTestId('resource-editor-modal');
    await submitModal(CREATE_INPUT);
    await expect(resultPromise).resolves.toEqual({ saved: true, resource });
    expect(
      execute.mock.calls.filter(([id]) => id === 'locode.database.updateResource'),
    ).toHaveLength(1);
    expect(
      execute.mock.calls.filter(([id]) => id === 'locode.database.refreshTables'),
    ).toHaveLength(1);
    expect(execute.mock.calls.some(([id]) => id === 'locode.database.openResourceDraft')).toBe(
      false,
    );
    expect(execute.mock.calls.some(([id]) => id === 'locode.database.enqueueDiffScan')).toBe(false);
    expect(notifications.warning).toHaveBeenCalledWith('JDBC unavailable');
    expect(notifications.success).toHaveBeenCalledWith('已更新数据库资源「测试数据库」。');
    expect(notifications.error).not.toHaveBeenCalled();
    expect(useDatabaseErStore.getState().documentsByFileId['failure-design']).toBe(document);
  });

  it('edit flow: skips the draft refresh when the resource draft is not active', async () => {
    const detail = {
      serviceId: 'svc-1',
      serviceName: '测试数据库',
      dbtype: 'mysql' as const,
    };
    const updatedResource = { serviceId: 'svc-1', serviceName: '测试数据库' };
    const execute = vi.fn(async (commandId: string) => {
      if (commandId === 'locode.database.getResourceDetail') {
        return detail;
      }
      if (commandId === 'locode.database.updateResource') {
        return updatedResource;
      }
      return undefined;
    });
    const { context } = createPluginContext(execute);

    render(<DatabaseResourceEditorHost />);

    let resultPromise!: Promise<unknown>;
    act(() => {
      resultPromise = requestDatabaseResourceEditor(context, {
        mode: 'edit',
        resourceId: 'svc-1',
      });
    });

    expect(await screen.findByTestId('resource-editor-modal')).toBeInTheDocument();
    await submitModal(CREATE_INPUT);

    await expect(resultPromise).resolves.toEqual({ saved: true, resource: updatedResource });
    expect(
      execute.mock.calls.some(([commandId]) => commandId === 'locode.database.openResourceDraft'),
    ).toBe(false);
    expect(
      execute.mock.calls.some(([commandId]) => commandId === 'locode.database.enqueueDiffScan'),
    ).toBe(false);
  });

  it('resolves with saved=false when the modal is cancelled', async () => {
    const execute = vi.fn(async () => undefined);
    const { context } = createPluginContext(execute);

    render(<DatabaseResourceEditorHost />);

    let resultPromise!: Promise<unknown>;
    act(() => {
      resultPromise = requestDatabaseResourceEditor(context, { mode: 'create' });
    });

    expect(await screen.findByTestId('resource-editor-modal')).toBeInTheDocument();

    const onCancel = modalPropsRef.current?.onCancel as (() => void) | undefined;
    expect(onCancel).toBeDefined();
    act(() => {
      onCancel?.();
    });

    await expect(resultPromise).resolves.toEqual({ saved: false });
    await waitFor(() => {
      expect(screen.queryByTestId('resource-editor-modal')).not.toBeInTheDocument();
    });
  });

  it('edit flow without resourceId resolves with saved=false and warns', async () => {
    const execute = vi.fn(async () => undefined);
    const { context, notifications } = createPluginContext(execute);

    render(<DatabaseResourceEditorHost />);

    let resultPromise!: Promise<unknown>;
    act(() => {
      resultPromise = requestDatabaseResourceEditor(context, { mode: 'edit' });
    });

    await expect(resultPromise).resolves.toEqual({ saved: false });
    expect(notifications.warning).toHaveBeenCalledWith('缺少数据库资源 ID，无法打开编辑器。');
    expect(screen.queryByTestId('resource-editor-modal')).not.toBeInTheDocument();
  });

  it('forwards test-connection requests to the host command', async () => {
    const execute = vi.fn(async () => undefined);
    const { context } = createPluginContext(execute);

    render(<DatabaseResourceEditorHost />);

    act(() => {
      void requestDatabaseResourceEditor(context, { mode: 'create' });
    });

    expect(await screen.findByTestId('resource-editor-modal')).toBeInTheDocument();

    const onTestConnection = modalPropsRef.current?.onTestConnection as
      | ((value: DatabaseResourceCreateInput) => Promise<void>)
      | undefined;
    await act(async () => {
      await onTestConnection?.(CREATE_INPUT);
    });

    expect(execute).toHaveBeenCalledWith('locode.database.testResourceConnection', CREATE_INPUT);
  });
});
