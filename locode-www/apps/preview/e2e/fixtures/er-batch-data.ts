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
    tableName: name!,
    tableLabelName: label!,
    publishStatus: status as 'N' | 'W' | 'S',
    groupId: groupId!,
    position: { x: 60 + index * 420, y: 170 },
    columns: [{ name: 'id', type: 'INT', fieldType: 'int', label: '编号', isPrimaryKey: true }],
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
        tableName: 'physical_only',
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
        ...(t.groupId ? { groupId: t.groupId } : {}),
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
