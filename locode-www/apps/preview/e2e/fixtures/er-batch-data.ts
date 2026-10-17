import type {
  DatabaseERDocument,
  DatabaseSchemaBundle,
  DraftTableSnapshot,
} from '../../../../packages/editor-plugins/database-er/src/types';

export function erBatchFixture() {
  const tables: DraftTableSnapshot[] = [
    ['orders', '出库申请单', 'N', 'group-1'],
    ['outside', '出库申请明细', 'W', 'group-2'],
    ['already', '库存商品', 'S', 'group-1'],
  ].map(([name, label, status, groupId], index) => ({
    id: `remote-${name}`,
    tableName: name!.toUpperCase(),
    tableLabelName: label!,
    publishStatus: status as 'N' | 'W' | 'S',
    groupIds: [groupId!],
    position: { x: 60 + index * 420, y: 170 },
    columns: [{ name: 'ID', type: 'INT', fieldType: 'int', label: '编号', isPrimaryKey: true }],
  }));
  const metadata = {
    id: 'fixture-db',
    name: '测试数据库',
    tables: tables
      .filter((t) => t.publishStatus !== 'N')
      .map((t) => ({ ...t, id: `meta-${t.tableName}` })),
  };
  const physical = {
    ...metadata,
    tables: [
      ...metadata.tables.map((t) => ({ ...t, id: `physical-${t.tableName}` })),
      {
        ...tables[0]!,
        id: 'physical-extra',
        tableName: 'PHYSICAL_ONLY',
        tableLabelName: '待同步物理表',
      },
    ],
  };
  const bundle: DatabaseSchemaBundle = {
    scannedAt: '2026-09-18T00:00:00Z',
    draft: { ...metadata, tables },
    metadata,
    physical,
    physicalDrift: {
      tables: [],
      matchedCount: 2,
      metadataMissingCount: 0,
      physicalOnlyCount: 1,
      driftedTableCount: 1,
      driftedColumnCount: 1,
    },
  };
  updateFixtureDrift(bundle);
  const document: DatabaseERDocument = {
    id: 'local-db',
    name: '库存管理系统（批量操作验收）',
    locodeResource: {
      applicationId: 'fixture-app',
      serviceId: 'fixture-db',
      moduleId: 'fixture-module',
      serviceName: '测试数据库',
    },
    nodes: tables.map((t) => ({
      id: `local-${t.tableName}`,
      type: 'table',
      position: t.position,
      data: {
        tableName: t.tableName,
        ...(t.tableLabelName ? { tableLabelName: t.tableLabelName } : {}),
        ...(t.groupIds ? { groupIds: t.groupIds } : {}),
        columns: t.columns,
      },
    })),
    groups: [
      { id: 'group-1', name: '出库申请', order: 1 },
      { id: 'group-2', name: '其他分组', order: 2 },
    ],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  };
  return { bundle, document };
}

export function updateFixtureDrift(bundle: DatabaseSchemaBundle) {
  bundle.physicalDrift.tables = bundle.physical.tables.map((physicalTable) => {
    const metadataTable = bundle.metadata.tables.find(
      (t) => t.tableName === physicalTable.tableName,
    );
    return {
      tableName: physicalTable.tableName,
      status: metadataTable ? 'matched' : 'physical_only',
      physicalTable,
      ...(metadataTable ? { metadataTable } : {}),
      columns: [],
      columnDriftCount: metadataTable ? 0 : 1,
    };
  });
}

export function erMultiBatchFixture() {
  const original = erBatchFixture();
  const byResource = Object.fromEntries(
    ['db-a', 'db-b'].map((resourceId, i) => {
      const draft = {
        ...original.bundle.draft.tables[0]!,
        id: `draft-${resourceId}`,
        resourceId,
        publishStatus: 'W' as const,
        groupIds: ['group-1'],
        position: { x: 60 + i * 420, y: 170 },
      };
      const metadata = { ...draft, id: `meta-${resourceId}` };
      const part: DatabaseSchemaBundle = {
        scannedAt: original.bundle.scannedAt,
        draft: { id: resourceId, name: resourceId, tables: [draft] },
        metadata: { id: resourceId, name: resourceId, tables: [metadata] },
        physical: {
          id: resourceId,
          name: resourceId,
          tables: [{ ...metadata, id: `physical-${resourceId}` }],
        },
        physicalDrift: { ...original.bundle.physicalDrift, tables: [] },
      };
      updateFixtureDrift(part);
      part.physicalDrift.tables = part.physicalDrift.tables.map((t) => ({ ...t, resourceId }));
      return [resourceId, part];
    }),
  );
  const parts = Object.values(byResource);
  const bundle: DatabaseSchemaBundle = {
    ...original.bundle,
    byResource,
    draft: { ...original.bundle.draft, tables: parts.flatMap((p) => p.draft.tables) },
    metadata: { ...original.bundle.metadata, tables: parts.flatMap((p) => p.metadata.tables) },
    physical: { ...original.bundle.physical, tables: parts.flatMap((p) => p.physical.tables) },
    physicalDrift: {
      ...original.bundle.physicalDrift,
      tables: parts.flatMap((p) => p.physicalDrift.tables),
    },
  };
  const document: DatabaseERDocument = {
    ...original.document,
    docId: 'remote-multi-design',
    resources: [
      { resourceId: 'db-a', resourceName: '数据库 A' },
      { resourceId: 'db-b', resourceName: '数据库 B' },
    ],
    nodes: bundle.draft.tables.map((t) => ({
      id: `node-${t.resourceId}`,
      type: 'table',
      position: t.position,
      data: {
        resourceId: t.resourceId!,
        tableName: t.tableName,
        columns: t.columns,
        draftTableId: t.id,
        metadataTableId: `meta-${t.resourceId}`,
        groupIds: ['group-1'],
      },
    })),
  };
  return { document, bundle };
}
