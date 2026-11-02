import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyResourceDraftResultToStore,
  refreshLocodeResourceDraftAfterResourceUpdate,
} from './apply-resource-draft-result';
import {
  createDatabaseSchemaBundle,
  createEmptyDraftDatabaseSnapshot,
  createEmptyMetadataDatabaseSnapshot,
  createEmptyPhysicalDatabaseSnapshot,
} from './adapters';
import { createEmptyDatabaseDocument } from './document';
import { useDatabaseErStore } from './store';
import type { DatabaseResourceDraftOpenResult } from './types';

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

function createDraftResult(
  overrides: Partial<DatabaseResourceDraftOpenResult> = {},
): DatabaseResourceDraftOpenResult {
  return {
    resource: { serviceId: 'svc-1', serviceName: '测试数据库' },
    fileId: 'file-1',
    document: createEmptyDatabaseDocument('测试数据库', 'mysql'),
    ...overrides,
  };
}

describe('applyResourceDraftResultToStore', () => {
  beforeEach(() => {
    resetStore();
  });

  it('writes the document and activates the draft by default', () => {
    const warning = applyResourceDraftResultToStore(createDraftResult());

    const state = useDatabaseErStore.getState();
    expect(warning).toBeUndefined();
    expect(state.documentsByFileId['file-1']?.name).toBe('测试数据库');
    expect(state.activeDatabaseId).toBe('file-1');
    expect(state.compareResultsByFileId['file-1']).toBeUndefined();
  });

  it('keeps the current active database when activate is false', () => {
    useDatabaseErStore.getState().setActiveDatabaseId('other-file');

    applyResourceDraftResultToStore(createDraftResult(), { activate: false });

    const state = useDatabaseErStore.getState();
    expect(state.documentsByFileId['file-1']).toBeDefined();
    expect(state.activeDatabaseId).toBe('other-file');
  });

  it('computes and stores the compare result when a schema bundle is present', () => {
    const schemaBundle = createDatabaseSchemaBundle({
      scannedAt: '2026-01-01T00:00:00.000Z',
      draft: createEmptyDraftDatabaseSnapshot({ id: 'file-1', name: '测试数据库' }),
      metadata: createEmptyMetadataDatabaseSnapshot({ id: 'file-1', name: '测试数据库' }),
      physical: createEmptyPhysicalDatabaseSnapshot({ id: 'file-1', name: '测试数据库' }),
    });

    const warning = applyResourceDraftResultToStore(
      createDraftResult({ schemaBundle, schemaBundleSource: 'shallow' }),
    );

    const state = useDatabaseErStore.getState();
    expect(warning).toBeUndefined();
    expect(state.compareResultsByFileId['file-1']).toBeDefined();
    expect(state.compareResultsByFileId['file-1']?.scannedAt).toBe('2026-01-01T00:00:00.000Z');
  });

  it('clears the compare result and returns a warning on scan errors', () => {
    useDatabaseErStore.setState({
      compareResultsByFileId: {
        'file-1': { scannedAt: 'prev' } as never,
      },
    });

    const warning = applyResourceDraftResultToStore(createDraftResult({ scanError: '连接超时' }));

    const state = useDatabaseErStore.getState();
    expect(state.compareResultsByFileId['file-1']).toBeUndefined();
    expect(warning).toBe('物理表读取失败，可稍后重试：连接超时');
  });

  it('clears the focused compare table for the opened file', () => {
    useDatabaseErStore.getState().setFocusedCompareTable('file-1', 'users');

    applyResourceDraftResultToStore(createDraftResult());

    expect(useDatabaseErStore.getState().focusedCompareTableByFileId['file-1']).toBeUndefined();
  });
});

