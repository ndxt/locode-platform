import { describe, expect, it } from 'vitest';
import {
  applyPullToDocument,
  applyPushToRemoteSnapshot,
  buildDisplayNodes,
  compareDatabaseSchemas,
  computePhysicalDrift,
  createMockRemoteSnapshot,
} from './compare';
import { canPublishTable, canSyncMetadata } from './compare-kind';
import {
  ALL_DATABASE_GROUP_ID,
  createEmptyDatabaseDocument,
  getVisibleDatabaseGraph,
} from './document';

function createCompareFixtureDocument() {
  return {
    ...createEmptyDatabaseDocument('fixture'),
    nodes: [
      {
        id: 'table-synced',
        type: 'table' as const,
        position: { x: 0, y: 0 },
        data: {
          tableName: 'SYNCED_TABLE',
          columns: [{ name: 'ID', type: 'INT', isPrimaryKey: true, notNull: true }],
        },
      },
      {
        id: 'table-different',
        type: 'table' as const,
        position: { x: 220, y: 0 },
        data: {
          tableName: 'DIFF_TABLE',
          columns: [
            { name: 'ID', type: 'INT', isPrimaryKey: true, notNull: true },
            { name: 'NAME', type: 'VARCHAR(64)' },
            { name: 'LOCAL_ONLY', type: 'VARCHAR(32)' },
          ],
        },
      },
      {
        id: 'table-local-only',
        type: 'table' as const,
        position: { x: 440, y: 0 },
        data: {
          tableName: 'LOCAL_ONLY_TABLE',
          columns: [{ name: 'ID', type: 'INT', isPrimaryKey: true }],
        },
      },
    ],
  };
}

function createCompareFixtureMetadataSnapshot() {
  return {
    id: 'metadata-fixture',
    name: 'metadata',
    tables: [
      {
        id: 'meta-synced',
        tableName: 'SYNCED_TABLE',
        position: { x: 0, y: 0 },
        columns: [{ name: 'ID', type: 'INT', isPrimaryKey: true, notNull: true }],
      },
      {
        id: 'meta-different',
        tableName: 'DIFF_TABLE',
        position: { x: 220, y: 0 },
        columns: [
          { name: 'ID', type: 'INT', isPrimaryKey: true, notNull: true },
          { name: 'NAME', type: 'VARCHAR(128)' },
          { name: 'REMOTE_EXTRA', type: 'VARCHAR(32)' },
        ],
      },
      {
        id: 'meta-remote-only',
        tableName: 'REMOTE_ONLY_TABLE',
        groupIds: ['remote-group'],
        position: { x: 1120, y: 520 },
        columns: [
          { name: 'ID', type: 'INT', isPrimaryKey: true, notNull: true },
          { name: 'TITLE', type: 'VARCHAR(120)' },
        ],
      },
    ],
  };
}

