import { describe, expect, it, vi } from 'vitest';
import type { LocodeApiClient } from './client';
import {
  saveLocodeDatabaseDraftTableProperties,
  createLocodeDatabaseModuleTableDesignContent,
  parseLocodeDatabaseModuleTableDesignContent,
} from './database-resources';
import {
  createDatabaseSchemaBundle,
  createEmptyMetadataDatabaseSnapshot,
  createEmptyPhysicalDatabaseSnapshot,
} from '@shenbi/editor-plugin-database-er';

describe('draft table properties persistence', () => {
  it('retains column, index and ORM configuration when moving and renaming a new table', async () => {
    let stored = {
      tableId: 'draft-stable',
      draftFingerprint: 'opened',
      serviceId: 'original-db',
      tableName: 'OLD',
      publishStatus: 'N',
      tableType: 'T',
      tableLabelName: '原表',
      tableComment: '',
      metadataJson: {
        columns: [{ columnName: 'ID', fieldType: 'long', propertyName: 'id', primaryKey: true }],
        indexes: [{ indexName: 'IDX_ID', indexType: 'N', indexFields: ['ID'] }],
        orm: { objectTitle: 'TITLE' },
      },
    };
    const request = vi.fn(async (path: string, options?: { method?: string; body?: unknown }) => {
      if (path === '/res/table' && options?.method === 'PUT') {
        stored = options.body as typeof stored;
        return undefined;
      }
      return structuredClone(stored);
    });
    const originalColumns = stored.metadataJson.columns;
    const originalIndexes = stored.metadataJson.indexes;
    const result = await saveLocodeDatabaseDraftTableProperties(
      { request } as unknown as LocodeApiClient,
      {
        tableId: 'draft-stable',
        expectedFingerprint: 'editing-start',
        values: {
          resourceId: 'target-db',
          tableName: 'orders',
          tableLabelName: '订单',
          tableComment: '备注',
          deleteTagField: 'IS_VALID=0',
          checkVersionField: 'VERSION',
          fulltextSearch: 'T',
          writeOptLog: 'T',
        },
      },
    );
    expect(stored).toMatchObject({
      expectedFingerprint: 'editing-start',
      tableId: 'draft-stable',
      serviceId: 'target-db',
      tableName: 'ORDERS',
      metadataJson: {
        columns: originalColumns,
        indexes: originalIndexes,
        orm: {
          objectTitle: 'TITLE',
          deleteTagField: 'IS_VALID=0',
          checkVersionField: 'VERSION',
          fulltextSearch: 'T',
          writeOptLog: 'T',
        },
      },
    });
    expect(result).toMatchObject({
      draftFingerprint: 'opened',
      id: 'draft-stable',
      resourceId: 'target-db',
      tableName: 'ORDERS',
      deleteTagField: 'IS_VALID=0',
      checkVersionField: 'VERSION',
      writeOptLog: 'T',
    });
    const resource = { serviceId: 'target-db', serviceName: '目标库' };
    const bundle = createDatabaseSchemaBundle({
      draft: { id: resource.serviceId, name: resource.serviceName, tables: [result] },
      metadata: createEmptyMetadataDatabaseSnapshot({
        id: resource.serviceId,
        name: resource.serviceName,
      }),
      physical: createEmptyPhysicalDatabaseSnapshot({
        id: resource.serviceId,
        name: resource.serviceName,
      }),
    });
    const restored = parseLocodeDatabaseModuleTableDesignContent(
      createLocodeDatabaseModuleTableDesignContent(resource, bundle),
    );
    expect(restored?.draft.tables[0]).toMatchObject({
      id: 'draft-stable',
      tableName: 'ORDERS',
      deleteTagField: 'IS_VALID=0',
      checkVersionField: 'VERSION',
      writeOptLog: 'T',
    });
  });

  it('rejects a database move for an already published table before writing', async () => {
    const request = vi.fn(async () => ({
      tableId: 'official-draft',
      tableName: 'ORDERS',
      serviceId: 'original-db',
      publishStatus: 'W',
      metadataJson: { columns: [] },
    }));
    await expect(
      saveLocodeDatabaseDraftTableProperties({ request } as unknown as LocodeApiClient, {
        tableId: 'official-draft',
        expectedFingerprint: 'editing-start',
        values: {
          resourceId: 'other-db',
          tableName: 'ORDERS',
          tableLabelName: '',
          tableComment: '',
        },
      }),
    ).rejects.toThrow('只有新建且未发布');
    expect(request).toHaveBeenCalledTimes(1);
  });
});