describe('refreshLocodeResourceDraftAfterResourceUpdate', () => {
  beforeEach(() => {
    resetStore();
  });

  it('re-opens a resource context once without a tab or duplicate diff scan', async () => {
    const execute = vi.fn(async (commandId: string) => {
      if (commandId === 'locode.database.openResourceDraft') {
        return createDraftResult({ fileId: 'file-9' });
      }
      return undefined;
    });
    const onWarning = vi.fn();

    await refreshLocodeResourceDraftAfterResourceUpdate({
      fileId: 'file-9',
      execute,
      isActive: () => true,
      resource: { serviceId: 'svc-1', serviceName: '测试数据库' },
      onWarning,
    });

    expect(execute).toHaveBeenCalledWith('locode.database.openResourceDraft', {
      resource: { serviceId: 'svc-1', serviceName: '测试数据库' },
      openTab: false,
      refreshSchemaBundle: true,
    });
    expect(useDatabaseErStore.getState().documentsByFileId['file-9']).toBeDefined();
    expect(useDatabaseErStore.getState().activeDatabaseId).toBe('file-9');

    expect(execute).toHaveBeenCalledOnce();
    expect(onWarning).not.toHaveBeenCalled();
  });

  it('does nothing when the draft refresh returns no result', async () => {
    const execute = vi.fn(async () => undefined);

    await refreshLocodeResourceDraftAfterResourceUpdate({
      fileId: 'file-1',
      execute,
      isActive: () => true,
      resource: { serviceId: 'svc-1', serviceName: '测试数据库' },
    });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(useDatabaseErStore.getState().documentsByFileId).toEqual({});
  });

  it('refreshes only the updated database members and retains the latest working document', async () => {
    const document = {
      ...createEmptyDatabaseDocument('多库设计', 'mysql'),
      docId: 'design-doc',
      resources: [
        { resourceId: 'svc-1', resourceName: '数据库一' },
        { resourceId: 'svc-2', resourceName: '数据库二' },
      ],
      nodes: ['svc-1', 'svc-2'].map((resourceId) => ({
        id: resourceId,
        type: 'table' as const,
        position: { x: 10, y: 20 },
        data: { resourceId, tableName: 'ORDERS', columns: [{ name: 'ID', type: 'BIGINT' }] },
      })),
    };
    const latestDocument = {
      ...document,
      nodes: document.nodes.map((node) => ({ ...node, position: { x: 900, y: 700 } })),
    };
    useDatabaseErStore.getState().setDocument('design-file', document);
    useDatabaseErStore.getState().setActiveDatabaseId('design-file');
    useDatabaseErStore.getState().setFocusedCompareTable('design-file', 'ORDERS');
    const bundle = createDatabaseSchemaBundle({
      draft: createEmptyDraftDatabaseSnapshot({ id: 'svc-1', name: '数据库一' }),
      metadata: createEmptyMetadataDatabaseSnapshot({ id: 'svc-1', name: '数据库一' }),
      physical: createEmptyPhysicalDatabaseSnapshot({ id: 'svc-1', name: '数据库一' }),
    });
    const execute = vi.fn(async () => {
      useDatabaseErStore.getState().setDocument('design-file', latestDocument);
      return bundle;
    });
    await refreshLocodeResourceDraftAfterResourceUpdate({
      fileId: 'design-file',
      execute,
      isActive: () => true,
      resource: { serviceId: 'svc-1', serviceName: '数据库一' },
    });
    expect(execute).toHaveBeenCalledExactlyOnceWith('locode.database.refreshTables', {
      fileId: 'design-file',
      resourceIds: ['svc-1', 'svc-2'],
      targets: [{ resourceId: 'svc-1', tableName: 'ORDERS' }],
    });
    const state = useDatabaseErStore.getState();
    expect(state.documentsByFileId['design-file']).toBe(latestDocument);
    expect(state.compareResultsByFileId['design-file']).toBeDefined();
    expect(state.focusedCompareTableByFileId['design-file']).toBe('ORDERS');
    expect(state.activeDatabaseId).toBe('design-file');
  });

  it('does not apply a late design refresh after switching to another active document', async () => {
    const document = {
      ...createEmptyDatabaseDocument('Design', 'mysql'),
      docId: 'design-doc',
      resources: [{ resourceId: 'svc-1', resourceName: 'Database' }],
    };
    useDatabaseErStore.getState().setDocument('design-file', document);
    useDatabaseErStore.getState().setActiveDatabaseId('design-file');
    const execute = vi.fn(async () => {
      useDatabaseErStore.getState().setActiveDatabaseId('another-file');
      return createDatabaseSchemaBundle({
        draft: createEmptyDraftDatabaseSnapshot({ id: 'svc-1', name: 'Database' }),
        metadata: createEmptyMetadataDatabaseSnapshot({ id: 'svc-1', name: 'Database' }),
        physical: createEmptyPhysicalDatabaseSnapshot({ id: 'svc-1', name: 'Database' }),
      });
    });
    await refreshLocodeResourceDraftAfterResourceUpdate({
      fileId: 'design-file',
      execute,
      isActive: () => true,
      resource: { serviceId: 'svc-1', serviceName: 'Database' },
    });
    expect(execute).toHaveBeenCalledExactlyOnceWith('locode.database.refreshTables', {
      fileId: 'design-file',
      resourceIds: ['svc-1'],
      targets: [],
    });
    expect(useDatabaseErStore.getState().compareResultsByFileId['design-file']).toBeUndefined();
    expect(useDatabaseErStore.getState().documentsByFileId['design-file']).toBe(document);
  });
});