describe('database compare helpers', () => {
  it.each([
    ['tableLabelName', '器材领用'],
    ['tableComment', '数据库表说明'],
    ['deleteTagField', 'DELETED=1'],
    ['checkVersionField', 'VERSION'],
    ['fulltextSearch', 'T'],
    ['writeOptLog', 'T'],
  ])('marks table-only property changes as pending without physical drift: %s', (key, value) => {
    const table = {
      id: 'business-table',
      tableName: 'BUSINESS_TABLE',
      position: { x: 0, y: 0 },
      columns: [{ name: 'ID', type: 'BIGINT', isPrimaryKey: true }],
    };
    const metadata = { tables: [table] };
    const document = {
      ...createEmptyDatabaseDocument('table properties'),
      nodes: [
        {
          id: table.id,
          type: 'table' as const,
          position: table.position,
          data: { tableName: table.tableName, columns: table.columns, [key]: value },
        },
      ],
    };
    const physicalDrift = computePhysicalDrift(metadata, { tables: [table] });
    const compared = compareDatabaseSchemas(document, metadata, { physicalDrift });
    expect(compared.tables[0]?.compareKind).toBe('different');
    expect(compared.tables[0]?.columns[0]?.compareKind).toBe('synced');
    expect(physicalDrift.driftedTableCount).toBe(0);
    const published = { tables: [{ ...table, [key]: value }] };
    expect(
      compareDatabaseSchemas(document, published, { physicalDrift }).tables[0]?.compareKind,
    ).toBe('synced');
  });

  it('compares table properties on authoritative snapshots without including group membership or positions', () => {
    const table = {
      id: 'business-table',
      tableName: 'BUSINESS_TABLE',
      position: { x: 0, y: 0 },
      columns: [{ name: 'ID', type: 'BIGINT' }],
    };
    const document = { ...createEmptyDatabaseDocument('table properties'), nodes: [] };
    const metadata = { tables: [{ ...table, writeOptLog: 'F', groupIds: ['other'] }] };
    const physicalDrift = computePhysicalDrift(metadata, { tables: [table] });
    const draftSnapshot = {
      id: document.id,
      name: document.name,
      tables: [
        {
          ...table,
          writeOptLog: 'T',
          publishStatus: 'W' as const,
          groupIds: ['first', 'second'],
          position: { x: 300, y: 100 },
        },
      ],
    };
    expect(
      compareDatabaseSchemas(document, metadata, { draftSnapshot, physicalDrift }).tables[0]
        ?.compareKind,
    ).toBe('different');
    draftSnapshot.tables[0]!.writeOptLog = 'F';
    expect(
      compareDatabaseSchemas(document, metadata, { draftSnapshot, physicalDrift }).tables[0]
        ?.compareKind,
    ).toBe('synced');
  });

  it('keeps table comparisons synced when independently published relations differ from draft snapshots', () => {
    const table = {
      id: 'relation-parent',
      tableName: 'REL_PARENT',
      position: { x: 0, y: 0 },
      columns: [{ name: 'ID', type: 'BIGINT', isPrimaryKey: true }],
    };
    const document = createEmptyDatabaseDocument('independent relations');
    const relation = {
      relationId: 'published-details',
      relationName: 'DETAILS',
      parentTableId: table.id,
      childTableId: 'relation-child',
      relationDetail: { ID: 'PARENT_ID' },
    };
    const metadata = {
      tables: [{ ...table, orm: { relations: [relation] } }],
      relations: [relation],
    };
    const draftSnapshot = {
      id: document.id,
      name: document.name,
      tables: [{ ...table, publishStatus: 'S' as const, orm: { relations: [] } }],
    };
    const physicalDrift = computePhysicalDrift(metadata, { tables: [table] });
    const compared = compareDatabaseSchemas(document, metadata, { draftSnapshot, physicalDrift });
    expect(compared.tables[0]?.compareKind).toBe('synced');
    expect(compared.tables[0]?.publishStatus).toBe('S');
    expect(physicalDrift.driftedTableCount).toBe(0);
    expect(draftSnapshot.tables[0]?.orm.relations).toEqual([]);
    expect(metadata.relations).toEqual([relation]);
  });

  it.each([
    ["'升'", "U&'\\5347'", "'升'"],
    ["'O''Brien'", "U&'O''Brien'", "'O''Brien'"],
    ["'C:\\files'", "U&'C:\\\\files'", "'C:\\files'"],
    [' 0 ', '0', ' 0'],
    [' CURRENT_TIMESTAMP ', 'CURRENT_TIMESTAMP', 'CURRENT_TIMESTAMP '],
  ])(
    'aligns draft, metadata and physical default semantics: %s',
    (draftValue, metadataValue, physicalValue) => {
      const table = {
        id: 'default-table',
        tableName: 'DEFAULT_TABLE',
        position: { x: 0, y: 0 },
        columns: [{ name: 'VALUE', type: 'VARCHAR(32)', defaultValue: metadataValue }],
      };
      const metadata = { tables: [table] };
      const physical = {
        tables: [{ ...table, columns: [{ ...table.columns[0]!, defaultValue: physicalValue }] }],
      };
      const document = {
        ...createEmptyDatabaseDocument('defaults'),
        nodes: [
          {
            id: table.id,
            type: 'table' as const,
            position: table.position,
            data: {
              tableName: table.tableName,
              columns: [{ ...table.columns[0]!, defaultValue: draftValue }],
            },
          },
        ],
      };
      const physicalDrift = computePhysicalDrift(metadata, physical);
      expect(physicalDrift.driftedColumnCount).toBe(0);
      const compared = compareDatabaseSchemas(document, metadata, { physicalDrift });
      expect(compared.tables[0]?.compareKind).toBe('synced');
      // Comparison must preserve the original SQL text used for DDL and editor input.
      expect(document.nodes[0]?.data.columns[0]?.defaultValue).toBe(draftValue);
      expect(metadata.tables[0]?.columns[0]?.defaultValue).toBe(metadataValue);
    },
  );

  it.each([
    [undefined, "''", 'generic', 'VARCHAR(32)', false],
    ["''", undefined, 'generic', 'VARCHAR(32)', false],
    ["'CURRENT_TIMESTAMP'", 'CURRENT_TIMESTAMP', 'generic', 'VARCHAR(32)', false],
    ["'CURRENT_TIMESTAMP'", 'CURRENT_TIMESTAMP', 'mysql', 'VARCHAR(32)', true],
    ["'x'", "'x'", 'mysql', 'VARCHAR(32)', false],
    ["'''x'''", "'x'", 'mysql', 'VARCHAR(32)', true],
    ["'U&''abc'''", "U&'abc'", 'mysql', 'VARCHAR(32)', true],
    ["'升'", '升', 'generic', 'VARCHAR(32)', false],
    ["'升'", '升', 'mysql', 'VARCHAR(32)', true],
    ["'  '", '  ', 'mysql', 'VARCHAR(32)', true],
    ["''", '', 'mysql', 'VARCHAR(32)', true],
    [undefined, '', 'mysql', 'VARCHAR(32)', false],
    ["'1.00'", '1', 'generic', 'DECIMAL(32, 2)', true],
    ['100000000000000000000.00', '1e20', 'generic', 'DECIMAL(32, 2)', true],
    ["'now()'", '(now())', 'mysql', 'VARCHAR(32)', false],
    ['null', 'NULL', 'h2', 'TIMESTAMP', true],
    [' NuLl ', 'NULL', 'h2', 'VARCHAR(32)', true],
    ["'null'", "'NULL'", 'h2', 'VARCHAR(32)', false],
    ["'null'", 'NULL', 'h2', 'VARCHAR(32)', false],
    [undefined, 'NULL', 'h2', 'TIMESTAMP', false],
    ["'NULL'", 'NULL', 'mysql', 'VARCHAR(32)', true],
    ["'null'", 'NULL', 'mysql', 'VARCHAR(32)', false],
    ['sysdate', 'CURRENT_TIMESTAMP', 'h2', 'TIMESTAMP', false],
  ] as const)(
    'compares SQL default kinds with dialect evidence: %s vs %s (%s)',
    (draftValue, metadataValue, databaseType, type, matches) => {
      const column = (defaultValue: string | undefined) => ({
        name: 'VALUE',
        type,
        ...(defaultValue !== undefined ? { defaultValue } : {}),
      });
      const table = {
        id: 'defaults',
        tableName: 'DEFAULTS',
        position: { x: 0, y: 0 },
        columns: [column(metadataValue)],
      };
      const document = {
        ...createEmptyDatabaseDocument('defaults'),
        databaseType,
        nodes: [
          {
            id: table.id,
            type: 'table' as const,
            position: table.position,
            data: { tableName: table.tableName, columns: [column(draftValue)] },
          },
        ],
      };
      const metadata = { id: 'defaults', name: 'defaults', databaseType, tables: [table] };
      const compared = compareDatabaseSchemas(document, metadata);
      expect(compared.tables[0]?.status).toBe(matches ? 'synced' : 'different');
      if (!matches) expect(compared.tables[0]?.columns[0]?.changedFields).toContain('defaultValue');
      const physicalDrift = computePhysicalDrift(
        {
          ...metadata,
          tables: [
            { ...table, columns: [column(databaseType === 'mysql' ? metadataValue : draftValue)] },
          ],
        },
        { databaseType, tables: [table] },
      );
      // The numeric and quoted comparisons are shared; MySQL's bare empty/whitespace text is retained.
      expect(physicalDrift.driftedColumnCount).toBe(databaseType === 'mysql' || matches ? 0 : 1);
      expect(document.nodes[0]?.data.columns[0]?.defaultValue).toBe(draftValue);
    },
  );

  it('reports additive index and view-only changes while preserving physical omissions and unknown baselines', () => {
    const table = {
      id: 'view',
      tableName: 'REPORT_VIEW',
      tableType: 'V',
      position: { x: 0, y: 0 },
      columns: [{ name: 'ID', type: 'BIGINT' }],
    };
    const document = {
      ...createEmptyDatabaseDocument('reports'),
      nodes: [
        {
          id: table.id,
          type: 'table' as const,
          position: table.position,
          data: { tableName: table.tableName, columns: table.columns },
        },
      ],
    };
    const existingIndex = { indexName: 'IDX_ID', indexType: 'NORMAL', indexFields: ['ID'] };
    const physical = { ...table, indexes: [existingIndex], viewSql: 'select ID from SOURCE' };
    const metadata = { id: 'db', name: 'db', tables: [table] };
    const physicalDrift = computePhysicalDrift(metadata, { tables: [physical] });
    const compare = (
      indexes: (typeof existingIndex)[] | undefined,
      viewSql?: string,
      drift = physicalDrift,
    ) =>
      compareDatabaseSchemas(document, metadata, {
        physicalDrift: drift,
        draftSnapshot: {
          id: 'db',
          name: 'db',
          tables: [
            {
              ...table,
              ...(indexes ? { indexes } : {}),
              ...(viewSql !== undefined ? { viewSql } : {}),
              publishStatus: 'W',
            },
          ],
        },
      });
    expect(compare([], ' select ID from SOURCE; ').tables[0]?.status).toBe('synced');
    expect(
      compare(
        [
          {
            ...existingIndex,
            indexName: 'idx_id',
            indexFields: ['id'],
            indexComment: '仅草稿说明',
          },
        ],
        'select ID from SOURCE',
      ).tables[0]?.status,
    ).toBe('synced');
    const added = compare([{ ...existingIndex, indexName: 'IDX_NEW' }]);
    expect(added.tables[0]?.changedFields).toEqual(['indexes']);
    expect(added.tables[0]?.columns.every((column) => column.status === 'synced')).toBe(true);
    expect(added.tables[0]?.compareKind).toBe('different');
    expect(added.pushPreview).toContain('[发布] REPORT_VIEW 修改索引定义');
    expect(compare([{ ...existingIndex, indexType: 'UNIQUE' }]).tables[0]?.changedFields).toEqual([
      'indexes',
    ]);
    const view = compare(undefined, 'select ID from OTHER');
    expect(view.tables[0]?.changedFields).toEqual(['viewSql']);
    expect(view.pushPreview).toContain('[发布] REPORT_VIEW 修改视图 SQL');
    const unknown = computePhysicalDrift(metadata, { tables: [table] });
    expect(
      compare([{ ...existingIndex, indexName: 'IDX_NEW' }], 'select ID from OTHER', unknown)
        .tables[0]?.changedFields,
    ).toBeUndefined();
  });

  it('keeps actual default changes and expression case visible in both comparison paths', () => {
    const table = {
      id: 'default-table',
      tableName: 'DEFAULT_TABLE',
      position: { x: 0, y: 0 },
      columns: [{ name: 'VALUE', type: 'VARCHAR(32)', defaultValue: "'升'" }],
    };
    const metadata = { tables: [table] };
    const physical = {
      tables: [{ ...table, columns: [{ ...table.columns[0]!, defaultValue: "U&'\\964d'" }] }],
    };
    const physicalDrift = computePhysicalDrift(metadata, physical);
    expect(physicalDrift.driftedColumnCount).toBe(1);
    const document = {
      ...createEmptyDatabaseDocument('defaults'),
      nodes: [
        {
          id: table.id,
          type: 'table' as const,
          position: table.position,
          data: {
            tableName: table.tableName,
            columns: [{ ...table.columns[0]!, defaultValue: "'降'" }],
          },
        },
      ],
    };
    expect(compareDatabaseSchemas(document, metadata).tables[0]?.compareKind).toBe('different');
    expect(
      computePhysicalDrift(
        {
          tables: [
            { ...table, columns: [{ ...table.columns[0]!, defaultValue: 'CURRENT_TIMESTAMP' }] },
          ],
        },
        {
          tables: [
            { ...table, columns: [{ ...table.columns[0]!, defaultValue: 'current_timestamp' }] },
          ],
        },
      ).driftedColumnCount,
    ).toBe(1);
  });

  it('builds mock compare result with all schema states', () => {
    const document = createCompareFixtureDocument();
    const compareResult = compareDatabaseSchemas(document, createCompareFixtureMetadataSnapshot());

    expect(compareResult.tables.some((table) => table.status === 'synced')).toBe(true);
    expect(compareResult.tables.some((table) => table.status === 'metadata_only')).toBe(true);
    expect(compareResult.tables.some((table) => table.status === 'physical_only')).toBe(true);
    expect(compareResult.tables.some((table) => table.status === 'different')).toBe(true);
  });

  it('projects remote only tables into display nodes', () => {
    const document = createCompareFixtureDocument();
    const compareResult = compareDatabaseSchemas(document, createCompareFixtureMetadataSnapshot());
    const displayNodes = buildDisplayNodes(document, compareResult);

    expect(
      displayNodes.some(
        (node) =>
          node.data.tableName === 'REMOTE_ONLY_TABLE' &&
          node.data.schemaStatus === 'metadata_only' &&
          node.data.displayStatus === 'out_of_sync' &&
          node.data.compareKind === 'metadata_only',
      ),
    ).toBe(true);
  });

  it('uses cached snapshot positions for remote only projections', () => {
    const document = createCompareFixtureDocument();
    const compareResult = compareDatabaseSchemas(document, createCompareFixtureMetadataSnapshot());
    const displayNodes = buildDisplayNodes(document, compareResult);
    const remoteLocation = displayNodes.find((node) => node.data.tableName === 'REMOTE_ONLY_TABLE');

    expect(remoteLocation).toBeDefined();
    expect(remoteLocation?.position).toEqual({
      x: 1120,
      y: 520,
    });
  });

  it('keeps physical-only tables out of main display while preserving physical drift diagnostics', () => {
    const document = createEmptyDatabaseDocument('demo');
    const metadataSnapshot = {
      id: 'metadata',
      name: 'metadata',
      tables: [
        {
          id: 'metadata-users',
          tableName: 'USERS',
          position: { x: 80, y: 120 },
          columns: [{ name: 'ID', type: 'BIGINT', isPrimaryKey: true }],
        },
        {
          id: 'metadata-customer',
          tableName: 'CUSTOMER',
          position: { x: 320, y: 120 },
          columns: [{ name: 'NAME', type: 'VARCHAR(64)' }],
        },
      ],
    };
    const physicalSnapshot = {
      id: 'physical',
      name: 'physical',
      tables: [
        {
          id: 'physical-users',
          tableName: 'USERS',
          position: { x: 180, y: 220 },
          columns: [{ name: 'ID', type: 'BIGINT', isPrimaryKey: true }],
        },
        {
          id: 'physical-customer',
          tableName: 'CUSTOMER',
          position: { x: 420, y: 220 },
          columns: [{ name: 'NAME', type: 'VARCHAR(128)' }],
        },
        {
          id: 'physical-log',
          tableName: 'AI_LOG',
          position: { x: 640, y: 220 },
          columns: [{ name: 'ID', type: 'BIGINT' }],
        },
      ],
    };
    const draftSnapshot = {
      id: 'draft',
      name: 'draft',
      tables: [
        {
          id: 'draft-users',
          tableName: 'USERS',
          position: { x: 80, y: 120 },
          columns: [{ name: 'ID', type: 'BIGINT', isPrimaryKey: true }],
        },
        {
          id: 'draft-customer',
          tableName: 'CUSTOMER',
          position: { x: 320, y: 120 },
          columns: [{ name: 'NAME', type: 'VARCHAR(128)' }],
        },
      ],
    };
    const physicalDrift = computePhysicalDrift(metadataSnapshot, physicalSnapshot);
    const compareResult = compareDatabaseSchemas(document, metadataSnapshot, {
      draftSnapshot,
      physicalDrift,
      scannedAt: '2026-05-20T00:00:00.000Z',
    });
    const displayNodes = buildDisplayNodes(document, compareResult);
    const usersNode = displayNodes.find((node) => node.data.tableName === 'USERS');
    const customerNode = displayNodes.find((node) => node.data.tableName === 'CUSTOMER');
    const aiLogNode = displayNodes.find((node) => node.data.tableName === 'AI_LOG');

    expect(usersNode?.data).toMatchObject({
      schemaStatus: 'synced',
      projectionSource: 'metadata',
      isRemoteProjection: true,
    });
    expect(usersNode?.position).toEqual({ x: 80, y: 120 });
    expect(customerNode?.data).toMatchObject({
      schemaStatus: 'different',
      projectionSource: 'metadata',
      isRemoteProjection: true,
    });
    expect(customerNode?.position).toEqual({ x: 320, y: 120 });
    expect(aiLogNode).toBeUndefined();
    expect(compareResult.physicalDrift.physicalOnlyCount).toBe(1);
    expect(compareResult.pushPreview.some((line) => line.includes('AI_LOG'))).toBe(false);
  });

  it('diagnoses existing physical-only references without creating metadata identities', () => {
    const syncedNode = createCompareFixtureDocument().nodes[0]!;
    const physicalOnlyNode = {
      id: 'canvas-apply-userinfo',
      type: 'table' as const,
      position: { x: 220, y: 160 },
      data: {
        tableName: 'Apply_UserInfo',
        columns: [{ name: 'ID', type: 'INT', isPrimaryKey: true, notNull: true }],
      },
    };
    const document = {
      ...createEmptyDatabaseDocument('physical-canvas'),
      nodes: [syncedNode, physicalOnlyNode],
    };
    const metadataSnapshot = {
      id: 'metadata',
      name: 'metadata',
      tables: [{ id: 'metadata-synced', position: syncedNode.position, ...syncedNode.data }],
    };
    const draftSnapshot = {
      id: 'draft',
      name: 'draft',
      tables: [{ id: 'draft-synced', position: syncedNode.position, ...syncedNode.data }],
    };
    const physicalSnapshot = {
      id: 'physical',
      name: 'physical',
      tables: document.nodes.map((node) => ({
        id: `physical-${node.id}`,
        position: node.position,
        ...node.data,
        tableName: node.data.tableName.toUpperCase(),
      })),
    };
    const compareResult = compareDatabaseSchemas(document, metadataSnapshot, {
      draftSnapshot,
      physicalDrift: computePhysicalDrift(metadataSnapshot, physicalSnapshot),
    });
    const originalDocument = structuredClone(document);
    const originalComparison = structuredClone(compareResult);
    const displayNodes = buildDisplayNodes(document, compareResult);
    const physicalOnlyDisplay = displayNodes.find((node) => node.id === physicalOnlyNode.id)!;

    expect(displayNodes).toHaveLength(2);
    expect(physicalOnlyDisplay.position).toEqual(physicalOnlyNode.position);
    expect(physicalOnlyDisplay.data).toMatchObject({
      tableName: 'Apply_UserInfo',
      schemaStatus: 'physical_only',
      displayStatus: 'out_of_sync',
      compareKind: 'physical_only',
      statusOrigin: 'physical',
      physicalDriftStatus: 'physical_only',
      columns: [
        {
          name: 'ID',
          schemaStatus: 'physical_only',
          displayStatus: 'out_of_sync',
          compareKind: 'physical_only',
        },
      ],
    });
    expect(physicalOnlyDisplay.data.isRemoteProjection).toBeUndefined();
    expect(physicalOnlyDisplay.data.columns[0]?.isProjected).toBeUndefined();
    expect(physicalOnlyDisplay.data).not.toHaveProperty('tableId');
    expect(canSyncMetadata(physicalOnlyDisplay.data.physicalDriftStatus)).toBe(true);
    expect(canPublishTable(physicalOnlyDisplay.data.compareKind, 'N')).toBe(false);
    expect(displayNodes.find((node) => node.id === syncedNode.id)?.data).toMatchObject({
      schemaStatus: 'synced',
      displayStatus: 'synced',
      compareKind: 'synced',
      statusOrigin: 'both',
    });
    expect(compareResult.tables.map((table) => table.tableName)).toEqual([
      'SYNCED_TABLE',
      'APPLY_USERINFO',
    ]);
    expect(compareResult.tables[1]).toMatchObject({
      structureStatus: 'physical_only',
      hasDraftTable: false,
    });
    expect(compareResult.tables[1]?.metadataTableId).toBeUndefined();
    expect(compareResult).toEqual(originalComparison);
    expect(document).toEqual(originalDocument);
  });

  it('preserves local canvas display when no completed comparison exists', () => {
    const document = createCompareFixtureDocument();
    const displayNodes = buildDisplayNodes(document, undefined);

    expect(displayNodes.map((node) => node.id)).toEqual(document.nodes.map((node) => node.id));
    for (const node of displayNodes) {
      expect(node.data).toMatchObject({
        schemaStatus: 'synced',
        displayStatus: 'synced',
        compareKind: 'synced',
      });
      expect(node.data.structureStatus).toBe('unverified');
      expect(node.data.physicalDriftStatus).toBe('unknown');
    }
  });

  it('preserves draft comparison and preview while exposing physical drift as the main structure status', () => {
    const document = {
      ...createEmptyDatabaseDocument('demo'),
      nodes: [
        {
          id: 'users-node',
          type: 'table' as const,
          position: { x: 80, y: 120 },
          data: {
            tableName: 'users',
            columns: [
              { name: 'id', type: 'VARCHAR', isPrimaryKey: true, notNull: true },
              { name: 'login_name', type: 'VARCHAR', notNull: true },
              { name: 'legacy_code', type: 'VARCHAR' },
            ],
          },
        },
      ],
    };
    const draftSnapshot = {
      id: 'draft',
      name: 'draft',
      tables: [
        {
          id: 'draft-users',
          tableName: 'users',
          position: { x: 80, y: 120 },
          columns: [
            { name: 'id', type: 'VARCHAR', isPrimaryKey: true, notNull: true },
            { name: 'login_name', type: 'VARCHAR', notNull: true },
            { name: 'legacy_code', type: 'VARCHAR' },
          ],
        },
      ],
    };
    const metadataSnapshot = {
      id: 'metadata',
      name: 'metadata',
      tables: [
        {
          id: 'metadata-users',
          tableName: 'users',
          position: { x: 80, y: 120 },
          columns: [
            { name: 'id', type: 'VARCHAR', isPrimaryKey: true, notNull: true },
            { name: 'login_name', type: 'VARCHAR', notNull: true },
            { name: 'legacy_code', type: 'VARCHAR' },
          ],
        },
      ],
    };
    const physicalSnapshot = {
      id: 'physical',
      name: 'physical',
      tables: [
        {
          id: 'physical-users',
          tableName: 'users',
          position: { x: 80, y: 120 },
          columns: [
            { name: 'id', type: 'VARCHAR(100)', isPrimaryKey: true, notNull: true },
            { name: 'login_name', type: 'TEXT', notNull: true },
            { name: 'new_not_exist', type: 'VARCHAR' },
          ],
        },
      ],
    };

    const physicalDrift = computePhysicalDrift(metadataSnapshot, physicalSnapshot);
    const compareResult = compareDatabaseSchemas(document, metadataSnapshot, {
      draftSnapshot,
      physicalDrift,
    });
    const usersTable = compareResult.tables.find((table) => table.tableName === 'users');
    const displayNode = buildDisplayNodes(document, compareResult).find(
      (node) => node.data.tableName === 'users',
    );

    expect(physicalDrift.driftedColumnCount).toBeGreaterThan(0);
    expect(usersTable?.status).toBe('synced');
    expect(usersTable?.structureStatus).toBe('db_meta_different');
    expect(usersTable?.columns.map((column) => `${column.columnName}:${column.status}`)).toEqual([
      'id:synced',
      'login_name:synced',
      'legacy_code:synced',
    ]);
    expect(compareResult.pushPreview).toEqual([]);
    expect(displayNode?.data.schemaStatus).toBe('synced');
    expect(displayNode?.data.columns.find((column) => column.name === 'LOGIN_NAME')?.type).toBe(
      'VARCHAR',
    );
    expect(displayNode?.data.columns.find((column) => column.name === 'NEW_NOT_EXIST')).toBe(
      undefined,
    );
    expect(displayNode?.data.columns.find((column) => column.name === 'LEGACY_CODE')).toMatchObject(
      {
        type: 'VARCHAR',
        schemaStatus: 'synced',
        displayStatus: 'synced',
      },
    );
  });

  it('keeps VARCHAR(1) and CHAR physical definitions distinct', () => {
    const document = {
      ...createEmptyDatabaseDocument('demo'),
      nodes: [
        {
          id: 'users-node',
          type: 'table' as const,
          position: { x: 80, y: 120 },
          data: {
            tableName: 'USERS',
            columns: [{ name: 'STATUS', type: 'VARCHAR(1)' }],
          },
        },
      ],
    };
    const metadataSnapshot = {
      id: 'metadata',
      name: 'metadata',
      tables: [
        {
          id: 'metadata-users',
          tableName: 'USERS',
          position: { x: 80, y: 120 },
          columns: [{ name: 'STATUS', type: 'CHAR' }],
        },
      ],
    };
    const physicalSnapshot = {
      id: 'physical',
      name: 'physical',
      tables: [
        {
          id: 'physical-users',
          tableName: 'USERS',
          position: { x: 80, y: 120 },
          columns: [{ name: 'STATUS', type: 'VARCHAR(1)' }],
        },
      ],
    };
    const draftSnapshot = {
      id: 'draft',
      name: 'draft',
      tables: [
        {
          id: 'draft-users',
          tableName: 'USERS',
          position: { x: 80, y: 120 },
          columns: [{ name: 'STATUS', type: 'VARCHAR(1)' }],
        },
      ],
    };

    const physicalDrift = computePhysicalDrift(metadataSnapshot, physicalSnapshot);
    const compareResult = compareDatabaseSchemas(document, metadataSnapshot, {
      draftSnapshot,
      physicalDrift,
    });
    const usersTable = compareResult.tables.find((table) => table.tableName === 'USERS');

    expect(physicalDrift).toMatchObject({
      driftedTableCount: 1,
      driftedColumnCount: 1,
    });
    expect(usersTable).toMatchObject({
      status: 'different',
    });
    expect(usersTable?.physicalDriftStatus).toBe('different');
    expect(usersTable?.structureStatus).toBe('db_meta_different');
    expect(usersTable?.columns[0]).toMatchObject({
      columnName: 'STATUS',
      status: 'different',
    });
  });

  it('formats database column types with type-specific length rules', () => {
    const tableColumns = [
      { name: 'USER_CODE', type: 'BIGINT', length: 19 },
      { name: 'STATUS', type: 'CHAR', length: 1 },
      { name: 'CODE', type: 'CHAR', length: 8 },
      { name: 'NAME', type: 'VARCHAR', length: 100 },
      { name: 'CREATED_AT', type: 'DATETIME', length: 19 },
      { name: 'AMOUNT', type: 'DECIMAL', length: 18, scale: 2 },
    ];
    const document = {
      ...createEmptyDatabaseDocument('demo'),
      nodes: [
        {
          id: 'users-node',
          type: 'table' as const,
          position: { x: 80, y: 120 },
          data: {
            tableName: 'USERS',
            columns: tableColumns,
          },
        },
      ],
    };
    const metadataSnapshot = {
      id: 'metadata',
      name: 'metadata',
      tables: [
        {
          id: 'metadata-users',
          tableName: 'USERS',
          position: { x: 80, y: 120 },
          columns: tableColumns,
        },
      ],
    };
    const physicalSnapshot = {
      id: 'physical',
      name: 'physical',
      tables: [
        {
          id: 'physical-users',
          tableName: 'USERS',
          position: { x: 80, y: 120 },
          columns: tableColumns,
        },
      ],
    };
    const draftSnapshot = {
      id: 'draft',
      name: 'draft',
      tables: [
        {
          id: 'draft-users',
          tableName: 'USERS',
          position: { x: 80, y: 120 },
          columns: tableColumns,
        },
      ],
    };

    const compareResult = compareDatabaseSchemas(document, metadataSnapshot, {
      draftSnapshot,
      physicalDrift: computePhysicalDrift(metadataSnapshot, physicalSnapshot),
    });
    const displayNode = buildDisplayNodes(document, compareResult).find(
      (node) => node.data.tableName === 'USERS',
    );
    const typesByName = new Map(
      displayNode?.data.columns.map((column) => [column.name, column.type]) ?? [],
    );

    expect(typesByName.get('USER_CODE')).toBe('BIGINT');
    expect(typesByName.get('STATUS')).toBe('CHAR');
    expect(typesByName.get('CODE')).toBe('CHAR(8)');
    expect(typesByName.get('NAME')).toBe('VARCHAR(100)');
    expect(typesByName.get('CREATED_AT')).toBe('DATETIME');
    expect(typesByName.get('AMOUNT')).toBe('DECIMAL(18,2)');
  });

  it.each([
    ['h2', 'NUMBER', 0, -127, 24, 0, 'synced'],
    ['h2', 'decimal', 0, -127, 24, 0, 'synced'],
    ['h2', 'DECIMAL(24,0)', undefined, undefined, 24, 0, 'synced'],
    ['h2', 'DECIMAL(24,-2)', undefined, undefined, 24, 0, 'synced'],
    ['h2', 'decimal', 24, 2, 24, 0, 'different'],
    ['oracle', 'NUMBER', 24, -2, 24, 0, 'different'],
    ['oracle', 'decimal', 24, -2, 24, -2, 'synced'],
    ['postgresql', 'decimal', 24, -2, 24, 0, 'different'],
  ] as const)(
    'compares %s numeric type %s(%s,%s) using target DDL semantics',
    (databaseType, type, length, scale, targetLength, targetScale, status) => {
      const column = { name: 'AMOUNT', type, length, scale, fieldType: 'decimal' };
      const table = {
        id: 'draft',
        tableName: 'NUMERIC_TABLE',
        position: { x: 0, y: 0 },
        columns: [column],
      };
      const document = {
        ...createEmptyDatabaseDocument('numeric-comparison'),
        databaseType,
        nodes: [{ id: 'table', type: 'table' as const, position: table.position, data: table }],
      };
      const metadata = {
        id: 'metadata',
        name: 'metadata',
        databaseType,
        tables: [
          {
            ...table,
            id: 'meta',
            columns: [{ ...column, type: 'DECIMAL', length: targetLength, scale: targetScale }],
          },
        ],
      };
      const result = compareDatabaseSchemas(document, metadata, {
        draftSnapshot: { id: 'draft', name: 'draft', databaseType, tables: [table] },
        physicalDrift: computePhysicalDrift(metadata, metadata),
      });
      expect(result.tables[0]?.columns[0]?.status).toBe(status);
      expect(column.scale).toBe(scale);
    },
  );

  it('does not mark draft metadata columns different only because metadata decimal precision is missing', () => {
    const document = {
      ...createEmptyDatabaseDocument('demo'),
      nodes: [
        {
          id: 'warehouse-node',
          type: 'table' as const,
          position: { x: 80, y: 120 },
          data: {
            tableName: 'OIL_WAREHOUSE',
            columns: [
              { name: 'area_size', type: 'DECIMAL', length: 24, scale: 0, fieldType: 'decimal' },
            ],
          },
        },
      ],
    };
    const metadataSnapshot = {
      id: 'metadata',
      name: 'metadata',
      tables: [
        {
          id: 'metadata-warehouse',
          tableName: 'OIL_WAREHOUSE',
          position: { x: 80, y: 120 },
          columns: [{ name: 'area_size', type: 'DECIMAL', scale: 0, fieldType: 'decimal' }],
        },
      ],
    };
    const draftSnapshot = {
      id: 'draft',
      name: 'draft',
      tables: [
        {
          id: 'draft-warehouse',
          tableName: 'OIL_WAREHOUSE',
          position: { x: 80, y: 120 },
          columns: [
            { name: 'area_size', type: 'DECIMAL', length: 24, scale: 0, fieldType: 'decimal' },
          ],
        },
      ],
    };

    const compareResult = compareDatabaseSchemas(document, metadataSnapshot, {
      draftSnapshot,
      physicalDrift: computePhysicalDrift(metadataSnapshot, metadataSnapshot),
    });

    expect(compareResult.tables[0]).toMatchObject({
      tableName: 'OIL_WAREHOUSE',
      status: 'synced',
    });
    expect(compareResult.tables[0]?.columns[0]).toMatchObject({
      columnName: 'area_size',
      status: 'synced',
    });
  });

  it('keeps draft metadata decimal columns different when metadata reports another precision', () => {
    const document = {
      ...createEmptyDatabaseDocument('demo'),
      nodes: [
        {
          id: 'warehouse-node',
          type: 'table' as const,
          position: { x: 80, y: 120 },
          data: {
            tableName: 'OIL_WAREHOUSE',
            columns: [
              { name: 'area_size', type: 'DECIMAL', length: 24, scale: 0, fieldType: 'decimal' },
            ],
          },
        },
      ],
    };
    const metadataSnapshot = {
      id: 'metadata',
      name: 'metadata',
      tables: [
        {
          id: 'metadata-warehouse',
          tableName: 'OIL_WAREHOUSE',
          position: { x: 80, y: 120 },
          columns: [
            { name: 'area_size', type: 'DECIMAL', length: 12, scale: 2, fieldType: 'decimal' },
          ],
        },
      ],
    };
    const draftSnapshot = {
      id: 'draft',
      name: 'draft',
      tables: [
        {
          id: 'draft-warehouse',
          tableName: 'OIL_WAREHOUSE',
          position: { x: 80, y: 120 },
          columns: [
            { name: 'area_size', type: 'DECIMAL', length: 24, scale: 0, fieldType: 'decimal' },
          ],
        },
      ],
    };

    const compareResult = compareDatabaseSchemas(document, metadataSnapshot, {
      draftSnapshot,
      physicalDrift: computePhysicalDrift(metadataSnapshot, metadataSnapshot),
    });

    expect(compareResult.tables[0]).toMatchObject({
      tableName: 'OIL_WAREHOUSE',
      status: 'different',
    });
    expect(compareResult.tables[0]?.columns[0]).toMatchObject({
      columnName: 'area_size',
      status: 'different',
      changedFields: ['length', 'scale'],
    });
  });

  it('treats semantic integer draft metadata columns as equivalent across TINYINT database mapping', () => {
    const document = {
      ...createEmptyDatabaseDocument('demo'),
      nodes: [
        {
          id: 'warehouse-node',
          type: 'table' as const,
          position: { x: 80, y: 120 },
          data: {
            tableName: 'OIL_WAREHOUSE',
            columns: [{ name: 'status', type: 'TINYINT', length: 3, fieldType: 'integer' }],
          },
        },
      ],
    };
    const metadataSnapshot = {
      id: 'metadata',
      name: 'metadata',
      tables: [
        {
          id: 'metadata-warehouse',
          tableName: 'OIL_WAREHOUSE',
          position: { x: 80, y: 120 },
          columns: [{ name: 'status', type: 'INT', length: 3, fieldType: 'integer' }],
        },
      ],
    };
    const draftSnapshot = {
      id: 'draft',
      name: 'draft',
      tables: [
        {
          id: 'draft-warehouse',
          tableName: 'OIL_WAREHOUSE',
          position: { x: 80, y: 120 },
          columns: [{ name: 'status', type: 'TINYINT', length: 3, fieldType: 'integer' }],
        },
      ],
    };

    const compareResult = compareDatabaseSchemas(document, metadataSnapshot, {
      draftSnapshot,
      physicalDrift: computePhysicalDrift(metadataSnapshot, metadataSnapshot),
    });

    expect(compareResult.tables[0]).toMatchObject({
      tableName: 'OIL_WAREHOUSE',
      status: 'synced',
    });
    expect(compareResult.tables[0]?.columns[0]).toMatchObject({
      columnName: 'status',
      status: 'synced',
    });
  });

  it('uses fieldType labels for draft and metadata columns without physical-only overlays', () => {
    const document = {
      ...createEmptyDatabaseDocument('demo'),
      nodes: [
        {
          id: 'users-node',
          type: 'table' as const,
          position: { x: 80, y: 120 },
          data: {
            tableName: 'USERS',
            columns: [
              { name: 'USER_CODE', type: 'BIGINT', length: 19, fieldType: 'long' },
              { name: 'META_ONLY', type: 'VARCHAR', length: 64, fieldType: 'string' },
            ],
          },
        },
      ],
    };
    const metadataSnapshot = {
      id: 'metadata',
      name: 'metadata',
      tables: [
        {
          id: 'metadata-users',
          tableName: 'USERS',
          position: { x: 80, y: 120 },
          columns: [
            {
              name: 'USER_CODE',
              type: 'VARCHAR',
              length: 100,
              fieldType: 'string',
              propertyName: 'userCodeFromMeta',
            },
            {
              name: 'META_ONLY',
              type: 'VARCHAR',
              length: 64,
              fieldType: 'string',
              propertyName: 'metaOnly',
            },
          ],
        },
      ],
    };
    const draftSnapshot = {
      id: 'draft',
      name: 'draft',
      tables: [
        {
          id: 'draft-users',
          tableName: 'USERS',
          position: { x: 80, y: 120 },
          columns: [
            {
              name: 'USER_CODE',
              type: 'BIGINT',
              length: 19,
              fieldType: 'long',
              propertyName: 'userCode',
            },
          ],
        },
      ],
    };
    const physicalSnapshot = {
      id: 'physical',
      name: 'physical',
      tables: [
        {
          id: 'physical-users',
          tableName: 'USERS',
          position: { x: 80, y: 120 },
          columns: [
            { name: 'USER_CODE', type: 'BIGINT' },
            { name: 'PHYSICAL_ONLY', type: 'VARCHAR', length: 100 },
          ],
        },
      ],
    };

    const compareResult = compareDatabaseSchemas(document, metadataSnapshot, {
      draftSnapshot,
      physicalDrift: computePhysicalDrift(metadataSnapshot, physicalSnapshot),
    });
    const displayNode = buildDisplayNodes(document, compareResult, {
      fieldTypeLabels: {
        long: '长整型',
        string: '字符串',
      },
    }).find((node) => node.data.tableName === 'USERS');
    const typesByName = new Map(
      displayNode?.data.columns.map((column) => [column.name, column.type]) ?? [],
    );

    expect(typesByName.get('USER_CODE')).toBe('长整型');
    expect(typesByName.get('META_ONLY')).toBe('字符串(64)');
    expect(typesByName.get('PHYSICAL_ONLY')).toBeUndefined();
    expect(displayNode?.data.columns.find((column) => column.name === 'USER_CODE')).toMatchObject({
      name: 'USER_CODE',
      displayName: 'userCode',
    });
    expect(displayNode?.data.columns.find((column) => column.name === 'META_ONLY')).toMatchObject({
      name: 'META_ONLY',
      displayName: 'metaOnly',
    });
  });

  it('compares meaningful varchar length but ignores integer display width', () => {
    const metadataSnapshot = {
      id: 'metadata',
      name: 'metadata',
      tables: [
        {
          id: 'metadata-users',
          tableName: 'USERS',
          position: { x: 80, y: 120 },
          columns: [
            { name: 'USER_CODE', type: 'BIGINT', length: 19 },
            { name: 'USER_NAME', type: 'VARCHAR', length: 100 },
          ],
        },
      ],
    };
    const physicalSnapshot = {
      id: 'physical',
      name: 'physical',
      tables: [
        {
          id: 'physical-users',
          tableName: 'USERS',
          position: { x: 80, y: 120 },
          columns: [
            { name: 'USER_CODE', type: 'BIGINT', length: 20 },
            { name: 'USER_NAME', type: 'VARCHAR', length: 50 },
          ],
        },
      ],
    };

    const physicalDrift = computePhysicalDrift(metadataSnapshot, physicalSnapshot);
    const usersDrift = physicalDrift.tables.find((table) => table.tableName === 'USERS');

    expect(usersDrift?.columns.find((column) => column.columnName === 'USER_CODE')?.status).toBe(
      'matched',
    );
    expect(usersDrift?.columns.find((column) => column.columnName === 'USER_NAME')?.status).toBe(
      'different',
    );
    expect(physicalDrift.driftedColumnCount).toBe(1);
  });

  it('treats draft varchar length and metadata varchar type name as equivalent', () => {
    const document = {
      ...createEmptyDatabaseDocument('demo'),
      nodes: [
        {
          id: 'meta-new-node',
          type: 'table' as const,
          position: { x: 80, y: 120 },
          data: {
            tableName: 'META_NEW',
            columns: [
              { name: 'ID', type: 'VARCHAR(32)', isPrimaryKey: true, notNull: true },
              { name: 'NAME', type: 'VARCHAR(32)', notNull: true },
            ],
          },
        },
      ],
    };
    const metadataSnapshot = {
      id: 'metadata',
      name: 'metadata',
      tables: [
        {
          id: 'metadata-meta-new',
          tableName: 'META_NEW',
          position: { x: 80, y: 120 },
          columns: [
            { name: 'ID', type: 'varchar', isPrimaryKey: true, notNull: true },
            { name: 'NAME', type: 'varchar', notNull: true },
          ],
        },
      ],
    };
    const draftSnapshot = {
      id: 'draft',
      name: 'draft',
      tables: [
        {
          id: 'draft-meta-new',
          tableName: 'META_NEW',
          position: { x: 80, y: 120 },
          columns: [
            { name: 'ID', type: 'VARCHAR(32)', isPrimaryKey: true, notNull: true },
            { name: 'NAME', type: 'VARCHAR(32)', notNull: true },
          ],
        },
      ],
    };

    const compareResult = compareDatabaseSchemas(document, metadataSnapshot, { draftSnapshot });
    const tableState = compareResult.tables.find((table) => table.tableName === 'META_NEW');

    expect(tableState).toMatchObject({
      status: 'synced',
      compareKind: 'synced',
    });
    expect(tableState?.columns.map((column) => column.status)).toEqual(['synced', 'synced']);
  });

  it('treats backend tableType Z as metadata table missing in physical database', () => {
    const document = {
      ...createEmptyDatabaseDocument('demo'),
      nodes: [
        {
          id: 'newtable-node',
          type: 'table' as const,
          position: { x: 80, y: 120 },
          data: {
            tableName: 'newtable',
            columns: [{ name: 'Column1', type: 'VARCHAR' }],
          },
        },
      ],
    };
    const metadataSnapshot = {
      id: 'metadata',
      name: 'metadata',
      tables: [
        {
          id: 'metadata-newtable',
          tableName: 'newtable',
          tableLabelName: '新的table',
          position: { x: 80, y: 120 },
          columns: [{ name: 'Column1', type: 'VARCHAR' }],
        },
      ],
    };
    const physicalSnapshot = {
      id: 'physical',
      name: 'physical',
      tables: [
        {
          id: 'physical-newtable',
          tableName: 'newtable',
          tableType: 'Z',
          position: { x: 80, y: 120 },
          columns: [],
        },
      ],
    };
    const draftSnapshot = {
      id: 'draft',
      name: 'draft',
      tables: [
        {
          id: 'draft-newtable',
          tableName: 'newtable',
          tableLabelName: '新的table',
          position: { x: 80, y: 120 },
          columns: [{ name: 'Column1', type: 'VARCHAR' }],
        },
      ],
    };

    const physicalDrift = computePhysicalDrift(metadataSnapshot, physicalSnapshot);
    const compareResult = compareDatabaseSchemas(document, metadataSnapshot, {
      draftSnapshot,
      physicalDrift,
    });
    const tableState = compareResult.tables.find((table) => table.tableName === 'newtable');
    const displayNode = buildDisplayNodes(document, compareResult).find(
      (node) => node.data.tableName === 'newtable',
    );

    expect(physicalDrift.tables[0]).toMatchObject({
      tableName: 'newtable',
      status: 'metadata_missing_in_physical',
    });
    expect(tableState).toMatchObject({
      status: 'synced',
      compareKind: 'synced',
    });
    expect(tableState?.physicalDriftStatus).toBe('metadata_missing_in_physical');
    expect(tableState?.structureStatus).toBe('db_missing');
    expect(displayNode?.data).toMatchObject({
      schemaStatus: 'synced',
      tableLabelName: '新的table',
    });
    expect(displayNode?.data.physicalDriftStatus).toBe('metadata_missing_in_physical');
    expect(displayNode?.data.structureStatus).toBe('db_missing');
    expect(displayNode?.data.columns[0]).toMatchObject({
      name: 'COLUMN1',
      type: 'VARCHAR',
      schemaStatus: 'synced',
    });
  });

  it('marks draft-only tables as local additions when physical and metadata are empty', () => {
    const document = {
      ...createEmptyDatabaseDocument('demo'),
      nodes: [
        {
          id: 'meta-new-node',
          type: 'table' as const,
          position: { x: 100, y: 120 },
          data: {
            tableName: 'META_NEW',
            columns: [
              { name: 'ID', type: 'VARCHAR(32)', isPrimaryKey: true, notNull: true },
              { name: 'NAME', type: 'VARCHAR(32)', notNull: true },
            ],
          },
        },
      ],
    };
    const metadataSnapshot = {
      id: 'metadata',
      name: 'metadata',
      tables: [],
    };
    const draftSnapshot = {
      id: 'draft',
      name: 'draft',
      tables: [
        {
          id: 'draft-meta-new',
          tableName: 'META_NEW',
          tableLabelName: '元数据新增表',
          position: { x: 100, y: 120 },
          columns: [
            { name: 'ID', type: 'VARCHAR(32)', isPrimaryKey: true, notNull: true },
            { name: 'NAME', type: 'VARCHAR(32)', notNull: true },
          ],
        },
      ],
    };

    const compareResult = compareDatabaseSchemas(document, metadataSnapshot, {
      draftSnapshot,
      physicalDrift: computePhysicalDrift(metadataSnapshot, { tables: [] }),
    });
    const tableState = compareResult.tables.find((table) => table.tableName === 'META_NEW');
    const displayNode = buildDisplayNodes(document, compareResult).find(
      (node) => node.data.tableName === 'META_NEW',
    );

    expect(tableState).toMatchObject({
      status: 'physical_only',
      displayStatus: 'local_only',
    });
    expect(tableState?.columns.every((column) => column.displayStatus === 'local_only')).toBe(true);
    expect(displayNode?.data).toMatchObject({
      schemaStatus: 'physical_only',
      displayStatus: 'local_only',
      tableLabelName: '元数据新增表',
    });
    expect(displayNode?.data.columns[0]).toMatchObject({
      name: 'ID',
      type: 'VARCHAR(32)',
      schemaStatus: 'physical_only',
      displayStatus: 'local_only',
    });
  });

  it('marks draft-only columns as additions and draft-missing existing columns as metadata-only', () => {
    const document = {
      ...createEmptyDatabaseDocument('demo'),
      nodes: [
        {
          id: 'users-node',
          type: 'table' as const,
          position: { x: 80, y: 120 },
          data: {
            tableName: 'USERS',
            columns: [
              { name: 'ID', type: 'VARCHAR(32)', isPrimaryKey: true, notNull: true },
              { name: 'NEW_DRAFT', type: 'VARCHAR(32)', notNull: true },
            ],
          },
        },
      ],
    };
    const draftSnapshot = {
      id: 'draft',
      name: 'draft',
      tables: [
        {
          id: 'draft-users',
          tableName: 'USERS',
          position: { x: 80, y: 120 },
          columns: [
            { name: 'ID', type: 'VARCHAR(32)', isPrimaryKey: true, notNull: true },
            { name: 'NEW_DRAFT', type: 'VARCHAR(32)', notNull: true },
          ],
        },
      ],
    };
    const metadataSnapshot = {
      id: 'metadata',
      name: 'metadata',
      tables: [
        {
          id: 'metadata-users',
          tableName: 'USERS',
          position: { x: 80, y: 120 },
          columns: [
            { name: 'ID', type: 'VARCHAR(32)', isPrimaryKey: true, notNull: true },
            { name: 'STATUS', type: 'VARCHAR', notNull: false },
          ],
        },
      ],
    };
    const physicalSnapshot = {
      id: 'physical',
      name: 'physical',
      tables: [
        {
          id: 'physical-users',
          tableName: 'USERS',
          position: { x: 80, y: 120 },
          columns: [
            { name: 'ID', type: 'VARCHAR(32)', isPrimaryKey: true, notNull: true },
            { name: 'STATUS', type: 'VARCHAR(1)', notNull: false },
          ],
        },
      ],
    };

    const compareResult = compareDatabaseSchemas(document, metadataSnapshot, {
      draftSnapshot,
      physicalDrift: computePhysicalDrift(metadataSnapshot, physicalSnapshot),
    });
    const tableState = compareResult.tables.find((table) => table.tableName === 'USERS');
    const displayNode = buildDisplayNodes(document, compareResult).find(
      (node) => node.data.tableName === 'USERS',
    );
    const newDraftColumn = displayNode?.data.columns.find((column) => column.name === 'NEW_DRAFT');
    const deletedColumn = displayNode?.data.columns.find((column) => column.name === 'STATUS');

    expect(tableState).toMatchObject({
      status: 'different',
      displayStatus: 'different',
    });
    expect(displayNode?.data).toMatchObject({
      schemaStatus: 'different',
      displayStatus: 'different',
    });
    expect(newDraftColumn).toMatchObject({
      type: 'VARCHAR(32)',
      schemaStatus: 'physical_only',
      displayStatus: 'local_only',
    });
    expect(deletedColumn).toMatchObject({
      type: 'VARCHAR',
      schemaStatus: 'metadata_only',
      displayStatus: 'deleted_intent',
    });
  });

  it('keeps remote only tables visible in the all-group graph', () => {
    const document = createCompareFixtureDocument();
    const compareResult = compareDatabaseSchemas(document, createCompareFixtureMetadataSnapshot());
    const displayDocument = {
      ...document,
      nodes: buildDisplayNodes(document, compareResult),
    };
    const visibleGraph = getVisibleDatabaseGraph(displayDocument, ALL_DATABASE_GROUP_ID);

    expect(visibleGraph.nodes.some((node) => node.data.tableName === 'REMOTE_ONLY_TABLE')).toBe(
      true,
    );
  });

  it('projects remote only fields into different tables for display', () => {
    const document = createCompareFixtureDocument();
    const compareResult = compareDatabaseSchemas(document, createCompareFixtureMetadataSnapshot(), {
      deleteIntentActions: [
        {
          kind: 'column',
          tableName: 'DIFF_TABLE',
          columnName: 'REMOTE_EXTRA',
          action: 'delete',
          timestamp: '2026-05-28T00:00:00.000Z',
        },
        {
          kind: 'table',
          tableName: 'REMOTE_ONLY_TABLE',
          action: 'delete',
          timestamp: '2026-05-28T00:00:00.000Z',
        },
      ],
    });
    const displayNodes = buildDisplayNodes(document, compareResult);
    const diffTable = displayNodes.find((node) => node.data.tableName === 'DIFF_TABLE');
    const remoteOnly = displayNodes.find((node) => node.data.tableName === 'REMOTE_ONLY_TABLE');
    const remoteExtra = diffTable?.data.columns.find((column) => column.name === 'REMOTE_EXTRA');

    expect(remoteExtra).toBeDefined();
    expect(remoteExtra?.schemaStatus).toBe('metadata_only');
    expect(remoteExtra?.displayStatus).toBe('deleted_intent');
    expect(remoteExtra?.compareKind).toBe('delete_intent');
    expect(remoteExtra?.isProjected).toBe(true);
    expect(remoteOnly?.data.displayStatus).toBe('deleted_intent');
    expect(remoteOnly?.data.compareKind).toBe('delete_intent');
    expect(
      remoteOnly?.data.columns.every((column) => column.displayStatus === 'deleted_intent'),
    ).toBe(true);
  });

  it('keeps display-only status fields out of the source document', () => {
    const document = createEmptyDatabaseDocument('demo');
    const compareResult = compareDatabaseSchemas(document, createMockRemoteSnapshot(document));

    void buildDisplayNodes(document, compareResult);

    expect(document.nodes.every((node) => !('displayStatus' in node.data))).toBe(true);
    expect(
      document.nodes.every((node) =>
        node.data.columns.every((column) => !('displayStatus' in column)),
      ),
    ).toBe(true);
  });

  it('hydrates table and column display labels/comments without writing them back to the document', () => {
    const document = {
      ...createEmptyDatabaseDocument('demo'),
      nodes: [
        {
          id: 'table-1',
          type: 'table' as const,
          position: { x: 0, y: 0 },
          data: {
            tableName: 'SECOND_SHEET',
            columns: [
              {
                name: 'INTEGER_FIELD',
                type: 'integer(32)',
                isPrimaryKey: true,
              },
            ],
          },
        },
      ],
    };

    const compareResult = compareDatabaseSchemas(
      document,
      {
        id: 'meta-1',
        name: 'metadata',
        tables: [
          {
            id: 'table-1',
            tableName: 'SECOND_SHEET',
            tableLabelName: '第二张',
            tableComment: '表结构说明',
            position: { x: 0, y: 0 },
            columns: [
              {
                name: 'INTEGER_FIELD',
                type: 'integer(32)',
                isPrimaryKey: true,
                comment: '描述',
                label: '整型字段',
              },
            ],
          },
        ],
      },
      {
        draftSnapshot: {
          id: 'draft-1',
          name: 'draft',
          tables: [
            {
              id: 'table-1',
              tableName: 'SECOND_SHEET',
              tableLabelName: '第二张',
              tableComment: '表结构说明',
              position: { x: 0, y: 0 },
              columns: [
                {
                  name: 'INTEGER_FIELD',
                  type: 'integer(32)',
                  isPrimaryKey: true,
                  comment: '描述',
                  label: '整型字段',
                },
              ],
            },
          ],
        },
      },
    );

    const displayNodes = buildDisplayNodes(document, compareResult);
    const table = displayNodes[0];
    const column = table?.data.columns[0];

    expect(table?.data.tableLabelName).toBe('第二张');
    expect(table?.data.tableComment).toBe('表结构说明');
    expect(column).toMatchObject({
      label: '整型字段',
      comment: '描述',
    });
    expect(document.nodes[0]?.data).not.toHaveProperty('tableLabelName');
    expect(document.nodes[0]?.data.columns[0]).not.toHaveProperty('fieldLabelName');
    expect(document.nodes[0]?.data.columns[0]).not.toHaveProperty('columnComment');
  });

  it('pull merges remote-only fields while keeping local-only fields', () => {
    const document = createCompareFixtureDocument();
    const compareResult = compareDatabaseSchemas(document, createCompareFixtureMetadataSnapshot());
    const pulledDocument = applyPullToDocument(document, compareResult);
    const diffTable = pulledDocument.nodes.find((node) => node.data.tableName === 'DIFF_TABLE');

    expect(diffTable?.data.columns.some((column) => column.name === 'REMOTE_EXTRA')).toBe(true);
    expect(diffTable?.data.columns.some((column) => column.name === 'LOCAL_ONLY')).toBe(true);
    expect(diffTable?.data.columns.find((column) => column.name === 'NAME')?.type).toBe(
      'VARCHAR(128)',
    );
  });

  it('push writes local-only and different changes into remote snapshot', () => {
    const document = createCompareFixtureDocument();
    const compareResult = compareDatabaseSchemas(document, createCompareFixtureMetadataSnapshot());
    const pushedSnapshot = applyPushToRemoteSnapshot(
      document,
      compareResult.metadataSnapshot,
      compareResult,
    );
    const localOnly = pushedSnapshot.tables.find((table) => table.tableName === 'LOCAL_ONLY_TABLE');
    const diffTable = pushedSnapshot.tables.find((table) => table.tableName === 'DIFF_TABLE');

    expect(localOnly).toBeDefined();
    expect(diffTable?.columns.some((column) => column.name === 'LOCAL_ONLY')).toBe(true);
    expect(diffTable?.columns.find((column) => column.name === 'NAME')?.type).toBe('VARCHAR(64)');
  });

  it('keeps the test mysql mock remote snapshot empty for a blank baseline', () => {
    const document = {
      ...createEmptyDatabaseDocument('测试 MySQL', 'mysql'),
      mockResourceKey: 'production-mysql' as const,
      mockResourceVersion: 'mock-db-v2',
    };

    const remoteSnapshot = createMockRemoteSnapshot(document);
    const compareResult = compareDatabaseSchemas(document, remoteSnapshot);

    expect(remoteSnapshot.tables).toEqual([]);
    expect(compareResult.tables).toEqual([]);
    expect(compareResult.pullPreview).toEqual([]);
    expect(compareResult.pushPreview).toEqual([]);
  });

  it('computes physical drift with case-insensitive table matching and column-level differences', () => {
    const drift = computePhysicalDrift(
      {
        id: 'meta-1',
        name: 'metadata',
        tables: [
          {
            id: 'table-1',
            tableName: 'AI_LOGS',
            position: { x: 0, y: 0 },
            columns: [
              { name: 'ID', type: 'string(100)', isPrimaryKey: true, notNull: true },
              { name: 'LOG_TYPE', type: 'string(100)', notNull: true },
              { name: 'CATEGORY', type: 'VARCHAR' },
            ],
          },
        ],
      },
      {
        tables: [
          {
            id: 'svc-1:ai_logs',
            tableName: 'ai_logs',
            position: { x: 0, y: 0 },
            columns: [
              {
                name: 'id',
                type: 'string(100)',
                fieldType: 'string',
                columnType: 'VARCHAR',
                maxLength: 100,
                isPrimaryKey: true,
                notNull: true,
              },
              {
                name: 'physical_only_column',
                type: 'string(50)',
                fieldType: 'string',
                columnType: 'VARCHAR',
                maxLength: 50,
              },
              {
                name: 'category',
                type: 'VARCHAR(100)',
                fieldType: 'string',
                columnType: 'VARCHAR',
                maxLength: 100,
              },
            ],
          },
        ],
      },
    );

    expect(drift.matchedCount).toBe(0);
    expect(drift.driftedTableCount).toBe(1);
    expect(drift.driftedColumnCount).toBe(2);
    expect(drift.tables[0]?.tableName).toBe('AI_LOGS');
    expect(drift.tables[0]?.status).toBe('different');
    expect(
      drift.tables[0]?.columns.map((column) => `${column.columnName}:${column.status}`),
    ).toEqual([
      'ID:matched',
      'LOG_TYPE:metadata_missing_in_physical',
      'CATEGORY:matched',
      'physical_only_column:physical_only',
    ]);
  });
});
