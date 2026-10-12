import { resourceWriteStateResponse, withResourceWriteState } from './resourceWriteState.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOCODE_ARTIFACT_DIFF_TOOL_NAME,
  LOCODE_ARTIFACT_TOOLS,
  LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME,
  LOCODE_DB_LIST_RESOURCES_TOOL_NAME,
  LOCODE_DB_DELETE_TABLE_ROWS_TOOL_NAME,
  LOCODE_DB_INSERT_TABLE_ROWS_TOOL_NAME,
  LOCODE_DB_PREVIEW_PUBLISH_TABLE_SQL_TOOL_NAME,
  LOCODE_DB_PUBLISH_TABLE_TOOL_NAME,
  LOCODE_DB_READ_CONTEXT_TOOL_NAME,
  LOCODE_DB_READ_TABLE_DATA_TOOL_NAME,
  LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME,
  LOCODE_DB_SAVE_METADATA_RELATION_TOOL_NAME,
  LOCODE_DB_SEED_MOCK_DATA_TOOL_NAME,
  LOCODE_DB_SYNC_METADATA_TOOL_NAME,
  LOCODE_DB_UPDATE_TABLE_ROWS_TOOL_NAME,
  LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME,
  LOCODE_DICTIONARY_LIST_TOOL_NAME,
  LOCODE_DICTIONARY_READ_TOOL_NAME,
  LOCODE_DICTIONARY_CREATE_TOOL_NAME,
  LOCODE_DICTIONARY_UPDATE_TOOL_NAME,
  LOCODE_FILE_OPERATION_STAGE_TOOL_NAME,
  LOCODE_FILE_SEARCH_TOOL_NAME,
  LOCODE_FILE_TREE_LIST_TOOL_NAME,
  LOCODE_FLOW_GET_INSTANCE_GRAPH_TOOL_NAME,
  LOCODE_FLOW_LIST_INSTANCES_TOOL_NAME,
  LOCODE_FLOW_LIST_LOGS_TOOL_NAME,
  LOCODE_GATEWAY_RUN_TOOL_NAME,
  LOCODE_MENU_LIST_TOOL_NAME,
  LOCODE_MENU_STAGE_TOOL_NAME,
  LOCODE_MODULE_CREATE_TOOL_NAME,
  LOCODE_PERMISSION_READ_CONTEXT_TOOL_NAME,
  LOCODE_PERMISSION_STAGE_TOOL_NAME,
  LOCODE_PERMISSION_COMMIT_TOOL_NAME,
  LOCODE_PROGRESS_READ_TOOL_NAME,
  LOCODE_PROGRESS_STAGE_TOOL_NAME,
  LOCODE_RESEARCH_EXTRACT_TOOL_NAME,
  LOCODE_RESEARCH_FETCH_TOOL_NAME,
  LOCODE_RESEARCH_SEARCH_TOOL_NAME,
  LOCODE_RESEARCH_READ_TOOL_NAME,
  LOCODE_TEST_READ_API_TEST_CONTEXT_TOOL_NAME,
  LOCODE_TEST_READ_PAGE_TEST_CONTEXT_TOOL_NAME,
  LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME,
  LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME,
  LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME,
  LOCODE_TEST_VALIDATE_API_STATIC_TOOL_NAME,
  LOCODE_TEST_VALIDATE_PAGE_STATIC_TOOL_NAME,
  LocodeArtifactService,
  LocodeBackendClient,
  type LocodeSavedTestCasesRunResult,
  executeLocodeArtifactTool,
} from '../src/index.js';
import { LocodeDatabaseService } from '../src/databaseService.js';

test('database publish tools distinguish draft table IDs from metadata table IDs', () => {
  for (const name of [
    LOCODE_DB_PREVIEW_PUBLISH_TABLE_SQL_TOOL_NAME,
    LOCODE_DB_PUBLISH_TABLE_TOOL_NAME,
  ]) {
    const wireName = name.replace('mcp__locode_', '').replace('__', '_');
    const definition = LOCODE_ARTIFACT_TOOLS.find((tool) => tool.name === wireName);
    assert.match(definition?.description ?? '', /draftTableId.*not the metadataTableId/);
    const tableId = definition?.inputSchema.properties?.tableId as
      | { description?: unknown }
      | undefined;
    assert.match(String(tableId?.description ?? ''), /draftTableId.*not metadataTableId/);
  }
});

function readRecord(value: unknown): Record<string, unknown> {
  assert.ok(isRecord(value));
  return value;
}

function readRecords(value: unknown): Array<Record<string, unknown>> {
  assert.ok(Array.isArray(value));
  return value.map(readRecord);
}

function readCommitOperations(value: unknown): Array<Record<string, unknown>> {
  return readRecords(readRecord(value).operations);
}

function readCommitDraft(value: unknown, fileType: string): Record<string, unknown> {
  const operation = readCommitOperations(value).find((item) => item.fileType === fileType);
  assert.ok(operation);
  return readRecord(operation.draft);
}

function applyWorkspaceOperations(value: unknown, operations: Array<Record<string, unknown>>) {
  let manifest = readRecord(value);
  for (const operation of operations) {
    if (operation.kind === 'replaceManifest')
      manifest = structuredClone(readRecord(operation.manifest));
    else if (operation.kind === 'delete')
      manifest.nodes = readRecords(manifest.nodes).filter((node) => node.id !== operation.nodeId);
    else if (operation.node) {
      const operationNode = readRecord(operation.node);
      manifest.nodes = [
        ...readRecords(manifest.nodes).filter((node) => node.id !== operationNode.id),
        structuredClone(operationNode),
      ];
    }
  }
  return manifest;
}

function workspaceFixture(manifest = emptyFileTree()) {
  let revision = 0;
  return (path: string, body?: unknown): Response | undefined => {
    if (path.endsWith('/app/workspace/app1/snapshot'))
      return jsonResponse({
        code: 0,
        data: { mode: 'v2', generation: '7', revision: String(revision), fileTree: manifest },
      });
    if (path.endsWith('/app/workspace/app1/commit')) {
      for (const operation of readCommitOperations(body)) {
        if (operation.kind === 'replaceManifest') manifest = readRecord(operation.manifest);
        else if (operation.node) {
          const operationNode = readRecord(operation.node);
          manifest.nodes = [
            ...readRecords(manifest.nodes).filter((node) => node.id !== operationNode.id),
            operationNode,
          ];
        }
      }
      return jsonResponse({
        code: 0,
        data: { status: 'committed', revision: String(++revision), fileTree: manifest },
      });
    }
    return undefined;
  };
}

/** Saved executions use the same native node/content CAS as the workspace writer. */
function withSavedTestWorkspace(fetchImpl: typeof fetch, fileId = 'api1'): typeof fetch {
  let revision = '1';
  let nodeRevision = '1';
  let contentRevision = '1';
  let persistedDraft: Record<string, unknown> | undefined;
  const manifest = () => ({
    version: 1,
    applicationId: 'app1',
    nodes: [
      {
        id: fileId,
        remoteId: fileId,
        type: 'file',
        fileType: 'api',
        name: `${fileId}.api.json`,
        parentId: null,
        remoteModuleId: 'app1_general',
        nodeRevision,
        contentRevision,
      },
    ],
    tombstones: [],
  });
  return async (url, init) => {
    const path = new URL(String(url)).pathname;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (path.endsWith('/app/workspace/app1/snapshot'))
      return jsonResponse({
        code: 0,
        data: {
          applicationId: 'app1',
          mode: 'v2',
          generation: '7',
          revision,
          fileTree: manifest(),
        },
      });
    if (path.endsWith('/app/workspace/app1/commit')) {
      // Existing request assertions observe the actual native commit, rather than a simulated PUT.
      await fetchImpl(url, init);
      const command = readRecord(body);
      const operation = readCommitOperations(body).find((item) => item.remoteId === fileId);
      if (operation) {
        assert.equal(operation.expectedNodeRevision, nodeRevision);
        assert.equal(operation.expectedContentRevision, contentRevision);
        persistedDraft = readRecord(operation.draft);
      } else assert.ok(readCommitOperations(body).some((item) => item.kind === 'replaceManifest'));
      revision = String(Number(revision) + 1);
      nodeRevision = revision;
      contentRevision = revision;
      return jsonResponse({
        code: 0,
        data: {
          status: 'committed',
          applicationId: 'app1',
          generation: '7',
          operationId: command.operationId,
          transactionId: command.transactionId,
          revision,
          fileTree: manifest(),
        },
      });
    }
    if (persistedDraft && path.endsWith(`/dde/info/draft/${fileId}`))
      return jsonResponse({ code: 0, data: persistedDraft });
    return fetchImpl(url, init);
  };
}

test('LocodeBackendClient sends x-auth-token and unwraps Locode responses', async () => {
  let captured: { url: string; init: RequestInit } | undefined;
  const client = new LocodeBackendClient({
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    authToken: 'token-1',
    fetchImpl: async (url, init) => {
      captured = { url: String(url), init: init ?? {} };
      return jsonResponse({ code: 0, data: { ok: true } });
    },
  });

  const result = await client.request<{ ok: boolean }>('/app/info/app1', {
    query: { pageNo: 1 },
  });

  assert.deepEqual(result, { ok: true });
  assert.equal(captured?.url, 'https://locode.example/apis/locode/app/info/app1?pageNo=1');
  assert.equal(new Headers(captured?.init.headers).get('x-auth-token'), 'token-1');
  assert.equal(new Headers(captured?.init.headers).get('Authorization'), null);
});

test('LocodeBackendClient sends bearer PAT without a session header', async () => {
  let captured: { url: string; init: RequestInit } | undefined;
  const client = new LocodeBackendClient({
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    auth: { kind: 'bearer', token: 'loc_pat_secret' },
    fetchImpl: async (url, init) => {
      captured = { url: String(url), init: init ?? {} };
      return jsonResponse({ code: 0, data: { ok: true } });
    },
  });

  await client.request('/sys/auth/currentUser');

  const headers = new Headers(captured?.init.headers);
  assert.equal(headers.get('Authorization'), 'Bearer loc_pat_secret');
  assert.equal(headers.get('x-auth-token'), null);
});

test('LocodeBackendClient rejects conflicting auth identities', () => {
  assert.throws(
    () =>
      new LocodeBackendClient({
        auth: { kind: 'bearer', token: 'loc_pat_secret' },
        authToken: 'session-token',
      }),
    /conflict/,
  );
});

test('LocodeBackendClient binds the default global fetch implementation', async () => {
  const originalFetch = globalThis.fetch;
  let capturedThis: unknown;
  function rememberFetchContext(context: unknown): void {
    capturedThis = context;
  }
  const fetchMock = function (this: unknown): ReturnType<typeof fetch> {
    rememberFetchContext(this);
    return Promise.resolve(jsonResponse({ code: 0, data: { ok: true } })) as ReturnType<
      typeof fetch
    >;
  };
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: fetchMock as typeof fetch,
  });

  try {
    const client = new LocodeBackendClient({
      baseUrl: 'https://locode.example',
      apiPrefix: '/apis/locode',
    });
    const result = await client.request<{ ok: boolean }>('/app/info/app1');

    assert.deepEqual(result, { ok: true });
    assert.equal(capturedThis, globalThis);
  } finally {
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      writable: true,
      value: originalFetch,
    });
  }
});

test('Locode MCP tool list includes menu management tools', () => {
  const toolNames = LOCODE_ARTIFACT_TOOLS.map((tool) => tool.name);
  assert.equal(toolNames.includes('application_list'), true);
  assert.equal(toolNames.includes('context_get'), true);
  assert.equal(toolNames.includes('db_list_resources'), true);
  assert.equal(toolNames.includes('artifact_diff'), true);
  assert.equal(toolNames.includes('menu_list'), true);
  assert.equal(toolNames.includes('menu_validate'), true);
  assert.equal(toolNames.includes('menu_stage'), true);
  assert.equal(toolNames.includes('menu_commit'), true);
  assert.equal(toolNames.includes('file_operation_commit'), true);
  const fileStageTool = LOCODE_ARTIFACT_TOOLS.find((tool) => tool.name === 'file_operation_stage');
  assert.match(JSON.stringify(fileStageTool?.inputSchema), /"mkdir"/);
  assert.match(JSON.stringify(fileStageTool?.inputSchema), /"rmdir"/);
  const metadataSyncTool = LOCODE_ARTIFACT_TOOLS.find((tool) => tool.name === 'db_sync_metadata');
  const tableNamesSchema = metadataSyncTool?.inputSchema.properties?.tableNames as
    | { minItems?: number }
    | undefined;
  assert.equal(tableNamesSchema?.minItems, 1);
  assert.equal(toolNames.includes('skill_list'), true);
  assert.equal(toolNames.includes('skill_read'), true);
  assert.equal(toolNames.includes('id_generate'), true);
  assert.deepEqual(
    toolNames.filter((name) => name.startsWith('mcp__')),
    [
      LOCODE_RESEARCH_EXTRACT_TOOL_NAME,
      LOCODE_RESEARCH_FETCH_TOOL_NAME,
      LOCODE_RESEARCH_SEARCH_TOOL_NAME,
      LOCODE_RESEARCH_READ_TOOL_NAME,
      LOCODE_PROGRESS_READ_TOOL_NAME,
      LOCODE_PROGRESS_STAGE_TOOL_NAME,
      LOCODE_MODULE_CREATE_TOOL_NAME,
      LOCODE_DICTIONARY_LIST_TOOL_NAME,
      LOCODE_DICTIONARY_READ_TOOL_NAME,
      LOCODE_DICTIONARY_CREATE_TOOL_NAME,
      LOCODE_DICTIONARY_UPDATE_TOOL_NAME,
      LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME,
      'mcp__locode_flow__verify_approval',
      LOCODE_PERMISSION_READ_CONTEXT_TOOL_NAME,
      LOCODE_PERMISSION_STAGE_TOOL_NAME,
      LOCODE_PERMISSION_COMMIT_TOOL_NAME,
    ],
  );
});

test('all application-scoped MCP tools expose applicationId', () => {
  const applicationIndependentTools = new Set([
    'application_list',
    'skill_list',
    'skill_read',
    'id_generate',
    'ontology_schema',
    'flow_layout',
  ]);

  for (const tool of LOCODE_ARTIFACT_TOOLS) {
    assert.equal(
      Boolean(tool.inputSchema.properties?.applicationId),
      !applicationIndependentTools.has(tool.name),
      tool.name,
    );
  }
});

test('Locode database tools list resources, read metadata context, and sample rows', async () => {
  const requests: Array<{ method: string; pathname: string; search: string }> = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    requests.push({ method, pathname: parsed.pathname, search: parsed.search });

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', appName: '测试应用', topUnit: 'UNIT1' },
      });
    }
    if (parsed.pathname.endsWith('/app/info/resources/services/app1')) {
      return jsonResponse({
        code: 0,
        data: {
          objList: [
            {
              serviceId: 'db1',
              serviceName: '业务库',
              dbtype: 'mysql',
              serviceDesc: '业务数据源',
              asDefault: 'T',
              username: 'database-user',
              password: 'database-password',
              serviceUrl: 'jdbc:mysql://database.internal:3306/business',
              accessToken: 'database-access-token',
              nested: { secret: 'nested-secret' },
            },
          ],
        },
      });
    }
    if (parsed.pathname.endsWith('/res/meta/tables/db1')) {
      return jsonResponse({
        code: 0,
        data: {
          objList: [
            { tableId: 'table1', tableName: 'CERT_APPLY', tableLabelName: '证书申请' },
            { tableId: 'table2', tableName: 'CERT_OWNER', tableLabelName: '证书持有人' },
          ],
        },
      });
    }
    if (
      parsed.pathname.endsWith('/res/meta/relations/table1') ||
      parsed.pathname.endsWith('/res/meta/relations/table2')
    ) {
      return jsonResponse({
        code: 0,
        data: {
          objList: [
            {
              relationId: 'rel-cert-owner',
              relationName: 'fk_cert_apply_owner',
              relationComment: '证书申请所属持有人',
              parentTableId: 'table2',
              parentTableName: 'CERT_OWNER',
              childTableId: 'table1',
              childTableName: 'CERT_APPLY',
              relationDetail: { OWNER_ID: 'OWNER_ID' },
            },
          ],
        },
      });
    }
    if (parsed.pathname.endsWith('/res/meta/table/table1')) {
      return jsonResponse({
        code: 0,
        data: { tableId: 'table1', tableName: 'CERT_APPLY', tableLabelName: '证书申请' },
      });
    }
    if (parsed.pathname.endsWith('/res/meta/columns/table1')) {
      return jsonResponse({
        code: 0,
        data: { objList: [{ columnName: 'CERT_NO', propertyName: 'certNo' }] },
      });
    }
    if (parsed.pathname.endsWith('/res/data/table1/list')) {
      return jsonResponse({
        code: 0,
        data: { objList: [{ certNo: 'ORD0001' }], pageDesc: { totalRows: 1 } },
      });
    }
    return jsonResponse({ code: 0, data: [] });
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const resources = (await executeLocodeArtifactTool(
    service,
    LOCODE_DB_LIST_RESOURCES_TOOL_NAME,
    {},
  )) as Awaited<ReturnType<LocodeArtifactService['listDatabaseResources']>>;
  assert.equal(resources.defaultResource?.serviceId, 'db1');
  assert.deepEqual(
    resources.boundResources.map((resource) => resource.serviceId),
    ['db1'],
  );
  assert.equal(
    requests.some((request) => request.pathname.endsWith('/res/service')),
    false,
  );
  assert.deepEqual(resources.defaultResource?.raw, {
    serviceId: 'db1',
    serviceName: '业务库',
    dbtype: 'mysql',
    serviceDesc: '业务数据源',
    asDefault: 'T',
  });
  const serializedResources = JSON.stringify(resources);
  for (const sensitiveValue of [
    'database-user',
    'database-password',
    'database.internal',
    'database-access-token',
    'nested-secret',
  ]) {
    assert.equal(serializedResources.includes(sensitiveValue), false, sensitiveValue);
  }

  const context = (await executeLocodeArtifactTool(service, LOCODE_DB_READ_CONTEXT_TOOL_NAME, {
    resourceId: 'db1',
    tableName: 'cert_apply',
  })) as Awaited<ReturnType<LocodeArtifactService['readDatabaseContext']>>;
  assert.equal(context.context.resourceId, 'db1');
  assert.deepEqual(context.context.relations, [
    {
      relationId: 'rel-cert-owner',
      relationName: 'fk_cert_apply_owner',
      relationComment: '证书申请所属持有人',
      parentTableId: 'table2',
      parentTableName: 'CERT_OWNER',
      childTableId: 'table1',
      childTableName: 'CERT_APPLY',
      relationDetail: { OWNER_ID: 'OWNER_ID' },
    },
  ]);
  assert.equal(context.tableContext?.tableId, 'table1');
  assert.equal(context.tableContext?.columns[0]?.propertyName, 'certNo');
  assert.deepEqual(context.issues, []);
  assert.equal(
    requests.some(
      (request) =>
        request.pathname.endsWith('/res/meta/relations/table1') &&
        request.search.includes('pageSize=-1'),
    ),
    true,
  );

  const rows = (await executeLocodeArtifactTool(service, LOCODE_DB_READ_TABLE_DATA_TOOL_NAME, {
    resourceId: 'db1',
    tableId: 'table1',
    pageSize: 5,
  })) as Awaited<ReturnType<LocodeArtifactService['readDatabaseTableData']>>;
  assert.deepEqual(rows.rows, [{ certNo: 'ORD0001' }]);
  assert.equal(rows.total, 1);
  assert.equal(
    requests.some(
      (request) =>
        request.pathname.endsWith('/res/data/table1/list') && request.search.includes('pageSize=5'),
    ),
    true,
  );
});

test('dictionary tools and metadata-column updates preview, gate, merge, write, and reread', async () => {
  const requests: Array<{ method: string; pathname: string; search: string; body?: unknown }> = [];
  const storedColumns = new Map<string, Record<string, unknown>>([
    [
      'ID',
      {
        tableId: 'table1',
        columnName: 'ID',
        propertyName: 'id',
        fieldType: 'varchar',
        columnLength: 32,
        primaryKey: true,
        autoIncrement: false,
        mandatory: true,
        autoCreateRule: 'N',
        referenceType: '0',
      },
    ],
    [
      'STATUS',
      {
        tableId: 'table1',
        columnName: 'STATUS',
        propertyName: 'status',
        fieldType: 'varchar',
        columnLength: 20,
        mandatory: false,
        autoCreateRule: 'N',
        referenceType: '0',
      },
    ],
    [
      'REGION',
      {
        tableId: 'table1',
        columnName: 'REGION',
        propertyName: 'region',
        fieldType: 'varchar',
        columnLength: 20,
        mandatory: false,
        autoCreateRule: 'N',
        referenceType: '0',
      },
    ],
    [
      'REGION_DESC',
      {
        tableId: 'table1',
        columnName: 'REGION_DESC',
        propertyName: 'regionDesc',
        fieldType: 'varchar',
        columnLength: 100,
        mandatory: false,
        autoCreateRule: 'N',
        referenceType: '0',
      },
    ],
  ]);
  let failStatusWrite = false;
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, pathname: parsed.pathname, search: parsed.search, body });
    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', appName: '测试应用', topUnit: 'UNIT1' },
      });
    }
    if (parsed.pathname.endsWith('/app/info/resources/services/app1')) {
      return jsonResponse({
        code: 0,
        data: { objList: [{ serviceId: 'db1', serviceName: '业务库', asDefault: 'T' }] },
      });
    }
    if (parsed.pathname.endsWith('/res/service')) return jsonResponse({ code: 0, data: [] });
    if (parsed.pathname.endsWith('/res/meta/tables/db1')) {
      return jsonResponse({
        code: 0,
        data: { objList: [{ tableId: 'table1', tableName: 'ORDERS' }] },
      });
    }
    if (parsed.pathname.endsWith('/res/meta/table/table1')) {
      return jsonResponse({ code: 0, data: { tableId: 'table1', tableName: 'ORDERS' } });
    }
    if (parsed.pathname.endsWith('/res/meta/columns/table1')) {
      const selected = parsed.searchParams.get('columnName');
      return jsonResponse({
        code: 0,
        data: {
          objList: selected
            ? [storedColumns.get(selected.toUpperCase())].filter(Boolean)
            : [...storedColumns.values()],
        },
      });
    }
    if (parsed.pathname.endsWith('/res/dict') && method === 'GET') {
      const requestedCatalog = parsed.searchParams.get('catalogCode');
      const objList =
        !requestedCatalog || requestedCatalog === 'orderStatus'
          ? [{ catalogCode: 'orderStatus', catalogName: '订单状态', topUnit: 'UNIT1' }]
          : [];
      return jsonResponse({
        code: 0,
        data: {
          objList,
          pageDesc: { totalRows: objList.length },
        },
      });
    }
    if (parsed.pathname.endsWith('/res/options/query') && method === 'POST') {
      const catalogCode =
        body && typeof body === 'object' && 'catalogCode' in body ? String(body.catalogCode) : '';
      if (catalogCode === 'missingCatalog') {
        return new Response(
          JSON.stringify({ code: 611, message: '数据字典不存在或不属于当前租户' }),
          {
            status: 400,
            headers: { 'content-type': 'application/json' },
          },
        );
      }
      return jsonResponse({
        code: 0,
        data: { objList: [], pageDesc: { totalRows: 0 } },
      });
    }
    if (parsed.pathname.endsWith('/res/dict/details/orderStatus')) {
      return jsonResponse({
        code: 0,
        data: [
          {
            dataCode: 'P',
            dataValue: '待处理',
            parentCode: 'ROOT',
            dataStatus: 'T',
            dataDesc: '等待处理',
            dataOrder: 1,
          },
        ],
      });
    }
    if (parsed.pathname.endsWith('/res/dict/details/systemStatus')) {
      return jsonResponse({ code: 0, data: [] });
    }
    const columnWrite = parsed.pathname.match(/\/res\/meta\/column\/table1\/(ID|STATUS)$/);
    if (columnWrite && method === 'PUT') {
      if (columnWrite[1] === 'STATUS' && failStatusWrite) {
        return new Response(JSON.stringify({ code: 500, message: 'status update failed' }), {
          status: 500,
          headers: { 'content-type': 'application/json' },
        });
      }
      storedColumns.set(columnWrite[1]!, body as Record<string, unknown>);
      return jsonResponse({ code: 0, data: null });
    }
    return jsonResponse({ code: 0, data: [] });
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const catalogs = (await executeLocodeArtifactTool(service, LOCODE_DICTIONARY_LIST_TOOL_NAME, {
    pageSize: 50,
  })) as Awaited<ReturnType<LocodeArtifactService['listDictionaries']>>;
  assert.equal(catalogs.catalogs[0]?.catalogCode, 'orderStatus');
  assert.equal(
    requests.some(
      (request) =>
        request.pathname.endsWith('/res/dict') && request.search.includes('topUnit=UNIT1'),
    ),
    true,
  );
  const optionRequestCountBeforeTenantRead = requests.filter((request) =>
    request.pathname.endsWith('/res/options/query'),
  ).length;
  const dictionary = (await executeLocodeArtifactTool(service, LOCODE_DICTIONARY_READ_TOOL_NAME, {
    catalogCode: 'orderStatus',
  })) as Awaited<ReturnType<LocodeArtifactService['readDictionary']>>;
  assert.deepEqual(
    dictionary.entries.map((entry) => [entry.dataCode, entry.dataValue]),
    [['P', '待处理']],
  );
  assert.equal(dictionary.entries[0]?.parentCode, 'ROOT');
  assert.equal(dictionary.entries[0]?.dataStatus, 'T');
  assert.equal(dictionary.entries[0]?.dataDesc, '等待处理');
  assert.equal(
    requests.filter((request) => request.pathname.endsWith('/res/options/query')).length,
    optionRequestCountBeforeTenantRead,
  );
  const systemCatalogs = (await executeLocodeArtifactTool(
    service,
    LOCODE_DICTIONARY_LIST_TOOL_NAME,
    { catalogCode: 'systemStatus' },
  )) as Awaited<ReturnType<LocodeArtifactService['listDictionaries']>>;
  assert.deepEqual(
    systemCatalogs.catalogs.map((catalog) => catalog.catalogCode),
    ['systemStatus'],
  );
  const emptySystemDictionary = (await executeLocodeArtifactTool(
    service,
    LOCODE_DICTIONARY_READ_TOOL_NAME,
    { catalogCode: 'systemStatus' },
  )) as Awaited<ReturnType<LocodeArtifactService['readDictionary']>>;
  assert.deepEqual(emptySystemDictionary.entries, []);
  await assert.rejects(
    executeLocodeArtifactTool(service, LOCODE_DICTIONARY_LIST_TOOL_NAME, {
      catalogCode: 'missingCatalog',
    }),
    /数据字典不存在或当前用户不可访问：missingCatalog/,
  );
  assert.equal(
    requests
      .filter((request) => request.pathname.endsWith('/res/options/query'))
      .every(
        (request) =>
          request.body &&
          typeof request.body === 'object' &&
          'applicationId' in request.body &&
          request.body.applicationId === 'app1',
      ),
    true,
  );

  const input = {
    tableName: 'orders',
    updates: [
      { columnName: 'ID', autoCreateRule: 'U' },
      {
        columnName: 'STATUS',
        referenceType: '1',
        referenceData: 'orderStatus',
        fieldLabelName: '订单状态',
      },
    ],
  };
  const preview = (await executeLocodeArtifactTool(
    service,
    LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME,
    input,
  )) as Awaited<ReturnType<LocodeArtifactService['updateDatabaseMetadataColumns']>>;
  assert.equal(preview.confirmed, false);
  assert.deepEqual(preview.columns[0]?.diff, [
    { field: 'autoCreateRule', before: 'N', after: 'U' },
  ]);
  assert.equal(
    requests.some((request) => request.method === 'PUT' && request.pathname.includes('/column/')),
    false,
  );

  await assert.rejects(
    executeLocodeArtifactTool(service, LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME, {
      tableName: 'orders',
      updates: [{ columnName: 'ID', autoCreateRule: 'A' }],
    }),
    /真实物理自增列/,
  );
  const systemDictionaryPreview = (await executeLocodeArtifactTool(
    service,
    LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME,
    {
      tableName: 'orders',
      updates: [
        {
          columnName: 'STATUS',
          referenceType: '1',
          referenceData: 'systemStatus',
        },
      ],
    },
  )) as Awaited<ReturnType<LocodeArtifactService['updateDatabaseMetadataColumns']>>;
  assert.equal(systemDictionaryPreview.confirmed, false);
  const simpleTypeFourPreview = (await executeLocodeArtifactTool(
    service,
    LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME,
    {
      tableName: 'orders',
      updates: [
        {
          columnName: 'STATUS',
          referenceType: '4',
          referenceData: 'orderStatus',
        },
      ],
    },
  )) as Awaited<ReturnType<LocodeArtifactService['updateDatabaseMetadataColumns']>>;
  assert.equal(simpleTypeFourPreview.confirmed, false);
  assert.equal(simpleTypeFourPreview.columns[0]?.merged.referenceData, 'orderStatus');
  await assert.rejects(
    executeLocodeArtifactTool(service, LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME, {
      tableName: 'orders',
      updates: [
        {
          columnName: 'REGION',
          referenceType: '4',
          referenceData: 'orderStatus',
        },
      ],
    }),
    /派生属性 regionDesc 与物理字段 REGION_DESC 冲突/,
  );
  await assert.rejects(
    executeLocodeArtifactTool(service, LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME, {
      tableName: 'orders',
      updates: [
        {
          columnName: 'STATUS',
          referenceType: '4',
          referenceData: 'missingCatalog',
        },
      ],
    }),
    /数据字典不存在或当前用户不可访问：missingCatalog/,
  );
  await assert.rejects(
    executeLocodeArtifactTool(service, LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME, {
      tableName: 'orders',
      updates: [
        {
          columnName: 'STATUS',
          referenceType: '1',
          referenceData: '{"statusLabel":"missingCatalog"}',
        },
      ],
    }),
    /数据字典不存在或当前用户不可访问：missingCatalog/,
  );
  await assert.rejects(
    executeLocodeArtifactTool(service, LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME, {
      tableName: 'orders',
      updates: [
        {
          columnName: 'STATUS',
          referenceType: '4',
          referenceData: '{"bad-key":"orderStatus"}',
        },
      ],
    }),
    /非法派生属性名/,
  );
  await assert.rejects(
    executeLocodeArtifactTool(service, LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME, {
      tableName: 'orders',
      updates: [{ columnName: 'STATUS', referenceType: '2', referenceData: '[]' }],
    }),
    /必须是合法 JSON 对象/,
  );

  const skillProvider = {
    list: () => [],
    read: () => '',
    readSkills: new Set<string>(),
    nativeSkillsReady: () => false,
    bundleVersion: () => '1.1.0',
  };
  const blocked = (await executeLocodeArtifactTool(
    service,
    LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME,
    { ...input, confirmWrite: true },
    skillProvider,
  )) as { ok?: boolean; issues?: Array<{ requiredSkills?: string[] }> };
  assert.equal(blocked.ok, false);
  assert.deepEqual(blocked.issues?.[0]?.requiredSkills, ['locode', 'locode-db']);

  skillProvider.readSkills.add('locode');
  skillProvider.readSkills.add('locode-db');
  const written = (await executeLocodeArtifactTool(
    service,
    LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME,
    { ...input, confirmWrite: true },
    skillProvider,
  )) as Awaited<ReturnType<LocodeArtifactService['updateDatabaseMetadataColumns']>>;
  assert.equal(written.completedCount, 2);
  assert.equal(written.columns[1]?.after?.referenceData, 'orderStatus');
  assert.equal(storedColumns.get('STATUS')?.mandatory, false);

  failStatusWrite = true;
  await assert.rejects(
    executeLocodeArtifactTool(
      service,
      LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME,
      {
        tableName: 'orders',
        updates: [
          { columnName: 'ID', fieldLabelName: '主键' },
          { columnName: 'STATUS', fieldLabelName: '状态（失败）' },
        ],
        confirmWrite: true,
      },
      skillProvider,
    ),
    (error: unknown) => {
      const partial = error as {
        name?: string;
        details?: { completedCount?: number; result?: unknown };
      };
      assert.equal(partial.name, 'LocodePartialWriteError');
      assert.equal(partial.details?.completedCount, 1);
      assert.equal(Boolean(partial.details?.result), true);
      return true;
    },
  );
});

test('dictionary create/update preview, associate, retry safely, preserve entries, and report partial writes', async () => {
  const requests: Array<{
    method: string;
    pathname: string;
    search: string;
    body?: Record<string, unknown>;
  }> = [];
  const catalogs = new Map<string, Record<string, unknown>>();
  const associations = new Set<string>();
  let failAssociationFor = '';
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body
      ? (JSON.parse(String(init.body)) as Record<string, unknown>)
      : undefined;
    requests.push({
      method,
      pathname: parsed.pathname,
      search: parsed.search,
      ...(body ? { body } : {}),
    });
    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', appName: '考勤应用', topUnit: 'UNIT1' },
      });
    }
    if (parsed.pathname.endsWith('/app/info/resources/dictionaries/app1') && method === 'GET') {
      return jsonResponse({
        code: 0,
        data: {
          objList: [...associations].map((catalogCode) => ({ catalogCode })),
          pageDesc: { totalRows: associations.size },
        },
      });
    }
    if (parsed.pathname.endsWith('/app/info/resources') && method === 'POST') {
      const catalogCode = String(body?.resourceId ?? '');
      if (catalogCode === failAssociationFor) {
        return new Response(JSON.stringify({ code: 403, message: 'association denied' }), {
          status: 403,
          headers: { 'content-type': 'application/json' },
        });
      }
      assert.deepEqual(body, {
        applicationId: 'app1',
        resourceId: catalogCode,
        resourceType: '2',
        associationType: 'W',
        topUnit: 'UNIT1',
      });
      associations.add(catalogCode);
      return jsonResponse({ code: 0, data: null });
    }
    if (parsed.pathname.endsWith('/res/options/query') && method === 'POST') {
      if (body?.catalogCode === 'SYSTEM_DICT') {
        return jsonResponse({ code: 0, data: { objList: [] } });
      }
      return new Response(JSON.stringify({ code: 611, message: 'not found' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      });
    }
    const existsMatch = parsed.pathname.match(/\/res\/dict\/exists\/([^/]+)$/);
    if (existsMatch && method === 'GET') {
      const catalogCode = decodeURIComponent(existsMatch[1]!);
      return jsonResponse({
        code: 0,
        data: catalogCode === 'SYSTEM_DICT' || catalogs.has(catalogCode),
      });
    }
    if (parsed.pathname.endsWith('/res/dict') && method === 'GET') {
      const exactCode = parsed.searchParams.get('catalogCode');
      const objList = exactCode
        ? [catalogs.get(exactCode)].filter(Boolean)
        : [...catalogs.values()];
      return jsonResponse({
        code: 0,
        data: { objList, pageDesc: { totalRows: objList.length } },
      });
    }
    if (parsed.pathname.endsWith('/res/dict') && method === 'POST') {
      const catalogCode = String(body?.catalogCode ?? '');
      if (catalogs.has(catalogCode)) {
        return new Response(JSON.stringify({ code: 611, message: 'catalog exists' }), {
          status: 409,
          headers: { 'content-type': 'application/json' },
        });
      }
      catalogs.set(catalogCode, { ...body });
      return jsonResponse({ code: 0, data: null });
    }
    const detailMatch = parsed.pathname.match(/\/res\/dict\/details\/([^/]+)$/);
    if (detailMatch && method === 'GET') {
      const catalog = catalogs.get(decodeURIComponent(detailMatch[1]!));
      return jsonResponse({
        code: 0,
        data: Array.isArray(catalog?.dataDictionaries) ? catalog.dataDictionaries : [],
      });
    }
    const updateMatch = parsed.pathname.match(/\/res\/dict\/([^/]+)$/);
    if (updateMatch && method === 'PUT') {
      catalogs.set(decodeURIComponent(updateMatch[1]!), { ...body });
      return jsonResponse({ code: 0, data: null });
    }
    return jsonResponse({ code: 0, data: [] });
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });
  const skillProvider = {
    list: () => [],
    read: () => '',
    readSkills: new Set(['locode']),
  };
  const createInput = {
    catalogCode: 'ATT_TYPE',
    catalogName: '申请类别',
    catalogType: 'L' as const,
    catalogDesc: '考勤申请类别',
    entries: [{ dataCode: 'A', dataValue: '加班', extraCode: 'apply', dataOrder: 1 }],
  };

  const preview = (await executeLocodeArtifactTool(
    service,
    LOCODE_DICTIONARY_CREATE_TOOL_NAME,
    createInput,
  )) as Awaited<ReturnType<LocodeArtifactService['createDictionary']>>;
  assert.equal(preview.confirmed, false);
  assert.equal(preview.payload.topUnit, 'UNIT1');
  assert.equal(preview.payload.catalogStyle, 'D');
  assert.deepEqual(preview.payload.dataDictionaries, [
    {
      catalogCode: 'ATT_TYPE',
      dataCode: 'A',
      dataValue: '加班',
      parentCode: '',
      extraCode: 'apply',
      dataStatus: 'T',
      dataStyle: 'U',
      dataDesc: '',
      dataOrder: 1,
    },
  ]);
  assert.equal(
    requests.some((request) => request.method === 'POST'),
    false,
  );
  assert.equal(
    requests.some(
      (request) =>
        request.method === 'POST' &&
        (request.pathname.endsWith('/res/dict') ||
          request.pathname.endsWith('/app/info/resources')),
    ),
    false,
  );

  const blocked = (await executeLocodeArtifactTool(service, LOCODE_DICTIONARY_CREATE_TOOL_NAME, {
    ...createInput,
    confirmWrite: true,
  })) as { ok?: boolean; issues?: Array<{ requiredSkills?: string[] }> };
  assert.equal(blocked.ok, false);
  assert.deepEqual(blocked.issues?.[0]?.requiredSkills, ['locode']);

  const written = (await executeLocodeArtifactTool(
    service,
    LOCODE_DICTIONARY_CREATE_TOOL_NAME,
    { ...createInput, confirmWrite: true },
    skillProvider,
  )) as Awaited<ReturnType<LocodeArtifactService['createDictionary']>>;
  assert.equal(written.confirmed, true);
  assert.equal(written.created, true);
  assert.equal(written.association?.associated, true);
  assert.equal(written.after?.entries[0]?.dataStatus, 'T');
  assert.equal(
    requests.some(
      (request) =>
        request.pathname.endsWith('/app/info/resources/dictionaries/app1') &&
        request.search.includes('pageNo=1') &&
        request.search.includes('pageSize=500'),
    ),
    true,
  );
  assert.deepEqual(
    requests
      .filter(
        (request) =>
          request.method === 'POST' &&
          (request.pathname.endsWith('/res/dict') ||
            request.pathname.endsWith('/app/info/resources')),
      )
      .map((request) => request.pathname),
    ['/apis/locode/res/dict', '/apis/locode/app/info/resources'],
  );

  const retry = (await executeLocodeArtifactTool(
    service,
    LOCODE_DICTIONARY_CREATE_TOOL_NAME,
    { ...createInput, confirmWrite: true },
    skillProvider,
  )) as Awaited<ReturnType<LocodeArtifactService['createDictionary']>>;
  assert.equal(retry.idempotent, true);
  assert.equal(retry.created, false);
  assert.equal(retry.completedCount, 0);
  assert.equal(
    requests.filter(
      (request) => request.method === 'POST' && request.pathname.endsWith('/res/dict'),
    ).length,
    1,
  );
  await assert.rejects(
    executeLocodeArtifactTool(
      service,
      LOCODE_DICTIONARY_CREATE_TOOL_NAME,
      { ...createInput, catalogName: '冲突名称' },
      skillProvider,
    ),
    /编码已存在且内容不同/,
  );

  const updateInput = {
    catalogCode: 'ATT_TYPE',
    catalogDesc: '更新说明',
    entries: [
      { dataCode: 'A', dataStatus: 'F' as const },
      { dataCode: 'B', dataValue: '补打卡', dataOrder: 2 },
    ],
  };
  const updatePreview = (await executeLocodeArtifactTool(
    service,
    LOCODE_DICTIONARY_UPDATE_TOOL_NAME,
    updateInput,
  )) as Awaited<ReturnType<LocodeArtifactService['updateDictionary']>>;
  const previewEntries = updatePreview.payload.dataDictionaries as Array<Record<string, unknown>>;
  assert.equal(updatePreview.confirmed, false);
  assert.equal(previewEntries.length, 2);
  assert.equal(previewEntries[0]?.dataValue, '加班');
  assert.equal(previewEntries[0]?.dataStatus, 'F');
  assert.equal(
    requests.some(
      (request) => request.method === 'PUT' && request.pathname.endsWith('/res/dict/ATT_TYPE'),
    ),
    false,
  );

  const updated = (await executeLocodeArtifactTool(
    service,
    LOCODE_DICTIONARY_UPDATE_TOOL_NAME,
    { ...updateInput, confirmWrite: true },
    skillProvider,
  )) as Awaited<ReturnType<LocodeArtifactService['updateDictionary']>>;
  assert.equal(updated.updated, true);
  assert.deepEqual(
    updated.after?.entries.map((entry) => [entry.dataCode, entry.dataValue, entry.dataStatus]),
    [
      ['A', '加班', 'F'],
      ['B', '补打卡', 'T'],
    ],
  );

  await assert.rejects(
    executeLocodeArtifactTool(service, LOCODE_DICTIONARY_UPDATE_TOOL_NAME, {
      catalogCode: 'ATT_TYPE',
      catalogType: 'T',
    }),
    /不允许切换 catalogType/,
  );
  await assert.rejects(
    executeLocodeArtifactTool(service, LOCODE_DICTIONARY_CREATE_TOOL_NAME, {
      catalogCode: 'BAD_TREE',
      catalogName: '错误树',
      catalogType: 'T',
      entries: [{ dataCode: 'CHILD', dataValue: '子节点', parentCode: 'MISSING' }],
    }),
    /父节点不存在/,
  );
  await assert.rejects(
    executeLocodeArtifactTool(service, LOCODE_DICTIONARY_CREATE_TOOL_NAME, {
      catalogCode: 'SELF_TREE',
      catalogName: '自引用树',
      catalogType: 'T',
      entries: [{ dataCode: 'SELF', dataValue: '自身', parentCode: 'SELF' }],
    }),
    /不能以自身为父节点/,
  );
  await assert.rejects(
    executeLocodeArtifactTool(service, LOCODE_DICTIONARY_CREATE_TOOL_NAME, {
      catalogCode: 'CYCLE_TREE',
      catalogName: '循环树',
      catalogType: 'T',
      entries: [
        { dataCode: 'A', dataValue: '节点 A', parentCode: 'B' },
        { dataCode: 'B', dataValue: '节点 B', parentCode: 'A' },
      ],
    }),
    /存在父子循环/,
  );
  await assert.rejects(
    executeLocodeArtifactTool(service, LOCODE_DICTIONARY_CREATE_TOOL_NAME, {
      catalogCode: 'DUPLICATE_TREE',
      catalogName: '重复编码树',
      catalogType: 'T',
      entries: [
        { dataCode: 'ROOT', dataValue: '根节点' },
        { dataCode: 'ROOT', dataValue: '重复根节点' },
      ],
    }),
    /duplicate dataCode: ROOT/,
  );
  const emptyCreated = (await executeLocodeArtifactTool(
    service,
    LOCODE_DICTIONARY_CREATE_TOOL_NAME,
    {
      catalogCode: 'EMPTY_DICT',
      catalogName: '空目录',
      catalogType: 'L',
      confirmWrite: true,
    },
    skillProvider,
  )) as Awaited<ReturnType<LocodeArtifactService['createDictionary']>>;
  assert.equal(emptyCreated.after?.entries.length, 0);
  const emptyTypeCorrected = (await executeLocodeArtifactTool(
    service,
    LOCODE_DICTIONARY_UPDATE_TOOL_NAME,
    {
      catalogCode: 'EMPTY_DICT',
      catalogType: 'T',
      confirmWrite: true,
    },
    skillProvider,
  )) as Awaited<ReturnType<LocodeArtifactService['updateDictionary']>>;
  assert.equal(emptyTypeCorrected.updated, true);
  assert.equal(emptyTypeCorrected.payload.catalogType, 'T');
  await assert.rejects(
    executeLocodeArtifactTool(service, LOCODE_DICTIONARY_UPDATE_TOOL_NAME, {
      catalogCode: 'SYSTEM_DICT',
      catalogDesc: '不允许',
    }),
    /系统或平台数据字典不允许/,
  );
  await assert.rejects(
    executeLocodeArtifactTool(service, LOCODE_DICTIONARY_CREATE_TOOL_NAME, {
      catalogCode: 'SYSTEM_DICT',
      catalogName: '全局冲突',
      catalogType: 'L',
    }),
    /编码已被系统或其他可见目录占用/,
  );

  failAssociationFor = 'PARTIAL_DICT';
  await assert.rejects(
    executeLocodeArtifactTool(
      service,
      LOCODE_DICTIONARY_CREATE_TOOL_NAME,
      {
        catalogCode: 'PARTIAL_DICT',
        catalogName: '部分成功',
        catalogType: 'L',
        confirmWrite: true,
      },
      skillProvider,
    ),
    (error: unknown) => {
      const partial = error as {
        name?: string;
        details?: {
          completedCount?: number;
          result?: { created?: boolean; association?: { associated?: boolean }; issues?: string[] };
        };
      };
      assert.equal(partial.name, 'LocodePartialWriteError');
      assert.equal(partial.details?.completedCount, 1);
      assert.equal(partial.details?.result?.created, true);
      assert.equal(partial.details?.result?.association?.associated, false);
      assert.match(partial.details?.result?.issues?.[0] ?? '', /未自动删除或回滚/);
      return true;
    },
  );
  assert.equal(catalogs.has('PARTIAL_DICT'), true);
  assert.equal(associations.has('PARTIAL_DICT'), false);

  failAssociationFor = '';
  const recovered = (await executeLocodeArtifactTool(
    service,
    LOCODE_DICTIONARY_CREATE_TOOL_NAME,
    {
      catalogCode: 'PARTIAL_DICT',
      catalogName: '部分成功',
      catalogType: 'L',
      confirmWrite: true,
    },
    skillProvider,
  )) as Awaited<ReturnType<LocodeArtifactService['createDictionary']>>;
  assert.equal(recovered.idempotent, true);
  assert.equal(recovered.created, false);
  assert.equal(recovered.association?.associated, true);
  assert.equal(associations.has('PARTIAL_DICT'), true);
  assert.equal(
    requests.filter(
      (request) =>
        request.method === 'POST' &&
        request.pathname.endsWith('/res/dict') &&
        request.body?.catalogCode === 'PARTIAL_DICT',
    ).length,
    1,
  );
});

test('Locode database data tools preview, write, and seed metadata-backed table rows', async () => {
  const requests: Array<{
    method: string;
    pathname: string;
    search: string;
    body?: unknown;
  }> = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, pathname: parsed.pathname, search: parsed.search, body });

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', appName: '测试应用', topUnit: 'UNIT1' },
      });
    }
    if (parsed.pathname.endsWith('/app/info/resources/services/app1')) {
      return jsonResponse({
        code: 0,
        data: { objList: [{ serviceId: 'db1', serviceName: '业务库', asDefault: 'T' }] },
      });
    }
    if (parsed.pathname.endsWith('/res/service')) {
      return jsonResponse({ code: 0, data: [] });
    }
    if (parsed.pathname.endsWith('/res/meta/tables/db1')) {
      return jsonResponse({
        code: 0,
        data: {
          objList: [
            { tableId: 'table1', tableName: 'CERT_APPLY', tableLabelName: '证书申请' },
            { tableId: 'table2', tableName: 'CERT_OWNER', tableLabelName: '证书持有人' },
          ],
        },
      });
    }
    if (
      parsed.pathname.endsWith('/res/meta/relations/table1') ||
      parsed.pathname.endsWith('/res/meta/relations/table2')
    ) {
      return jsonResponse({
        code: 0,
        data: {
          objList: [
            {
              relationId: 'rel-cert-owner',
              relationName: 'fk_cert_apply_owner',
              parentTableId: 'table2',
              parentTableName: 'CERT_OWNER',
              childTableId: 'table1',
              childTableName: 'CERT_APPLY',
              relationDetail: { OWNER_ID: 'OWNER_ID' },
            },
          ],
        },
      });
    }
    if (parsed.pathname.endsWith('/res/meta/table/table1')) {
      return jsonResponse({
        code: 0,
        data: { tableId: 'table1', tableName: 'CERT_APPLY', tableLabelName: '证书申请' },
      });
    }
    if (parsed.pathname.endsWith('/res/meta/table/table2')) {
      return jsonResponse({
        code: 0,
        data: { tableId: 'table2', tableName: 'CERT_OWNER', tableLabelName: '证书持有人' },
      });
    }
    if (parsed.pathname.endsWith('/res/meta/columns/table1')) {
      return jsonResponse({
        code: 0,
        data: {
          objList: [
            { columnName: 'CERT_NO', propertyName: 'certNo', primaryKey: true },
            { columnName: 'OWNER_ID', propertyName: 'ownerId' },
            { columnName: 'STATUS', propertyName: 'status' },
          ],
        },
      });
    }
    if (parsed.pathname.endsWith('/res/meta/columns/table2')) {
      return jsonResponse({
        code: 0,
        data: {
          objList: [
            { columnName: 'OWNER_ID', propertyName: 'ownerId', primaryKey: true },
            { columnName: 'OWNER_NAME', propertyName: 'ownerName' },
          ],
        },
      });
    }
    if (parsed.pathname.endsWith('/res/data/table1/list')) {
      return jsonResponse({
        code: 0,
        data: { objList: [{ certNo: 'ORD0001', ownerId: 'owner-1' }], pageDesc: { totalRows: 1 } },
      });
    }
    return jsonResponse({ code: 0, data: { success: true } });
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const rows = (await executeLocodeArtifactTool(service, LOCODE_DB_READ_TABLE_DATA_TOOL_NAME, {
    tableName: 'cert_apply',
    query: { ownerId: 'owner-1' },
  })) as Awaited<ReturnType<LocodeArtifactService['readDatabaseTableData']>>;
  assert.deepEqual(rows.rows, [{ certNo: 'ORD0001', ownerId: 'owner-1' }]);
  assert.equal(
    requests.some(
      (request) =>
        request.pathname.endsWith('/res/data/table1/list') &&
        request.search.includes('ownerId=owner-1'),
    ),
    true,
  );

  const preview = (await executeLocodeArtifactTool(service, LOCODE_DB_INSERT_TABLE_ROWS_TOOL_NAME, {
    tableName: 'cert_apply',
    rows: [{ CERT_NO: 'ORD0002', OWNER_ID: 'owner-1', STATUS: 'draft' }],
  })) as Awaited<ReturnType<LocodeArtifactService['insertDatabaseTableRows']>>;
  assert.equal(preview.requiresConfirmation, true);
  assert.equal(preview.confirmed, false);
  assert.equal(preview.preview[0]?.tableId, 'table1');
  assert.deepEqual(preview.preview[0]?.rows, [
    { certNo: 'ORD0002', ownerId: 'owner-1', status: 'draft' },
  ]);
  assert.equal(
    requests.some((request) => request.method === 'POST' && request.pathname.endsWith('/table1')),
    false,
  );

  const inserted = (await executeLocodeArtifactTool(
    service,
    LOCODE_DB_INSERT_TABLE_ROWS_TOOL_NAME,
    {
      tableName: 'cert_apply',
      rows: [{ CERT_NO: 'ORD0002', OWNER_ID: 'owner-1', STATUS: 'draft' }],
      confirmWrite: true,
    },
  )) as Awaited<ReturnType<LocodeArtifactService['insertDatabaseTableRows']>>;
  assert.equal(inserted.confirmed, true);
  assert.equal(inserted.written?.[0]?.rowCount, 1);
  const insertRequest = requests.find(
    (request) => request.method === 'POST' && request.pathname.endsWith('/res/data/table1'),
  );
  assert.deepEqual(insertRequest?.body, {
    certNo: 'ORD0002',
    ownerId: 'owner-1',
    status: 'draft',
  });

  await executeLocodeArtifactTool(service, LOCODE_DB_UPDATE_TABLE_ROWS_TOOL_NAME, {
    tableName: 'cert_apply',
    updates: [{ pk: { CERT_NO: 'ORD0002' }, values: { STATUS: 'approved' } }],
    confirmWrite: true,
  });
  const updateRequest = requests.find(
    (request) => request.method === 'PUT' && request.pathname.endsWith('/res/data/table1'),
  );
  assert.deepEqual(updateRequest?.body, { certNo: 'ORD0002', status: 'approved' });

  await executeLocodeArtifactTool(service, LOCODE_DB_DELETE_TABLE_ROWS_TOOL_NAME, {
    tableName: 'cert_apply',
    keys: [{ CERT_NO: 'ORD0002' }],
    confirmWrite: true,
  });
  assert.equal(
    requests.some(
      (request) =>
        request.method === 'DELETE' &&
        request.pathname.endsWith('/res/data/table1') &&
        request.search.includes('certNo=ORD0002'),
    ),
    true,
  );

  await executeLocodeArtifactTool(service, LOCODE_DB_SEED_MOCK_DATA_TOOL_NAME, {
    tables: [
      {
        tableName: 'cert_apply',
        rows: [{ _relationRefs: { CERT_OWNER: 'ownerA' }, CERT_NO: 'ORD0003', STATUS: 'draft' }],
      },
      {
        tableName: 'cert_owner',
        rows: [{ _mockRef: 'ownerA', OWNER_ID: 'owner-2', OWNER_NAME: '张三' }],
      },
    ],
    confirmWrite: true,
  });
  const seedWrites = requests.filter(
    (request) => request.method === 'POST' && request.pathname.includes('/res/data/table'),
  );
  assert.equal(seedWrites.at(-2)?.pathname.endsWith('/res/data/table2'), true);
  assert.deepEqual(seedWrites.at(-2)?.body, { ownerId: 'owner-2', ownerName: '张三' });
  assert.equal(seedWrites.at(-1)?.pathname.endsWith('/res/data/table1'), true);
  assert.deepEqual(seedWrites.at(-1)?.body, {
    certNo: 'ORD0003',
    ownerId: 'owner-2',
    status: 'draft',
  });
});

test('Locode database structure tools require confirmation before mutating table metadata', async () => {
  const requests: Array<{
    method: string;
    pathname: string;
    search: string;
    body?: unknown;
  }> = [];
  let storedDraft: Record<string, unknown> = {
    tableId: 'draft-users',
    tableName: 'users',
    tableLabelName: '用户表',
    tableComment: '用户资料',
    publishStatus: 'N',
    metadataJson: {
      indexes: [{ indexName: 'idx_users_code' }],
      columns: [],
    },
  };
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, pathname: parsed.pathname, search: parsed.search, body });

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', appName: '测试应用', topUnit: 'UNIT1' },
      });
    }
    if (parsed.pathname.endsWith('/app/info/resources/services/app1')) {
      return jsonResponse({
        code: 0,
        data: { objList: [{ serviceId: 'db1', serviceName: '业务库', asDefault: 'T' }] },
      });
    }
    if (parsed.pathname.endsWith('/res/service')) {
      return jsonResponse({ code: 0, data: [] });
    }
    if (parsed.pathname.endsWith('/res/table/list/db1')) {
      return jsonResponse({
        code: 0,
        data: {
          objList: [
            {
              tableId: 'draft-users',
              tableName: 'users',
              tableLabelName: '用户表',
              publishStatus: 'N',
            },
          ],
        },
      });
    }
    if (parsed.pathname.endsWith('/res/table/draft-users') && method === 'GET') {
      return jsonResponse({ code: 0, data: storedDraft });
    }
    if (parsed.pathname.endsWith('/res/table') && method === 'POST') {
      storedDraft = {
        ...(body as Record<string, unknown>),
        tableId: 'draft-users',
        publishStatus: 'N',
      };
      return jsonResponse({ code: 0, data: storedDraft });
    }
    if (parsed.pathname.endsWith('/res/table') && method === 'PUT') {
      storedDraft = body as Record<string, unknown>;
      return jsonResponse({ code: 0, data: storedDraft });
    }
    if (parsed.pathname.endsWith('/res/table/publish/sql/draft-users')) {
      return jsonResponse({
        code: 0,
        data: {
          resourceId: 'db1',
          draftTableId: 'draft-users',
          fingerprint: 'review',
          sql: ['alter table users add user_name varchar(64);'],
        },
      });
    }
    if (parsed.pathname.endsWith('/res/table/publish/draft-users') && method === 'POST') {
      return jsonResponse({ code: 0, data: { status: 'published' } });
    }
    if (parsed.pathname.endsWith('/res/meta/syncTables') && method === 'POST') {
      return jsonResponse({
        code: 0,
        data: {
          databaseId: 'db1',
          tables: [
            {
              tableName: 'users',
              metadataTableId: 'meta-users',
              draftTableId: 'draft-users',
              syncStatus: 'synced',
              physical: { tableName: 'users' },
              metadata: { tableId: 'meta-users', tableName: 'users' },
              draft: { tableId: 'draft-users', tableName: 'users', publishStatus: 'S' },
            },
          ],
        },
      });
    }
    if (parsed.pathname.endsWith('/res/meta/tables/db1')) {
      return jsonResponse({
        code: 0,
        data: {
          objList: [
            { tableId: 'meta-owner', tableName: 'CERT_OWNER', tableLabelName: '证书持有人' },
            { tableId: 'meta-apply', tableName: 'CERT_APPLY', tableLabelName: '证书申请' },
          ],
        },
      });
    }
    if (parsed.pathname.endsWith('/res/meta/relation') && method === 'POST') {
      return jsonResponse({
        code: 0,
        data: {
          relationId: 'rel-owner-apply',
          ...(body as Record<string, unknown>),
        },
      });
    }
    return jsonResponse({ code: 0, data: [] });
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const columns = [
    {
      columnName: 'id',
      fieldLabelName: 'ID',
      fieldType: 'long',
      maxLength: 18,
      primaryKey: true,
      mandatory: true,
      index: 1,
    },
  ];

  const createPreview = (await executeLocodeArtifactTool(
    service,
    LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME,
    { tableName: 'users', tableLabelName: '用户表', columns },
  )) as Awaited<ReturnType<LocodeArtifactService['createDatabaseDraftTable']>>;
  assert.equal(createPreview.requiresConfirmation, true);
  assert.equal(createPreview.confirmed, false);
  assert.equal(
    requests.some(
      (request) => request.method === 'POST' && request.pathname.endsWith('/res/table'),
    ),
    false,
  );

  const created = (await executeLocodeArtifactTool(
    service,
    LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME,
    {
      tableName: 'users',
      tableLabelName: '用户表',
      tableComment: '用户资料',
      columns,
      confirmWrite: true,
    },
  )) as Awaited<ReturnType<LocodeArtifactService['createDatabaseDraftTable']>>;
  assert.equal(created.confirmed, true);
  assert.equal(created.tableId, 'draft-users');
  const createRequest = requests.find(
    (request) => request.method === 'POST' && request.pathname.endsWith('/res/table'),
  );
  assert.deepEqual(createRequest?.body, {
    serviceId: 'db1',
    tableName: 'USERS',
    tableLabelName: '用户表',
    tableComment: '用户资料',
    tableType: 'T',
    metadataJson: {
      columns: columns.map((column) => ({
        ...column,
        columnName: column.columnName?.toUpperCase(),
      })),
    },
  });
  storedDraft = {
    ...storedDraft,
    metadataJson: {
      indexes: [{ indexName: 'idx_users_code' }],
      columns,
    },
  };

  await executeLocodeArtifactTool(service, LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME, {
    tableName: 'users',
    expectedFingerprint: 'baseline-1',
    columns: [{ ...columns[0], columnName: 'user_code', fieldLabelName: '用户编码' }],
    confirmWrite: true,
  });
  const updateRequest = requests.find(
    (request) => request.method === 'PUT' && request.pathname.endsWith('/res/table'),
  );
  assert.deepEqual((updateRequest?.body as { metadataJson?: unknown }).metadataJson, {
    indexes: [{ indexName: 'idx_users_code' }],
    columns: [{ ...columns[0], columnName: 'USER_CODE', fieldLabelName: '用户编码' }],
  });

  const sqlPreview = (await executeLocodeArtifactTool(
    service,
    LOCODE_DB_PREVIEW_PUBLISH_TABLE_SQL_TOOL_NAME,
    { tableName: 'users' },
  )) as Awaited<ReturnType<LocodeArtifactService['previewDatabasePublishTableSql']>>;
  assert.equal(sqlPreview.sql, 'alter table users add user_name varchar(64);');

  await assert.rejects(
    executeLocodeArtifactTool(service, LOCODE_DB_PREVIEW_PUBLISH_TABLE_SQL_TOOL_NAME, {
      tableId: 'metadata-users',
    }),
    /tableId must be the draft table ID \(draftTableId\), not the metadataTableId/,
  );

  const publishPreview = (await executeLocodeArtifactTool(
    service,
    LOCODE_DB_PUBLISH_TABLE_TOOL_NAME,
    { tableName: 'users' },
  )) as Awaited<ReturnType<LocodeArtifactService['publishDatabaseTable']>>;
  assert.equal(publishPreview.requiresConfirmation, true);
  assert.equal(
    requests.some(
      (request) =>
        request.method === 'POST' && request.pathname.endsWith('/res/table/publish/draft-users'),
    ),
    false,
  );

  await executeLocodeArtifactTool(service, LOCODE_DB_PUBLISH_TABLE_TOOL_NAME, {
    tableId: 'draft-users',
    fingerprint: 'review',
    confirmPublish: true,
  });
  assert.equal(
    requests.some(
      (request) =>
        request.method === 'POST' && request.pathname.endsWith('/res/table/publish/draft-users'),
    ),
    true,
  );

  const syncPreview = (await executeLocodeArtifactTool(service, LOCODE_DB_SYNC_METADATA_TOOL_NAME, {
    tableNames: [' users ', 'users'],
  })) as Awaited<ReturnType<LocodeArtifactService['syncDatabaseMetadata']>>;
  assert.equal(syncPreview.requiresConfirmation, true);

  await executeLocodeArtifactTool(service, LOCODE_DB_SYNC_METADATA_TOOL_NAME, {
    tableNames: [' users ', 'users'],
    confirmWrite: true,
  });
  const syncRequest = requests.find(
    (request) => request.method === 'POST' && request.pathname.endsWith('/res/meta/syncTables'),
  );
  assert.deepEqual(syncRequest?.body, { databaseId: 'db1', tableNames: ['users'] });

  const syncRequestCount = requests.filter(
    (request) => request.method === 'POST' && request.pathname.endsWith('/res/meta/syncTables'),
  ).length;
  await assert.rejects(
    executeLocodeArtifactTool(service, LOCODE_DB_SYNC_METADATA_TOOL_NAME, {
      tableNames: [],
      confirmWrite: true,
    }),
    /tableNames 至少需要包含一个有效表名/,
  );
  assert.equal(
    requests.filter(
      (request) => request.method === 'POST' && request.pathname.endsWith('/res/meta/syncTables'),
    ).length,
    syncRequestCount,
  );

  await executeLocodeArtifactTool(service, LOCODE_DB_SAVE_METADATA_RELATION_TOOL_NAME, {
    relationName: 'fk_owner_apply',
    parentTableName: 'cert_owner',
    childTableName: 'cert_apply',
    referenceColumns: [{ parentColumn: 'OWNER_ID', childColumn: 'OWNER_ID' }],
    relationComment: '持有人申请',
    confirmWrite: true,
  });
  const relationRequest = requests.find(
    (request) => request.method === 'POST' && request.pathname.endsWith('/res/meta/relation'),
  );
  assert.deepEqual(relationRequest?.body, {
    parentTableId: 'meta-owner',
    childTableId: 'meta-apply',
    relationName: 'fk_owner_apply',
    relationDetail: { OWNER_ID: 'OWNER_ID' },
    relationComment: '持有人申请',
  });
});

test('Locode metadata sync rejects empty and incomplete backend results', async () => {
  const syncBodies: unknown[] = [];
  let syncResult: unknown = { databaseId: 'db-sync', tables: [] };
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    if (parsed.pathname.endsWith('/app/info/app-sync')) {
      return jsonResponse({ code: 0, data: { generation: '7', applicationId: 'app-sync' } });
    }
    if (parsed.pathname.endsWith('/app/info/resources/services/app-sync')) {
      return jsonResponse({
        code: 0,
        data: { objList: [{ serviceId: 'db-sync', serviceName: '同步测试库', asDefault: 'T' }] },
      });
    }
    if (parsed.pathname.endsWith('/res/meta/syncTables') && method === 'POST') {
      syncBodies.push(init?.body ? JSON.parse(String(init.body)) : undefined);
      return jsonResponse({ code: 0, data: syncResult });
    }
    return jsonResponse({ code: 0, data: [] });
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app-sync',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app-sync', fetchImpl),
  });
  const sync = (tableNames: string[]) =>
    executeLocodeArtifactTool(service, LOCODE_DB_SYNC_METADATA_TOOL_NAME, {
      resourceId: 'db-sync',
      tableNames,
      confirmWrite: true,
    });

  await service.readDatabaseContext({ resourceId: 'db-sync' });

  await assert.rejects(sync([' ', '']), /tableNames 至少需要包含一个有效表名/);
  assert.equal(syncBodies.length, 0);

  await assert.rejects(sync(['TODO_MEETING']), /后台未返回任何表同步结果/);

  syncResult = {
    databaseId: 'db-sync',
    tables: [
      {
        tableName: 'TODO_MEETING',
        metadataTableId: null,
        syncStatus: 'physical_missing',
        physical: null,
        metadata: null,
      },
    ],
  };
  await assert.rejects(sync(['TODO_MEETING', 'TODO_ITEM']), (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.match(error.message, /TODO_MEETING: syncStatus=physical_missing/);
    assert.match(error.message, /TODO_MEETING: metadataTableId 为空/);
    assert.match(error.message, /TODO_MEETING: physical 为空/);
    assert.match(error.message, /TODO_MEETING: metadata 为空/);
    assert.match(error.message, /TODO_ITEM: 未返回同步结果/);
    return true;
  });

  syncResult = {
    databaseId: 'db-sync',
    tables: [
      {
        tableName: 'TODO_MEETING',
        metadataTableId: 'meta-meeting',
        syncStatus: 'synced',
        physical: {},
        metadata: {},
      },
    ],
  };
  await assert.rejects(sync(['TODO_MEETING']), (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.match(error.message, /TODO_MEETING: physical 为空/);
    assert.match(error.message, /TODO_MEETING: metadata 为空/);
    return true;
  });

  syncResult = {
    databaseId: 'db-sync',
    tables: [
      {
        tableName: 'TODO_MEETING',
        metadataTableId: 'meta-meeting',
        syncStatus: 'synced',
        physical: { tableName: 'TODO_MEETING' },
        metadata: { tableId: 'meta-meeting', tableName: 'TODO_MEETING' },
      },
      {
        tableName: 'TODO_ITEM',
        metadataTableId: 'meta-item',
        syncStatus: 'synced',
        physical: { tableName: 'TODO_ITEM' },
        metadata: { tableId: 'meta-item', tableName: 'TODO_ITEM' },
      },
    ],
  };
  const result = (await sync([' TODO_MEETING ', 'todo_meeting', 'TODO_ITEM'])) as Awaited<
    ReturnType<LocodeArtifactService['syncDatabaseMetadata']>
  >;
  assert.equal(result.confirmed, true);
  assert.deepEqual(syncBodies.at(-1), {
    databaseId: 'db-sync',
    tableNames: ['TODO_MEETING', 'TODO_ITEM'],
  });
});

test('metadata sync clears cached contexts before rejecting a partially failed result', async () => {
  let synced = false;
  let metadataTableListReads = 0;
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    if (parsed.pathname.endsWith('/app/info/resources/services/app-cache')) {
      return jsonResponse({
        code: 0,
        data: { objList: [{ serviceId: 'db-cache', serviceName: '缓存测试库', asDefault: 'T' }] },
      });
    }
    if (parsed.pathname.endsWith('/res/meta/tables/db-cache')) {
      metadataTableListReads += 1;
      return jsonResponse({
        code: 0,
        data: {
          objList: synced
            ? [{ tableId: 'meta-todo', tableName: 'TODO_ITEM', tableLabelName: '待办事项' }]
            : [],
        },
      });
    }
    if (parsed.pathname.endsWith('/res/meta/syncTables') && method === 'POST') {
      synced = true;
      return jsonResponse({
        code: 0,
        data: {
          databaseId: 'db-cache',
          tables: [
            {
              tableName: 'TODO_ITEM',
              metadataTableId: 'meta-todo',
              syncStatus: 'synced',
              physical: { tableName: 'TODO_ITEM' },
              metadata: { tableId: 'meta-todo', tableName: 'TODO_ITEM' },
            },
            {
              tableName: 'TODO_MISSING',
              metadataTableId: null,
              syncStatus: 'physical_missing',
              physical: null,
              metadata: null,
            },
          ],
        },
      });
    }
    if (parsed.pathname.endsWith('/res/meta/table/meta-todo')) {
      return jsonResponse({
        code: 0,
        data: { tableId: 'meta-todo', tableName: 'TODO_ITEM', tableLabelName: '待办事项' },
      });
    }
    if (parsed.pathname.endsWith('/res/meta/columns/meta-todo')) {
      return jsonResponse({
        code: 0,
        data: { objList: [{ columnName: 'ITEM_ID', propertyName: 'itemId' }] },
      });
    }
    return jsonResponse({ code: 0, data: [] });
  };
  const client = new LocodeBackendClient({
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app-cache', fetchImpl),
  });
  const databaseService = new LocodeDatabaseService({
    expectedGeneration: () => '7',
    applicationId: 'app-cache',
    client,
    getApplicationInfo: async () => ({ applicationId: 'app-cache', raw: {} }),
  });
  await databaseService.syncMetadata({ resourceId: 'db-cache', tableNames: ['TODO_ITEM'] });

  assert.equal(
    await databaseService.findMetadataTableContext({
      resourceId: 'db-cache',
      tableName: 'TODO_ITEM',
    }),
    undefined,
  );

  await assert.rejects(
    databaseService.syncMetadata({
      resourceId: 'db-cache',
      tableNames: ['TODO_ITEM', 'TODO_MISSING'],
      confirmWrite: true,
    }),
    /TODO_MISSING: syncStatus=physical_missing/,
  );
  const context = await databaseService.findMetadataTableContext({
    resourceId: 'db-cache',
    tableName: 'TODO_ITEM',
  });

  assert.equal(context?.tableId, 'meta-todo');
  assert.equal(context?.columns[0]?.propertyName, 'itemId');
  assert.equal(metadataTableListReads, 2);
});

test('Locode database context keeps tables when metadata relation lookup fails', async () => {
  const fetchImpl: typeof fetch = async (url) => {
    const parsed = new URL(String(url));

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', appName: '测试应用', topUnit: 'UNIT1' },
      });
    }
    if (parsed.pathname.endsWith('/app/info/resources/services/app1')) {
      return jsonResponse({
        code: 0,
        data: { objList: [{ serviceId: 'db1', serviceName: '业务库', asDefault: 'T' }] },
      });
    }
    if (parsed.pathname.endsWith('/res/service')) {
      return jsonResponse({ code: 0, data: [] });
    }
    if (parsed.pathname.endsWith('/res/meta/tables/db1')) {
      return jsonResponse({
        code: 0,
        data: {
          objList: [{ tableId: 'table1', tableName: 'CERT_APPLY', tableLabelName: '证书申请' }],
        },
      });
    }
    if (parsed.pathname.endsWith('/res/meta/relations/table1')) {
      return jsonResponse({ code: 500, message: 'relation service unavailable', data: null });
    }
    return jsonResponse({ code: 0, data: [] });
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const context = (await executeLocodeArtifactTool(
    service,
    LOCODE_DB_READ_CONTEXT_TOOL_NAME,
    {},
  )) as Awaited<ReturnType<LocodeArtifactService['readDatabaseContext']>>;

  assert.equal(context.context.tables.length, 1);
  assert.equal(context.context.relations, undefined);
  assert.match(context.issues.join('\n'), /关联关系/);
});

test('Locode file search, artifact diff, and Gateway run tools use backend drafts', async () => {
  const workspaceBackend = workspaceFixture({
    ...emptyFileTree(),
    nodes: [
      {
        id: 'api-node',
        remoteId: 'api1',
        type: 'file',
        fileType: 'api',
        name: '接口一',
        parentId: null,
        createdAt: 1,
        updatedAt: 1,
      },
    ],
  });
  const requests: Array<{ method: string; pathname: string; body?: unknown }> = [];
  const existingApiDoc = { ...apiDoc, id: 'api1', name: '接口一' };
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, pathname: parsed.pathname, body });
    const workspaceResponse = workspaceBackend(parsed.pathname, body);
    if (workspaceResponse) return workspaceResponse;

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', appName: '测试应用' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/list/app1')) {
      return jsonResponse({
        code: 0,
        data: [{ moduleId: 'mod1', applicationId: 'app1', moduleName: '接口模块' }],
      });
    }
    if (parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
      return jsonResponse({ code: 0, data: { locodeIde: { fileTree: emptyFileTree() } } });
    }
    if (parsed.pathname.endsWith('/page/info/draft/query')) {
      return jsonResponse({ code: 0, data: [{ pageId: 'page1', pageName: '页面一' }] });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/query')) {
      return jsonResponse({
        code: 0,
        data: [{ optApiId: 'api1', optName: '接口一', routeUrl: '/api/one' }],
      });
    }
    if (parsed.pathname.endsWith('/flow/define/draft/query')) {
      return jsonResponse({ code: 0, data: [] });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/api1')) {
      return jsonResponse({
        code: 0,
        data: {
          optApiId: 'api1',
          optName: '接口一',
          routeUrl: '/api/one',
          schemaProps: { gatewayEditorDocument: existingApiDoc },
        },
      });
    }
    if (parsed.pathname.endsWith('/dde/run/api1')) {
      return jsonResponse({ code: 0, data: { success: true, body } });
    }
    if (parsed.pathname.endsWith('/dde/meta/api1')) {
      return jsonResponse({
        code: 0,
        data: { optApiId: 'api1', requestBody: { schema: { type: 'object' } } },
      });
    }
    return jsonResponse({ code: 0, data: [] });
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const search = (await executeLocodeArtifactTool(service, LOCODE_FILE_SEARCH_TOOL_NAME, {
    query: '接口',
    fileType: 'api',
  })) as Awaited<ReturnType<LocodeArtifactService['searchFiles']>>;
  assert.equal(search.total, 1);
  assert.equal(search.results[0]?.fileId, 'api1');

  const diff = (await executeLocodeArtifactTool(service, LOCODE_ARTIFACT_DIFF_TOOL_NAME, {
    artifacts: [
      { fileType: 'api', fileId: 'api1', content: { ...existingApiDoc, name: '接口二' } },
    ],
  })) as Awaited<ReturnType<LocodeArtifactService['diffArtifacts']>>;
  assert.equal(diff[0]?.operation, 'update');
  assert.equal(diff[0]?.changed, true);
  assert.equal(
    diff[0]?.changes.some((change) => change.path === '$.name' && change.type === 'changed'),
    true,
  );

  const run = (await executeLocodeArtifactTool(service, LOCODE_GATEWAY_RUN_TOOL_NAME, {
    fileId: 'api-node',
    method: 'POST',
    body: { certNo: 'ORD0001' },
  })) as Awaited<ReturnType<LocodeArtifactService['runGateway']>>;
  assert.equal(run.status, 200);
  assert.equal(requests.filter((request) => request.pathname.endsWith('/dde/run/api1')).length, 1);
  assert.equal(
    requests.some((request) => request.pathname.endsWith('/dde/run/api-node')),
    false,
  );
  assert.deepEqual(run.data, { code: 0, data: { success: true, body: { certNo: 'ORD0001' } } });
  assert.equal(
    requests.some(
      (request) =>
        request.method === 'POST' &&
        request.pathname.endsWith('/dde/run/api1') &&
        (request.body as { certNo?: string }).certNo === 'ORD0001',
    ),
    true,
  );
});

test('Gateway run explicitly selects draft execution without publishing or changing the default', async () => {
  const requests: Array<{ path: string; method: string; body: unknown }> = [];
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis',
    fetchImpl: async (url, init) => {
      const resourceState = resourceWriteStateResponse(url, 'app1');
      if (resourceState) return resourceState;
      const path = new URL(String(url)).pathname;
      if (path.endsWith('/snapshot')) return workspaceFixture()(path)!;
      requests.push({
        path: new URL(String(url)).pathname,
        method: init?.method ?? 'GET',
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      if (path.endsWith('/dde/info/draft/api1') || path.endsWith('/dde/meta/api1')) {
        const requestBody = { schema: { type: 'object' } };
        return jsonResponse({
          code: 0,
          data: { optApiId: 'api1', requestBody, extProps: { requestBody } },
        });
      }
      return jsonResponse({ code: 0, data: { requestId: 'request-1' } });
    },
  });
  const body = { purpose: 'test purpose', lines: [{ quantity: 1.25 }] };
  const draft = (await executeLocodeArtifactTool(service, LOCODE_GATEWAY_RUN_TOOL_NAME, {
    fileId: 'api1',
    method: 'POST',
    mode: 'draft',
    body,
  })) as { mode?: string; status: number };
  const published = (await executeLocodeArtifactTool(service, LOCODE_GATEWAY_RUN_TOOL_NAME, {
    fileId: 'api1',
    method: 'POST',
    body,
  })) as { mode?: string; status: number };
  assert.deepEqual(requests, [
    { path: '/apis/dde/info/draft/api1', method: 'GET', body: undefined },
    { path: '/apis/dde/runDraft/api1', method: 'POST', body },
    { path: '/apis/dde/meta/api1', method: 'GET', body: undefined },
    { path: '/apis/dde/run/api1', method: 'POST', body },
  ]);
  assert.equal(draft.mode, 'draft');
  assert.equal(published.mode, 'published');
  await assert.rejects(
    () =>
      executeLocodeArtifactTool(service, LOCODE_GATEWAY_RUN_TOOL_NAME, {
        fileId: 'api1',
        mode: 'unknown',
      }),
    /mode/,
  );
  assert.equal(requests.length, 4);
});

test('Locode flow runtime tools list instances, instance graph, and logs', async () => {
  const requests: Array<{ method: string; pathname: string; search: string }> = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    requests.push({ method, pathname: parsed.pathname, search: parsed.search });

    if (parsed.pathname.endsWith('/flow/manager')) {
      assert.equal(parsed.searchParams.get('applicationId'), 'app1');
      return jsonResponse({
        code: 0,
        data: {
          objList: [{ flowInstId: 'inst1', flowName: '审批流程' }],
          pageDesc: { totalRows: 1, pageNo: 2, pageSize: 10 },
        },
      });
    }
    if (parsed.pathname.endsWith('/flow/manager/instance/inst1')) {
      return jsonResponse({
        code: 0,
        data: { flowInst: { flowInstId: 'inst1', instState: 'N' }, stageList: [] },
      });
    }
    if (parsed.pathname.endsWith('/flow/view/flowGraph/inst1')) {
      return jsonResponse({ code: 0, data: { nodes: [{ id: 'node1' }] } });
    }
    if (parsed.pathname.endsWith('/flow/view/nodes/inst1')) {
      return jsonResponse({ code: 0, data: [{ nodeInstId: 'nodeInst1' }] });
    }
    if (parsed.pathname.endsWith('/flow/manager/flowLogs/inst1')) {
      return jsonResponse({ code: 0, data: { objList: [{ message: 'started' }] } });
    }
    if (parsed.pathname.endsWith('/flow/manager/warnings/inst1')) {
      return jsonResponse({ code: 0, data: [{ message: 'warning' }] });
    }
    return jsonResponse({ code: 0, data: [] });
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const instances = (await executeLocodeArtifactTool(
    service,
    LOCODE_FLOW_LIST_INSTANCES_TOOL_NAME,
    { flowStatus: 'running', pageNo: 2 },
  )) as Awaited<ReturnType<LocodeArtifactService['listFlowInstances']>>;
  assert.equal(instances.total, 1);
  assert.equal(instances.rows[0]?.flowInstId, 'inst1');
  assert.equal(instances.pageNo, 2);
  assert.equal(
    requests.some(
      (request) =>
        request.pathname.endsWith('/flow/manager') && request.search.includes('flowStatus=running'),
    ),
    true,
  );

  const graph = (await executeLocodeArtifactTool(
    service,
    LOCODE_FLOW_GET_INSTANCE_GRAPH_TOOL_NAME,
    {
      flowInstId: 'inst1',
    },
  )) as Awaited<ReturnType<LocodeArtifactService['getFlowInstanceGraph']>>;
  assert.equal((graph.instance as { flowInst: { instState: string } }).flowInst.instState, 'N');
  assert.deepEqual(graph.graph, { nodes: [{ id: 'node1' }] });
  assert.deepEqual(graph.nodes, [{ nodeInstId: 'nodeInst1' }]);

  const logs = (await executeLocodeArtifactTool(service, LOCODE_FLOW_LIST_LOGS_TOOL_NAME, {
    flowInstId: 'inst1',
  })) as Awaited<ReturnType<LocodeArtifactService['listFlowLogs']>>;
  assert.equal(logs.kind, 'logs');
  assert.equal(logs.logs[0]?.message, 'started');

  const warnings = (await executeLocodeArtifactTool(service, LOCODE_FLOW_LIST_LOGS_TOOL_NAME, {
    kind: 'warnings',
    flowInstId: 'inst1',
  })) as Awaited<ReturnType<LocodeArtifactService['listFlowLogs']>>;
  assert.equal(warnings.logs[0]?.message, 'warning');
  const observedRequests = requests.length;
  await assert.rejects(
    service.listFlowInstances({ applicationId: 'other-app' }),
    /application identity/,
  );
  assert.equal(requests.length, observedRequests, 'another application is rejected before IO');
});

test('Locode menu list normalizes backend module tree', async () => {
  const requests: Array<{ method: string; pathname: string; search: string }> = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    requests.push({ method, pathname: parsed.pathname, search: parsed.search });

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', topUnit: 'UNIT1' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/list/app1')) {
      return jsonResponse({
        code: 0,
        data: [
          {
            moduleId: 'root',
            applicationId: 'app1',
            moduleName: '根菜单',
            preModuleId: 'app1',
            orderInd: 1,
            isInToolbar: 'T',
          },
          {
            moduleId: 'child',
            applicationId: 'app1',
            moduleName: '子菜单',
            preModuleId: 'root',
            pageCode: 'page1',
            orderInd: 1,
            isInToolbar: 'F',
          },
        ],
      });
    }
    return jsonResponse({ code: 0, data: [] });
  };

  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const result = await executeLocodeArtifactTool(service, LOCODE_MENU_LIST_TOOL_NAME, {});

  const tree = result as Awaited<ReturnType<LocodeArtifactService['listMenus']>>;
  assert.equal(tree.menus[0]?.moduleId, 'root');
  assert.equal(tree.menus[0]?.parentId, null);
  assert.equal(tree.menus[0]?.children?.[0]?.moduleId, 'child');
  assert.equal(tree.menus[0]?.children?.[0]?.visible, false);
  assert.equal(
    requests.some(
      (request) =>
        request.pathname.endsWith('/app/module/list/app1') &&
        request.search.includes('onlyMenu=true'),
    ),
    true,
  );
});

test('Locode menu create stages then commits module without placeholder API', async () => {
  const requests: Array<{ method: string; pathname: string; body?: unknown }> = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, pathname: parsed.pathname, body });

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', appName: '测试应用', topUnit: 'UNIT1' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/list/app1')) {
      return jsonResponse({
        code: 0,
        data: [
          {
            moduleId: 'root',
            applicationId: 'app1',
            moduleName: '根菜单',
            preModuleId: 'app1',
            orderInd: 1,
          },
        ],
      });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/module/new1')) {
      return jsonResponse({ code: 0, data: [] });
    }
    return jsonResponse({ code: 0, data: body ?? {} });
  };

  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const stage = (await executeLocodeArtifactTool(service, LOCODE_MENU_STAGE_TOOL_NAME, {
    operations: [
      {
        action: 'create',
        moduleId: 'new1',
        moduleName: '新增菜单',
        parentId: 'root',
        pageCode: 'page1',
      },
    ],
  })) as Awaited<ReturnType<LocodeArtifactService['stageMenuOperations']>>;

  assert.equal(stage.ok, true);
  assert.ok(stage.stageId);

  await service.commitMenuStage(stage.stageId!);

  const moduleWrite = requests.find(
    (request) => request.method === 'POST' && request.pathname.endsWith('/app/module'),
  );
  assert.equal((moduleWrite?.body as { moduleId?: string }).moduleId, 'new1');
  assert.equal((moduleWrite?.body as { preModuleId?: string }).preModuleId, 'root');
  assert.equal((moduleWrite?.body as { moduleType?: string }).moduleType, 'O');
  assert.equal((moduleWrite?.body as { isInToolbar?: string }).isInToolbar, 'T');

  assert.equal(
    requests.some((request) => request.pathname.includes('/dde/')),
    false,
  );
});

test('Locode menu update commits module changes without changing APIs', async () => {
  const requests: Array<{ method: string; pathname: string; body?: unknown }> = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, pathname: parsed.pathname, body });

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', topUnit: 'UNIT1' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/list/app1')) {
      return jsonResponse({
        code: 0,
        data: [
          {
            moduleId: 'menu1',
            applicationId: 'app1',
            moduleName: '旧菜单',
            preModuleId: 'app1',
            pageCode: 'oldPage',
            orderInd: 1,
          },
        ],
      });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/module/menu1')) {
      return jsonResponse({
        code: 0,
        data: [
          { optApiId: 'menu1show', moduleId: 'menu1', createTime: '2026-06-01T00:00:00.000Z' },
        ],
      });
    }
    return jsonResponse({ code: 0, data: body ?? {} });
  };

  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const stage = await service.stageMenuOperations([
    { action: 'update', moduleId: 'menu1', moduleName: '新菜单', pageCode: 'newPage' },
  ]);
  assert.equal(stage.ok, true);
  await service.commitMenuStage(stage.stageId!);

  const moduleWrite = requests.find(
    (request) => request.method === 'PUT' && request.pathname.endsWith('/app/module'),
  );
  assert.equal((moduleWrite?.body as { moduleName?: string }).moduleName, '新菜单');
  assert.equal((moduleWrite?.body as { pageCode?: string }).pageCode, 'newPage');

  assert.equal(
    requests.some((request) => request.pathname.includes('/dde/')),
    false,
  );
});

test('Locode menu delete deletes modules bottom-up without recycling artifacts', async () => {
  const requests: Array<{ method: string; pathname: string; body?: unknown }> = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, pathname: parsed.pathname, body });

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', topUnit: 'UNIT1' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/list/app1')) {
      return jsonResponse({
        code: 0,
        data: [
          {
            moduleId: 'root',
            applicationId: 'app1',
            moduleName: '根菜单',
            preModuleId: 'app1',
            orderInd: 1,
          },
          {
            moduleId: 'child',
            applicationId: 'app1',
            moduleName: '子菜单',
            preModuleId: 'root',
            orderInd: 1,
          },
        ],
      });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/module/root')) {
      return jsonResponse({ code: 0, data: [{ optApiId: 'rootshow', moduleId: 'root' }] });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/module/child')) {
      return jsonResponse({
        code: 0,
        data: [
          { optApiId: 'api1', moduleId: 'child' },
          { optApiId: 'childshow', moduleId: 'child' },
        ],
      });
    }
    if (parsed.pathname.endsWith('/page/info/draft/module/root')) {
      return jsonResponse({ code: 0, data: [] });
    }
    if (parsed.pathname.endsWith('/page/info/draft/module/child')) {
      return jsonResponse({ code: 0, data: [{ pageId: 'page1', moduleId: 'child' }] });
    }
    if (parsed.pathname.endsWith('/sys/power/rolePower/api/rootshow')) {
      return jsonResponse({ code: 0, data: [{ roleCode: 'admin', optApiId: 'rootshow' }] });
    }
    if (parsed.pathname.endsWith('/sys/power/rolePower/api/childshow')) {
      return jsonResponse({ code: 0, data: [{ roleCode: 'operator', optApiId: 'childshow' }] });
    }
    if (parsed.pathname.endsWith('/sys/power/rolePower/api/api1')) {
      return jsonResponse({ code: 0, data: [] });
    }
    return jsonResponse({ code: 0, data: body ?? {} });
  };

  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const stage = await service.stageMenuOperations([{ action: 'delete', moduleId: 'root' }]);
  assert.equal(stage.ok, true);
  assert.deepEqual(stage.preview[0]?.cascade?.menuIds, ['root', 'child']);
  assert.deepEqual(stage.preview[0]?.cascade?.pageIds, []);
  assert.deepEqual(stage.preview[0]?.cascade?.apiIds, []);

  await service.commitMenuStage(stage.stageId!);

  assert.equal(
    requests.some(
      (request) =>
        request.pathname.includes('/dde/') ||
        request.pathname.includes('/page/') ||
        request.pathname.includes('/sys/power/'),
    ),
    false,
  );

  const childDeleteIndex = requests.findIndex(
    (request) => request.method === 'DELETE' && request.pathname.endsWith('/app/module/child'),
  );
  const rootDeleteIndex = requests.findIndex(
    (request) => request.method === 'DELETE' && request.pathname.endsWith('/app/module/root'),
  );
  assert.ok(childDeleteIndex >= 0);
  assert.ok(rootDeleteIndex > childDeleteIndex);
});

test('Locode menu validation rejects invalid move and sibling sort batches', async () => {
  const fetchImpl: typeof fetch = async (url) => {
    const parsed = new URL(String(url));
    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', topUnit: 'UNIT1' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/list/app1')) {
      return jsonResponse({
        code: 0,
        data: [
          { moduleId: 'root', applicationId: 'app1', moduleName: '根菜单', preModuleId: 'app1' },
          { moduleId: 'child', applicationId: 'app1', moduleName: '子菜单', preModuleId: 'root' },
          {
            moduleId: 'sibling',
            applicationId: 'app1',
            moduleName: '同级菜单',
            preModuleId: 'app1',
          },
        ],
      });
    }
    return jsonResponse({ code: 0, data: [] });
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const moveValidation = await service.validateMenuOperations([
    { action: 'move', moduleId: 'root', parentId: 'child' },
  ]);
  assert.equal(moveValidation.ok, false);
  assert.match(moveValidation.issues[0]?.message ?? '', /descendants/);

  const sortValidation = await service.validateMenuOperations([
    { action: 'sort', parentId: null, orderedModuleIds: ['root'] },
  ]);
  assert.equal(sortValidation.ok, false);
  assert.match(sortValidation.issues[0]?.message ?? '', /every direct sibling/);
});

test('Locode file tree tools list and commit staged rename operations', async () => {
  const requests: Array<{ method: string; pathname: string; body?: unknown }> = [];
  let manifestPutAttempts = 0;
  let tableDesign: Record<string, unknown> = {
    locodeIde: {
      fileTree: {
        version: 1,
        applicationId: 'app1',
        updatedAt: '2026-06-17T10:00:00.000Z',
        nodes: [
          {
            id: 'dir1',
            type: 'directory',
            name: '页面',
            parentId: null,
            createdAt: 1,
            updatedAt: 1,
          },
          {
            id: 'file1',
            type: 'file',
            fileType: 'page',
            name: '首页',
            parentId: 'dir1',
            remoteId: 'page1',
            remoteModuleId: 'app1_files',
            createdAt: 2,
            updatedAt: 2,
          },
        ],
        tombstones: [],
      },
    },
  };
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, pathname: parsed.pathname, body });

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', topUnit: 'UNIT1' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/list/app1')) {
      return jsonResponse({
        code: 0,
        data: [
          { moduleId: 'app1_files', applicationId: 'app1', moduleName: '内部文件模块（勿删）' },
          { moduleId: 'app1_flow', applicationId: 'app1', moduleName: '内部流程模块（勿删）' },
        ],
      });
    }
    if (method === 'GET' && parsed.pathname.endsWith('/app/workspace/app1/snapshot')) {
      return jsonResponse({
        code: 0,
        data: {
          mode: 'v2',
          generation: '7',
          revision: '1',
          fileTree: readRecord(tableDesign.locodeIde).fileTree,
        },
      });
    }
    if (method === 'POST' && parsed.pathname.endsWith('/app/workspace/app1/commit')) {
      manifestPutAttempts += 1;
      if (manifestPutAttempts === 1) {
        tableDesign = {
          locodeIde: {
            fileTree: applyWorkspaceOperations(
              readRecord(tableDesign.locodeIde).fileTree,
              body.operations,
            ),
          },
        };
        return new Response(JSON.stringify({ code: 500, message: 'manifest unavailable' }), {
          status: 500,
          headers: { 'content-type': 'application/json' },
        });
      }
      tableDesign = {
        locodeIde: {
          fileTree: applyWorkspaceOperations(
            readRecord(tableDesign.locodeIde).fileTree,
            body.operations,
          ),
        },
      };
      return jsonResponse({ code: 0, data: { status: 'committed', revision: '2' } });
    }
    if (method === 'GET' && parsed.pathname.includes('/operations/')) {
      const frozen = requests.find((r) => r.pathname.endsWith('/commit'))!.body as Record<
        string,
        unknown
      >;
      return jsonResponse({
        code: 0,
        data: {
          status: 'committed',
          applicationId: 'app1',
          operationId: frozen.operationId,
          result: {
            status: 'committed',
            applicationId: 'app1',
            operationId: frozen.operationId,
            transactionId: frozen.transactionId,
            generation: '7',
            revision: '2',
          },
        },
      });
    }
    if (method === 'GET' && parsed.pathname.endsWith('/page/info/draft/page1')) {
      return jsonResponse({
        code: 0,
        data: {
          pageId: 'page1',
          pageName: '首页',
          pageDefinition: {
            id: 'page',
            component: 'Container',
            props: {},
            children: [],
          },
          dataStructure: {},
        },
      });
    }
    return jsonResponse({ code: 0, data: body ?? {} });
  };

  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const tree = (await executeLocodeArtifactTool(service, LOCODE_FILE_TREE_LIST_TOOL_NAME, {})) as {
    nodes: Array<{ id: string; path: string }>;
  };
  assert.equal(tree.nodes.find((node) => node.id === 'file1')?.path, '/页面/首页.page.json');

  const stage = (await executeLocodeArtifactTool(service, LOCODE_FILE_OPERATION_STAGE_TOOL_NAME, {
    operations: [{ action: 'rename', nodeId: 'file1', newName: '新首页' }],
  })) as Awaited<ReturnType<LocodeArtifactService['stageFileOperations']>>;

  assert.equal(stage.ok, true);
  assert.ok(stage.stageId);
  await assert.rejects(
    () => service.commitFileOperationStage(stage.stageId!),
    /manifest unavailable/,
  );
  const committed = await service.commitFileOperationStage(stage.stageId!);

  const pageWrites = requests.filter(
    (request) => request.method === 'PUT' && request.pathname.endsWith('/page/info/draft'),
  );
  assert.equal(pageWrites.length, 0);
  const commits = requests.filter((request) => request.pathname.endsWith('/commit'));
  assert.equal(readRecord(readCommitOperations(commits[0]!.body)[0]!.draft).pageName, '新首页');
  assert.equal(commits.length, 1);
  assert.equal(requests.filter((r) => r.pathname.includes('/operations/')).length, 1);
  assert.equal(
    requests.filter(
      (request) =>
        request.method === 'POST' && request.pathname.endsWith('/page/info/publish/page1'),
    ).length,
    0,
  );
  assert.equal(manifestPutAttempts, 1);
  const locodeIde = tableDesign.locodeIde as { fileTree?: { nodes?: Array<{ name?: string }> } };
  assert.equal(committed.revision, '2');
  assert.equal(locodeIde.fileTree?.nodes?.find((node) => node.name === '新首页')?.name, '新首页');
});

test('Locode V2 staged copy retry does not duplicate an already committed copy', async () => {
  const requests: Array<{ method: string; pathname: string; body?: unknown }> = [];
  let workspaceRevision = '1';
  let workspaceCommitAttempts = 0;
  let workspaceManifest: Record<string, unknown> = {
    version: 1,
    applicationId: 'app1',
    updatedAt: '2026-06-17T10:00:00.000Z',
    nodes: [
      {
        id: 'dir1',
        type: 'directory',
        name: '页面',
        parentId: null,
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'file1',
        type: 'file',
        fileType: 'page',
        name: '首页',
        parentId: 'dir1',
        remoteId: 'page1',
        remoteModuleId: 'app1_files',
        createdAt: 2,
        updatedAt: 2,
      },
    ],
    tombstones: [],
  };
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, pathname: parsed.pathname, body });

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', topUnit: 'UNIT1' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/list/app1')) {
      return jsonResponse({
        code: 0,
        data: [
          { moduleId: 'app1_files', applicationId: 'app1', moduleName: '内部文件模块（勿删）' },
          { moduleId: 'app1_flow', applicationId: 'app1', moduleName: '内部流程模块（勿删）' },
        ],
      });
    }
    if (method === 'GET' && parsed.pathname.endsWith('/app/workspace/app1/snapshot')) {
      return jsonResponse({
        code: 0,
        data: {
          applicationId: 'app1',
          mode: 'v2',
          generation: '7',
          revision: workspaceRevision,
          minRetainedRevision: '0',
          fileTree: workspaceManifest,
        },
      });
    }
    if (method === 'GET' && parsed.pathname.endsWith('/page/info/draft/page1')) {
      return jsonResponse({
        code: 0,
        data: {
          pageId: 'page1',
          pageName: '首页',
          pageDefinition: {
            id: 'page',
            component: 'Container',
            props: {},
            children: [],
          },
          dataStructure: {},
        },
      });
    }
    if (method === 'GET' && parsed.pathname.includes('/operations/')) {
      const frozen = requests.find((r) => r.pathname.endsWith('/commit'))!.body as Record<
        string,
        unknown
      >;
      return jsonResponse({
        code: 0,
        data: {
          status: 'committed',
          applicationId: 'app1',
          operationId: frozen.operationId,
          result: {
            status: 'committed',
            applicationId: 'app1',
            operationId: frozen.operationId,
            transactionId: frozen.transactionId,
            generation: '7',
            revision: workspaceRevision,
          },
        },
      });
    }
    if (method === 'POST' && parsed.pathname.endsWith('/app/workspace/app1/commit')) {
      const commitBody = body as {
        operationId?: string;
        transactionId?: string;
        operations?: Array<{ manifest?: Record<string, unknown> }>;
      };
      workspaceManifest = applyWorkspaceOperations(workspaceManifest, commitBody.operations!);
      workspaceRevision = String(Number(workspaceRevision) + 1);
      workspaceCommitAttempts += 1;
      if (workspaceCommitAttempts === 1) {
        return new Response(
          JSON.stringify({ code: 500, message: 'workspace commit response lost' }),
          {
            status: 500,
            headers: { 'content-type': 'application/json' },
          },
        );
      }
      return jsonResponse({
        code: 0,
        data: {
          status: 'committed',
          applicationId: 'app1',
          operationId: commitBody.operationId,
          transactionId: commitBody.transactionId,
          revision: workspaceRevision,
          fileTree: workspaceManifest,
        },
      });
    }
    return jsonResponse({ code: 0, data: body ?? {} });
  };

  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });
  const stage = await service.stageFileOperations([{ action: 'copy', nodeId: 'file1' }]);
  const copiedNodeId = stage.preview[0]?.createdNodeIds?.[0];
  assert.equal(stage.ok, true);
  assert.ok(stage.stageId);
  assert.ok(copiedNodeId);

  await assert.rejects(
    () => service.commitFileOperationStage(stage.stageId!),
    /workspace commit response lost/,
  );
  const retried = await service.commitFileOperationStage(stage.stageId!);

  assert.equal(retried.status, 'completed');
  assert.equal(workspaceCommitAttempts, 1);
  const manifestNodes = workspaceManifest.nodes as Array<{ id?: string }>;
  assert.equal(manifestNodes.filter((node) => node.id === copiedNodeId).length, 1);
  assert.equal(
    requests.filter(
      (request) => request.method === 'POST' && request.pathname.endsWith('/page/info/draft'),
    ).length,
    0,
  );
  assert.equal(
    requests.filter(
      (request) =>
        request.method === 'POST' &&
        request.pathname.endsWith(`/page/info/publish/${copiedNodeId}`),
    ).length,
    0,
  );
  const workspaceCommits = requests.filter(
    (request) =>
      request.method === 'POST' && request.pathname.endsWith('/app/workspace/app1/commit'),
  );
  assert.equal(workspaceCommits.length, 1);
  assert.equal(requests.filter((r) => r.pathname.includes('/operations/')).length, 1);
  assert.equal(readRecord(workspaceCommits[0]?.body).expectedGeneration, '7');
});

test('Locode V2 artifact commit reports the backend workspace revision', async () => {
  const requests: Array<{ method: string; pathname: string; body?: unknown }> = [];
  const statusPosts: unknown[] = [];
  const manifest = {
    version: 1,
    applicationId: 'app1',
    updatedAt: '2026-06-17T10:00:00.000Z',
    nodes: [],
    tombstones: [],
  };
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (parsed.origin === 'https://status.example') {
      statusPosts.push(body);
      return jsonResponse({ ok: true });
    }
    requests.push({ method, pathname: parsed.pathname, body });
    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', topUnit: 'UNIT1' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/list/app1')) {
      return jsonResponse({
        code: 0,
        data: [
          { moduleId: 'app1_files', applicationId: 'app1' },
          { moduleId: 'app1_flow', applicationId: 'app1' },
        ],
      });
    }
    if (method === 'GET' && parsed.pathname.endsWith('/app/workspace/app1/snapshot')) {
      return jsonResponse({
        code: 0,
        data: { mode: 'v2', generation: '7', revision: '7', fileTree: manifest },
      });
    }
    if (method === 'POST' && parsed.pathname.endsWith('/app/workspace/app1/commit')) {
      return jsonResponse({ code: 0, data: { status: 'committed', revision: '8' } });
    }
    if (parsed.pathname.endsWith('/page/info/draft')) {
      return jsonResponse({ code: 0, data: body });
    }
    if (parsed.pathname.endsWith('/page/info/publish/page-v2')) {
      return jsonResponse({ code: 0, data: { published: true } });
    }
    return jsonResponse({ code: 0, data: [] });
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    mcpStatusUrl: 'https://status.example/api/agent/mcp/status',
    mcpStatusScope: 'scope-v2',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });
  const stage = await service.stageArtifacts([
    {
      fileType: 'page',
      fileId: 'page-v2',
      content: { ...pageDoc, id: 'page-v2' },
    },
  ]);
  const committed = await service.commitStage(stage.stageId!);
  assert.equal(committed.revision, '8');
  const workspaceChange = (
    statusPosts[0] as {
      workspaceChange?: { fileTreeRevision?: string; fileTreeUpdatedAt?: string };
    }
  ).workspaceChange;
  assert.equal(workspaceChange?.fileTreeRevision, '8');
  assert.notEqual(workspaceChange?.fileTreeRevision, workspaceChange?.fileTreeUpdatedAt);
  assert.equal(
    requests.filter((request) => request.pathname.endsWith('/app/workspace/app1/commit')).length,
    1,
  );
});

test('Locode file operations create directories sequentially and preserve canonical file names', async () => {
  const harness = createV2FileOperationHarness([
    testFileNode('page1', '同名', 'page'),
    testFileNode('api1', '同名', 'api'),
    testFileNode('page2', '其他页面', 'page'),
  ]);

  const duplicate = await harness.service.validateFileOperations([
    { action: 'rename', nodeId: 'page2', newName: '同名' },
  ]);
  assert.equal(duplicate.ok, false);
  assert.match(duplicate.issues[0]?.message ?? '', /同名\.page\.json/);

  const operations = [
    { action: 'mkdir', newName: '业务目录' },
    { action: 'mkdir', newName: '保留空目录' },
    { action: 'move', nodeId: 'page1', targetParentPath: '/业务目录' },
    { action: 'move', nodeId: 'api1', targetParentPath: '/业务目录' },
  ] as const;
  const validation = await harness.service.validateFileOperations([...operations]);
  assert.equal(validation.ok, true, JSON.stringify(validation.issues));
  const stage = await harness.service.stageFileOperations([...operations]);
  assert.equal(stage.ok, true, JSON.stringify(stage.issues));
  assert.equal(stage.baseRevision, '1');
  assert.equal(stage.preview.length, operations.length);
  assert.equal(stage.preview[0]?.createdNodeIds?.length, 1);

  const committed = await harness.service.commitFileOperationStage(stage.stageId!);
  assert.equal(committed.revision, '2');
  const manifestNodes = harness.getManifestNodes();
  const businessDirectory = manifestNodes.find(
    (node) => node.type === 'directory' && node.name === '业务目录',
  );
  assert.ok(businessDirectory);
  assert.equal(
    manifestNodes.filter((node) => node.parentId === businessDirectory.id && node.name === '同名')
      .length,
    2,
  );
  assert.equal(
    manifestNodes.some((node) => node.type === 'directory' && node.name === '保留空目录'),
    true,
  );

  const tree = await harness.service.listFileTree();
  assert.deepEqual(tree.workspaceSync, { mode: 'v2', revision: '2' });
});

test('Locode file operations remove only empty directories', async () => {
  const harness = createV2FileOperationHarness([
    testDirectoryNode('empty', '空目录'),
    testDirectoryNode('non-empty', '非空目录'),
    testFileNode('child', '子文件', 'page', 'non-empty'),
  ]);

  const invalid = await harness.service.validateFileOperations([
    { action: 'rmdir', nodeId: 'non-empty' },
  ]);
  assert.equal(invalid.ok, false);
  assert.match(invalid.issues[0]?.message ?? '', /empty|空/);

  const stage = await harness.service.stageFileOperations([{ action: 'rmdir', nodeId: 'empty' }]);
  assert.equal(stage.ok, true, JSON.stringify(stage.issues));
  assert.equal(stage.preview[0]?.action, 'rmdir');
  assert.equal(stage.preview[0]?.targetParentPath, '/');

  const committed = await harness.service.commitFileOperationStage(stage.stageId!);
  assert.equal(committed.revision, '2');
  const nodes = harness.getManifestNodes();
  assert.equal(
    nodes.some((node) => node.id === 'empty'),
    false,
  );
  assert.equal(
    nodes.some((node) => node.id === 'non-empty'),
    true,
  );
  assert.equal(
    nodes.some((node) => node.id === 'child'),
    true,
  );
  assert.equal(
    harness.requests.filter(
      (request) => request.method === 'POST' && request.pathname.endsWith('/commit'),
    ).length,
    1,
  );
});

test('Locode file operations commit 38 directories and 184 moves as one V2 replacement', async () => {
  const fileNodes = Array.from({ length: 184 }, (_, index) =>
    testFileNode(`file-${index}`, `文件${index}`, 'page'),
  );
  const harness = createV2FileOperationHarness(fileNodes);
  const directoryNames = Array.from({ length: 38 }, (_, index) => `业务目录${index}`);
  const operations = [
    ...directoryNames.map((newName) => ({ action: 'mkdir' as const, newName })),
    ...fileNodes.map((node, index) => ({
      action: 'move' as const,
      nodeId: node.id as string,
      targetParentPath: `/${directoryNames[index % directoryNames.length]}`,
    })),
  ];

  const stage = await harness.service.stageFileOperations(operations);
  assert.equal(stage.ok, true, JSON.stringify(stage.issues));
  assert.equal(stage.preview.length, 222);
  await harness.service.commitFileOperationStage(stage.stageId!);

  const commits = harness.requests.filter((request) => request.pathname.endsWith('/commit'));
  assert.equal(commits.length, 1);
  const commitOperations = (commits[0]?.body as { operations?: unknown[] }).operations;
  assert.equal(commitOperations?.length, 1);
  assert.equal((commitOperations?.[0] as { kind?: string }).kind, 'replaceManifest');
  const nodes = harness.getManifestNodes();
  assert.equal(nodes.filter((node) => node.type === 'directory').length, 38);
  assert.equal(nodes.filter((node) => node.type === 'file').length, 184);
  assert.equal(nodes.filter((node) => node.type === 'file' && node.parentId === null).length, 0);
});

test('Locode file move applies afterNodeId ordering and rejects a non-sibling anchor', async () => {
  const harness = createV2FileOperationHarness([
    testDirectoryNode('target', '目标目录'),
    { ...testFileNode('a', 'A', 'page', 'target'), sortOrder: 0 },
    { ...testFileNode('b', 'B', 'page', 'target'), sortOrder: 1000 },
    { ...testFileNode('c', 'C', 'page', 'target'), sortOrder: 2000 },
    testFileNode('moving', 'M', 'page'),
    testFileNode('other-root', '根节点', 'page'),
  ]);

  const invalid = await harness.service.validateFileOperations([
    {
      action: 'move',
      nodeId: 'moving',
      targetParentId: 'target',
      afterNodeId: 'other-root',
    },
  ]);
  assert.equal(invalid.ok, false);
  assert.match(invalid.issues[0]?.message ?? '', /afterNodeId/);

  const stage = await harness.service.stageFileOperations([
    { action: 'move', nodeId: 'moving', targetParentId: 'target', afterNodeId: 'b' },
  ]);
  assert.equal(stage.ok, true, JSON.stringify(stage.issues));
  await harness.service.commitFileOperationStage(stage.stageId!);

  const tree = await harness.service.listFileTree();
  const children = tree.nodes
    .filter((node) => node.parentId === 'target')
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  assert.deepEqual(
    children.map((node) => node.id),
    ['a', 'b', 'moving', 'c'],
  );
  assert.equal(tree.nodes.find((node) => node.id === 'moving')?.sortOrder, 1500);
});

test('Locode V2 file operation stage refuses a stale workspace revision before commit', async () => {
  const harness = createV2FileOperationHarness([]);
  const stage = await harness.service.stageFileOperations([
    { action: 'mkdir', newName: '不会覆盖并发修改' },
  ]);
  assert.equal(stage.ok, true);
  harness.advanceRevision();

  await assert.rejects(
    () => harness.service.commitFileOperationStage(stage.stageId!),
    /FILE_OPERATION_STAGE_STALE/,
  );
  assert.equal(
    harness.requests.filter((request) => request.pathname.endsWith('/commit')).length,
    0,
  );
});

test('Locode file tree rejects unavailable Workspace endpoints without legacy fallback', async () => {
  let legacyReads = 0;
  const createService = (snapshotStatus: 404 | 403) =>
    new LocodeArtifactService({
      projectGeneration: '7',
      applicationId: 'app1',
      baseUrl: 'https://locode.example',
      apiPrefix: '/apis/locode',
      fetchImpl: async (url) => {
        const resourceState = resourceWriteStateResponse(url, 'app1');
        if (resourceState) return resourceState;
        const path = new URL(String(url)).pathname;
        if (path.endsWith('/app/info/app1')) {
          return jsonResponse({ code: 0, data: { generation: '7', applicationId: 'app1' } });
        }
        if (path.endsWith('/app/workspace/app1/snapshot')) {
          return new Response(JSON.stringify({ error: 'workspace unavailable' }), {
            status: snapshotStatus,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (path.endsWith('/app/module/tableDesign/app1_files')) {
          legacyReads += 1;
          return jsonResponse({ code: 0, data: { locodeIde: { fileTree: emptyFileTree() } } });
        }
        return jsonResponse({ code: 0, data: {} });
      },
    });

  await assert.rejects(() => createService(404).listFileTree(), /workspace unavailable/);
  assert.equal(legacyReads, 0);

  legacyReads = 0;
  await assert.rejects(() => createService(403).listFileTree(), /workspace unavailable/);
  assert.equal(legacyReads, 0);
});

test('LocodeArtifactService no longer stores MCP heartbeat in tableDesign', async () => {
  const requests: Array<{ method: string; pathname: string; body?: unknown }> = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, pathname: parsed.pathname, body });

    if (method === 'GET' && parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
      return jsonResponse({
        code: 0,
        data: {
          locodeIde: {
            fileTree: {
              version: 1,
              updatedAt: '2026-06-17T10:00:00.000Z',
              nodes: [],
              tombstones: [],
            },
            mcpConnections: {
              version: 1,
              updatedAt: '2026-06-17T10:00:00.000Z',
              clients: {
                old: {
                  clientName: 'Old Client',
                  source: 'stdio',
                  lastSeenAt: '2026-06-17T10:00:00.000Z',
                },
              },
            },
          },
          otherDesign: { preserved: true },
        },
      });
    }
    return jsonResponse({ code: 0, data: body ?? {} });
  };

  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    mcpClientName: 'Codex Desktop',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  await service.recordMcpHeartbeat({
    source: 'stdio',
    lastToolName: 'mcp__locode_context__get',
  });

  assert.equal(
    requests.some(
      (request) =>
        request.method === 'PUT' && request.pathname.endsWith('/app/module/tableDesign/app1_files'),
    ),
    false,
  );
});

test('LocodeArtifactService posts realtime MCP status when configured', async () => {
  const statusPosts: Array<{ body: unknown; headers: Headers }> = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (parsed.hostname === 'status.example') {
      statusPosts.push({ body, headers: new Headers(init?.headers) });
      return jsonResponse({ ok: true });
    }
    if (method === 'GET' && parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
      return jsonResponse({ code: 0, data: { locodeIde: {} } });
    }
    return jsonResponse({ code: 0, data: body ?? {} });
  };

  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    mcpClientName: 'Codex Desktop',
    mcpStatusUrl: 'https://status.example/api/agent/mcp/status',
    mcpStatusScope: 'scope-user-app',
    auth: { kind: 'bearer', token: 'loc_pat_status-must-not-see.secret' },
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  await service.recordMcpHeartbeat({
    source: 'stdio',
    lastToolName: 'mcp__locode_context__get',
  });

  assert.equal(statusPosts.length, 1);
  const body = statusPosts[0]!.body as Record<string, unknown>;
  assert.equal(body.applicationId, 'app1');
  assert.equal(body.statusScope, 'scope-user-app');
  assert.equal(typeof body.clientId, 'string');
  assert.equal(body.clientName, 'Codex Desktop');
  assert.equal(body.source, 'stdio');
  assert.equal(body.active, true);
  assert.equal(body.lastToolName, 'context_get');
  assert.equal(typeof body.lastSeenAt, 'string');
  assert.equal(typeof body.lastActivityAt, 'string');
  assert.equal(statusPosts[0]!.headers.has('Authorization'), false);
  assert.equal(statusPosts[0]!.headers.has('x-auth-token'), false);
  assert.equal(JSON.stringify(body).includes('loc_pat_status-must-not-see.secret'), false);
});

test('LocodeArtifactService does not report status without an isolated status scope', async () => {
  let statusPosts = 0;
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    mcpStatusUrl: 'https://status.example/api/agent/mcp/status',
    fetchImpl: async () => {
      statusPosts += 1;
      return jsonResponse({ ok: true });
    },
  });

  await service.recordMcpHeartbeat({ source: 'stdio', lastToolName: 'context_get' });

  assert.equal(statusPosts, 0);
});

test('LocodeArtifactService reports plain heartbeat only through realtime status', async () => {
  const statusPosts: Record<string, unknown>[] = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    if (parsed.hostname === 'status.example') {
      statusPosts.push(init?.body ? JSON.parse(String(init.body)) : {});
      return jsonResponse({ ok: true });
    }
    return jsonResponse({ code: 0, data: {} });
  };

  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    mcpClientName: 'Codex Desktop',
    mcpStatusUrl: 'https://status.example/api/agent/mcp/status',
    mcpStatusScope: 'scope-user-app',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  await service.recordMcpHeartbeat({
    source: 'stdio',
    lastToolName: 'mcp__locode_context__get',
  });
  await service.recordMcpHeartbeat({ source: 'stdio' });
  assert.equal(statusPosts.length, 2);
  assert.equal(statusPosts[0]?.active, true);
  assert.equal(statusPosts[0]?.lastToolName, 'context_get');
  assert.equal(statusPosts[1]?.active, false);
  assert.equal(statusPosts[1]?.lastToolName, undefined);
});

test('LocodeArtifactService ignores MCP heartbeat write failures', async () => {
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: async () => jsonResponse({ code: 500, message: '写入失败', data: null }),
  });

  await assert.doesNotReject(() => service.recordMcpHeartbeat({ source: 'stdio' }));
});

test('LocodeArtifactService validates, stages, and commits page/api/flow drafts', async () => {
  const workspaceBackend = workspaceFixture();
  const requests: Array<{ method: string; pathname: string; body?: unknown }> = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, pathname: parsed.pathname, body });
    const workspaceResponse = workspaceBackend(parsed.pathname, body);
    if (workspaceResponse) return workspaceResponse;

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', appName: '测试应用', topUnit: 'UNIT1' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/list/app1')) {
      return jsonResponse({
        code: 0,
        data: [
          { moduleId: 'app1_files', applicationId: 'app1', moduleName: '内部文件模块（勿删）' },
          { moduleId: 'app1_flow', applicationId: 'app1', moduleName: '内部流程模块（勿删）' },
        ],
      });
    }
    if (
      parsed.pathname.endsWith('/page/info/draft') ||
      parsed.pathname.endsWith('/dde/info/draft') ||
      parsed.pathname.endsWith('/flow/define/draft')
    ) {
      return jsonResponse({ code: 0, data: body });
    }
    if (parsed.pathname.includes('/publish/')) {
      return jsonResponse({ code: 0, data: { published: true } });
    }
    return jsonResponse({ code: 0, data: [] });
  };

  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });
  const validation = service.validateArtifacts([
    { fileType: 'page', content: pageDoc },
    { fileType: 'api', content: apiDoc },
    { fileType: 'flow', content: flowDoc },
  ]);
  assert.equal(validation.ok, true);
  assert.equal(
    service.validateArtifacts([
      {
        fileType: 'page',
        content: {
          ...pageDoc,
          id: 'a0000004',
          body: [{ id: 'root', component: 'Container', children: [] }],
        },
      },
    ]).ok,
    true,
  );

  const stage = await service.stageArtifacts([
    {
      fileType: 'page',
      content: pageDoc,
    },
    {
      fileType: 'api',
      content: apiDoc,
    },
    { fileType: 'flow', content: flowDoc },
  ]);
  assert.equal(stage.ok, true);
  assert.ok(stage.stageId);

  const commit = await service.commitStage(stage.stageId!);
  assert.equal(commit.committed.length, 3);
  const requestCountAfterCommit = requests.length;
  const replay = await service.commitStage(stage.stageId!);
  assert.equal(replay.replayed, true);
  assert.equal(replay.status, 'completed');
  assert.equal(requests.length, requestCountAfterCommit);

  const pageWrite = {
    method: 'POST',
    body: readCommitDraft(
      requests.find((request) => request.pathname.endsWith('/commit'))?.body,
      'page',
    ),
  };
  const apiWrite = {
    method: 'POST',
    body: readCommitDraft(
      requests.find((request) => request.pathname.endsWith('/commit'))?.body,
      'api',
    ),
  };
  const flowWrite = {
    method: 'POST',
    body: readCommitDraft(
      requests.find((request) => request.pathname.endsWith('/commit'))?.body,
      'flow',
    ),
  };
  const pagePublish = requests.find((request) =>
    request.pathname.endsWith('/page/info/publish/a0000001'),
  );
  const apiPublish = requests.find((request) =>
    request.pathname.endsWith('/dde/info/publish/a0000002'),
  );
  const flowPublish = requests.find((request) =>
    request.pathname.endsWith('/flow/define/publish/a0000003'),
  );
  assert.equal(pageWrite?.method, 'POST');
  assert.equal(apiWrite?.method, 'POST');
  assert.equal(flowWrite?.method, 'POST');
  assert.equal(pagePublish, undefined);
  assert.equal(apiPublish, undefined);
  assert.equal(flowPublish, undefined);
  assert.equal(
    commit.committed.every((item) => !item.published),
    true,
  );
  assert.equal((pageWrite?.body as { pageId?: string }).pageId, 'a0000001');
  assert.equal((apiWrite?.body as { optApiId?: string }).optApiId, 'a0000002');
  assert.equal((flowWrite?.body as { flowCode?: string }).flowCode, 'a0000003');
  assert.equal((apiWrite?.body as { routeUrl?: string }).routeUrl, '/test/list');
  assert.equal((apiWrite?.body as { taskType?: string }).taskType, 'G');
  const apiFlowNodes = (apiWrite?.body as { dataOptDescJson?: { nodes?: unknown[] } })
    .dataOptDescJson?.nodes as Array<Record<string, unknown>>;
  assert.equal(apiFlowNodes[0]?.type, 'start');
  assert.equal(apiFlowNodes[1]?.type, 'results');
  assert.deepEqual(apiFlowNodes[0]?.callParams, {});
  assert.deepEqual(
    (apiWrite?.body as { schemaProps?: { gatewayEditorDocument?: unknown } }).schemaProps
      ?.gatewayEditorDocument,
    apiDoc,
  );
  const flowJsonDesc = (
    flowWrite?.body as {
      flowJsonDesc?: { nodeList?: Array<Record<string, unknown>>; transList?: unknown[] };
    }
  ).flowJsonDesc;
  assert.deepEqual(flowJsonDesc?.transList, [
    {
      transId: 'edge-start-end',
      editorTransId: 'edge-start-end',
      startNodeId: 'node-start',
      endNodeId: 'node-end',
      editorLayout: flowDoc.edges[0]!.layout,
    },
  ]);
  assert.deepEqual(flowJsonDesc?.nodeList?.[0], {
    nodeId: 'node-start',
    editorLabel: '开始',
    nodeName: '开始',
    nodeCode: 'node-start',
    nodeType: 'A',
    iconPos: { x: 80, y: 120 },
  });
});

test('LocodeArtifactService submits unindexed flow drafts through workspace upsert', async () => {
  const workspaceBackend = workspaceFixture();
  const requests: Array<{ path: string; body: unknown }> = [];
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    fetchImpl: async (url, init) => {
      const resourceState = resourceWriteStateResponse(url, 'app1');
      if (resourceState) return resourceState;
      const path = new URL(String(url)).pathname;
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ path, body });
      const response = workspaceBackend(path, body);
      if (response) return response;
      if (path.endsWith('/app/info/app1'))
        return jsonResponse({ code: 0, data: { generation: '7', applicationId: 'app1' } });
      return jsonResponse({ code: 0, data: [] });
    },
  });
  const stage = await service.stageArtifacts([{ fileType: 'flow', content: flowDoc }]);
  assert.equal(stage.ok, true);
  const result = await service.commitStage(stage.stageId!);
  const writes = requests.filter((request) => request.body);
  assert.equal(writes.length, 1);
  assert.equal(readCommitOperations(writes[0]!.body)[0]!.kind, 'upsert');
  assert.equal(readCommitOperations(writes[0]!.body)[0]!.remoteId, flowDoc.id);
  assert.equal(result.committed[0]!.published, false);
});

test('LocodeArtifactService submits unindexed api drafts through workspace upsert', async () => {
  const workspaceBackend = workspaceFixture();
  const requests: Array<{ path: string; body: unknown }> = [];
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    fetchImpl: async (url, init) => {
      const resourceState = resourceWriteStateResponse(url, 'app1');
      if (resourceState) return resourceState;
      const path = new URL(String(url)).pathname;
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ path, body });
      const response = workspaceBackend(path, body);
      if (response) return response;
      if (path.endsWith('/app/info/app1'))
        return jsonResponse({ code: 0, data: { generation: '7', applicationId: 'app1' } });
      if (path.endsWith('/app/module/list/app1'))
        return jsonResponse({
          code: 0,
          data: [
            {
              applicationId: 'app1',
              moduleId: 'native-common',
              moduleName: '通用模块',
              moduleType: 'C',
            },
          ],
        });
      return jsonResponse({ code: 0, data: [] });
    },
  });
  assert.equal((await service.getContext()).defaultModuleIds.api, 'native-common');
  const stage = await service.stageArtifacts([{ fileType: 'api', content: apiDoc }]);
  assert.equal(stage.ok, true);
  const result = await service.commitStage(stage.stageId!);
  const writes = requests.filter((request) => request.body);
  assert.equal(writes.length, 1);
  assert.equal(readCommitOperations(writes[0]!.body)[0]!.kind, 'upsert');
  assert.equal(readCommitOperations(writes[0]!.body)[0]!.remoteId, apiDoc.id);
  assert.equal(readCommitDraft(writes[0]!.body, 'api').moduleId, 'native-common');
  assert.equal(result.committed[0]!.published, false);
});

test('LocodeArtifactService defaults only to one native C module in the current application', async () => {
  for (const modules of [
    [
      {
        applicationId: 'app1',
        moduleId: 'existing-native-C',
        moduleName: '通用模块',
        moduleType: 'C',
      },
    ],
    [{ applicationId: 'other', moduleId: 'foreign-C', moduleName: '外部模块', moduleType: 'C' }],
    [
      { applicationId: 'app1', moduleId: 'common-one', moduleName: '通用一', moduleType: 'C' },
      { applicationId: 'app1', moduleId: 'common-two', moduleName: '通用二', moduleType: 'C' },
    ],
  ]) {
    const workspaceBackend = workspaceFixture();
    const service = new LocodeArtifactService({
      projectGeneration: '7',
      applicationId: 'app1',
      baseUrl: 'https://locode.example',
      fetchImpl: async (url) => {
        const resourceState = resourceWriteStateResponse(url, 'app1');
        if (resourceState) return resourceState;
        const path = new URL(String(url)).pathname;
        const workspaceResponse = workspaceBackend(path);
        if (workspaceResponse) return workspaceResponse;
        if (path.endsWith('/app/info/app1'))
          return jsonResponse({ code: 0, data: { generation: '7', applicationId: 'app1' } });
        if (path.endsWith('/app/module/list/app1')) return jsonResponse({ code: 0, data: modules });
        return jsonResponse({ code: 0, data: [] });
      },
    });
    assert.equal(
      (await service.getContext()).defaultModuleIds.api,
      modules.length === 1 && modules[0]!.applicationId === 'app1'
        ? modules[0]!.moduleId
        : undefined,
    );
  }
});

test('LocodeArtifactService stages and saves explicitly confirmed react-page drafts', async () => {
  const projectModules = { './detail.tsx': 'export const Detail = () => null;' };
  const workspaceBackend = workspaceFixture();
  const requests: Array<{ method: string; pathname: string; body?: unknown }> = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, pathname: parsed.pathname, body });
    const workspaceResponse = workspaceBackend(parsed.pathname, body);
    if (workspaceResponse) return workspaceResponse;

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', appName: '测试应用', topUnit: 'UNIT1' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/list/app1')) {
      return jsonResponse({
        code: 0,
        data: [
          { moduleId: 'app1_files', applicationId: 'app1', moduleName: '内部文件模块（勿删）' },
        ],
      });
    }
    if (method === 'GET' && parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
      return jsonResponse({ code: 0, data: { locodeIde: { fileTree: emptyFileTree() } } });
    }
    if (parsed.pathname.endsWith('/page/info/draft/react-page-1')) {
      return jsonResponse({
        code: 0,
        data: {
          pageId: 'react-page-1',
          pageName: '报销单',
          dataStructure: { params: { recordId: 'default-record' } },
          pageDefinition: {
            paramsSchema: { recordId: { kind: 'string', required: true } },
            body: { id: 'root', component: 'Container', children: [] },
            config: {
              type: 'react-page',
              version: 1,
              source: reactPageSource,
              modules: projectModules,
            },
          },
        },
      });
    }
    if (parsed.pathname.endsWith('/page/info/draft')) {
      return jsonResponse({
        code: 0,
        data: { ...(body as Record<string, unknown>), lastUpdateTime: '2026-06-30 10:00:00' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
      return jsonResponse({ code: 0, data: body });
    }
    if (method === 'POST' && parsed.pathname.endsWith('/page/info/publish/react-page-1')) {
      return jsonResponse({ code: 0, data: { pageId: 'react-page-1' } });
    }
    return jsonResponse({ code: 0, data: [] });
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const stage = await service.stageArtifacts([
    {
      fileType: 'react-page',
      fileId: 'react-page-1',
      name: '报销单',
      path: '报销/报销单.page.tsx',
      source: reactPageSource,
      modules: projectModules,
      codePageUseCase: 'explicit-user-confirmed',
      content: {
        params: { recordId: 'default-record' },
        paramsSchema: { recordId: { kind: 'string', required: true } },
      },
    },
  ]);
  assert.equal(stage.ok, true);
  assert.ok(stage.stageId);
  assert.equal(stage.artifacts[0]?.fileType, 'react-page');
  assert.equal(stage.artifacts[0]?.path, '报销/报销单.page.tsx');

  const commit = await service.commitStage(stage.stageId!);
  assert.equal(commit.committed[0]?.published, false);

  const commitBody = requests.find((request) => request.pathname.endsWith('/commit'))!.body;
  const operations = readCommitOperations(commitBody);
  const pageWrite = {
    method: 'POST',
    body: readCommitDraft(commitBody, 'react-page'),
  };
  assert.equal(pageWrite?.method, 'POST');
  const pageDefinition = (pageWrite?.body as { pageDefinition?: Record<string, unknown> })
    .pageDefinition;
  const config = pageDefinition?.config as
    | { type?: string; source?: string; modules?: Record<string, string> }
    | undefined;
  assert.ok(isRecord(pageWrite.body.pageDefinition));
  assert.ok(isRecord(pageWrite.body.dataStructure));
  assert.equal(Object.hasOwn(pageWrite.body, 'appPageDefinition'), false);
  assert.equal(config?.type, 'react-page');
  assert.equal(config?.source, reactPageSource);
  assert.deepEqual(config?.modules, projectModules);
  assert.deepEqual(pageDefinition?.paramsSchema, { recordId: { kind: 'string', required: true } });
  assert.deepEqual(readRecord(pageWrite.body.dataStructure).params, { recordId: 'default-record' });

  const fileTree = { nodes: operations.map((op) => op.node) };
  assert.equal(
    fileTree?.nodes?.some(
      (node) =>
        isRecord(node) &&
        node.type === 'file' &&
        node.fileType === 'react-page' &&
        node.remoteId === 'react-page-1',
    ),
    true,
  );
  assert.equal(
    requests.some(
      (request) =>
        request.method === 'POST' && request.pathname.endsWith('/page/info/publish/react-page-1'),
    ),
    false,
  );

  const read = await service.readFile({ fileId: 'react-page-1', fileType: 'react-page' });
  assert.equal(read.source, reactPageSource);
  assert.deepEqual(read.modules, projectModules);
  assert.deepEqual(read.content?.params, { recordId: 'default-record' });
  const update = await service.stageArtifacts([
    {
      fileType: 'react-page',
      fileId: 'react-page-1',
      name: '报销单',
      source: `${reactPageSource}\n`,
      codePageUseCase: 'explicit-user-confirmed',
    },
  ]);
  assert.equal(update.ok, true);
  await service.commitStage(update.stageId!);
  const lastWrite = requests.filter((request) => request.pathname.endsWith('/commit')).at(-1)!.body;
  const updatedDraft = readCommitDraft(lastWrite, 'react-page');
  const updatedDefinition = readRecord(updatedDraft.pageDefinition);
  assert.ok(isRecord(updatedDraft.dataStructure));
  assert.equal(Object.hasOwn(updatedDraft, 'appPageDefinition'), false);
  assert.equal(readRecord(updatedDefinition.config).source, `${reactPageSource}\n`);
  assert.deepEqual(readRecord(updatedDraft.dataStructure).params, read.content?.params);
  assert.deepEqual(updatedDefinition.paramsSchema, read.content?.paramsSchema);
  assert.deepEqual(readRecord(updatedDefinition.config).modules, projectModules);
  const unchanged = await service.diffArtifacts({
    artifacts: [{ fileType: 'react-page', fileId: 'react-page-1', source: reactPageSource }],
  });
  assert.equal(unchanged[0]?.changed, false);
  const metadataDiff = await service.diffArtifacts({
    artifacts: [
      {
        fileType: 'react-page',
        fileId: 'react-page-1',
        source: reactPageSource,
        content: { params: { recordId: 'changed' } },
      },
    ],
  });
  assert.equal(metadataDiff[0]?.changed, true);
  const diff = await service.diffArtifacts({
    artifacts: [
      {
        fileType: 'react-page',
        fileId: 'react-page-1',
        name: '报销单',
        source: reactPageSource,
        modules: { './detail.tsx': 'export const Detail = () => 42;' },
        codePageUseCase: 'explicit-user-confirmed',
      },
    ],
  });
  assert.equal(diff[0]?.changed, true);
});

test('LocodeArtifactService creates and updates page drafts with object JSON columns and opaque script strings', async () => {
  const workspaceBackend = workspaceFixture();
  const writes: Array<Record<string, unknown>> = [];
  let storedDraft: Record<string, unknown> | undefined;
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    fetchImpl: withResourceWriteState('app1', async (url, init) => {
      const path = new URL(String(url)).pathname;
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      if (path.endsWith('/commit')) {
        writes.push(body);
        storedDraft = readCommitDraft(body, 'page');
      }
      const workspaceResponse = workspaceBackend(path, body);
      if (workspaceResponse) return workspaceResponse;
      if (path.endsWith('/app/info/app1')) {
        return jsonResponse({ code: 0, data: { generation: '7', applicationId: 'app1' } });
      }
      if (path.endsWith('/page/info/draft/query')) {
        return jsonResponse({
          code: 0,
          data: storedDraft ? [{ pageId: 'object-page', pageName: 'Object page' }] : [],
        });
      }
      if (path.endsWith('/page/info/draft/object-page')) {
        return jsonResponse({ code: 0, data: { ...storedDraft, appPageDefinition: null } });
      }
      return jsonResponse({ code: 0, data: [] });
    }),
  });
  const script = 'return "a\\\\b";\r\n// {"optional":null} remains source text\r\n';
  const content = {
    id: 'object-page',
    name: 'Object page',
    body: { id: 'root', component: 'Container', props: { script }, children: [] },
    params: { recordId: 'created', optional: null },
    state: { selection: { default: null } },
  };
  const created = await service.stageArtifacts([{ fileType: 'page', content }]);
  assert.equal(created.ok, true);
  assert.equal(created.artifacts[0]?.operation, 'create');
  await service.commitStage(created.stageId!);
  const updated = await service.stageArtifacts([
    {
      fileType: 'page',
      content: { ...content, params: { ...content.params, recordId: 'updated' } },
    },
  ]);
  assert.equal(updated.ok, true);
  assert.equal(updated.artifacts[0]?.operation, 'update');
  await service.commitStage(updated.stageId!);
  assert.equal(writes.length, 2);
  for (const [index, write] of writes.entries()) {
    const draft = readCommitDraft(write, 'page');
    const definition = readRecord(draft.pageDefinition);
    const structure = readRecord(draft.dataStructure);
    assert.deepEqual(definition.body, content.body);
    assert.deepEqual(structure.params, {
      recordId: index === 0 ? 'created' : 'updated',
      optional: null,
    });
    assert.deepEqual(structure.state, content.state);
    assert.equal(Object.hasOwn(draft, 'appPageDefinition'), false);
  }
  const reopened = await service.readFile({ fileId: 'object-page', fileType: 'page' });
  assert.deepEqual(reopened.content?.body, content.body);
  assert.deepEqual(reopened.content?.params, { recordId: 'updated', optional: null });
  assert.deepEqual(reopened.content?.state, content.state);
});

test('LocodeArtifactService rejects react-page drafts without explicit code opt-in', () => {
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: async () => jsonResponse({ code: 0, data: [] }),
  });

  const validation = service.validateArtifacts([
    {
      fileType: 'react-page',
      name: '报销单',
      source: reactPageSource,
    },
  ]);

  assert.equal(validation.ok, false);
  assert.match(validation.issues.map((issue) => issue.message).join('\n'), /codePageUseCase/);
});

test('LocodeArtifactService creates missing fileId drafts and updates shared file tree', async () => {
  const workspaceBackend = workspaceFixture({
    ...emptyFileTree(),
    nodes: [
      {
        id: 'empty-dir',
        type: 'directory',
        name: '保留空目录',
        parentId: null,
        createdAt: 1,
        updatedAt: 1,
      },
    ],
  });
  const requests: Array<{ method: string; pathname: string; body?: unknown }> = [];
  const statusPosts: unknown[] = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (parsed.hostname === 'status.example') {
      statusPosts.push(body);
      return jsonResponse({ ok: true });
    }
    requests.push({ method, pathname: parsed.pathname, body });
    const workspaceResponse = workspaceBackend(parsed.pathname, body);
    if (workspaceResponse) return workspaceResponse;

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', appName: '测试应用', topUnit: 'UNIT1' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/list/app1')) {
      return jsonResponse({
        code: 0,
        data: [
          { moduleId: 'app1_files', applicationId: 'app1', moduleName: '内部文件模块（勿删）' },
          { moduleId: 'app1_flow', applicationId: 'app1', moduleName: '内部流程模块（勿删）' },
        ],
      });
    }
    if (method === 'GET' && parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
      return jsonResponse({
        code: 0,
        data: {
          schemaVersion: 7,
          locodeIde: {
            customIndex: { keep: true },
            testCenterStats: {
              version: 1,
              statsByTargetId: { api1: { total: 3 } },
            },
            fileTree: {
              version: 1,
              applicationId: 'app1',
              updatedAt: '2026-06-16T10:12:10.615Z',
              nodes: [
                {
                  id: 'empty-dir',
                  type: 'directory',
                  name: '保留空目录',
                  parentId: null,
                  createdAt: 1,
                  updatedAt: 1,
                },
              ],
              tombstones: [
                {
                  id: 'page1',
                  remoteId: 'page1',
                  fileType: 'page',
                  deletedAt: '2026-06-16T10:12:10.614Z',
                },
              ],
            },
          },
        },
      });
    }
    if (parsed.pathname.endsWith('/page/info/draft')) {
      return jsonResponse({
        code: 0,
        data: { ...(body as Record<string, unknown>), lastUpdateTime: '2026-06-17 10:30:00' },
      });
    }
    if (parsed.pathname.endsWith('/page/info/publish/page1')) {
      return jsonResponse({ code: 0, data: { published: true } });
    }
    if (parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
      return jsonResponse({ code: 0, data: body });
    }
    return jsonResponse({ code: 0, data: [] });
  };

  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    mcpStatusUrl: 'https://status.example/api/agent/mcp/status',
    mcpStatusScope: 'scope-user-app',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const stage = await service.stageArtifacts([
    {
      fileType: 'page',
      fileId: 'page1',
      moduleId: 'business-module',
      path: '目录/页面一.page.json',
      content: { ...pageDoc, id: 'page1', name: '页面一' },
    },
  ]);
  assert.equal(stage.ok, true);
  assert.equal(stage.artifacts[0]?.operation, 'create');
  assert.equal(stage.artifacts[0]?.moduleId, 'business-module');
  const result = await service.commitStage(stage.stageId!);
  const writes = requests.filter((request) => request.body);
  assert.equal(writes.length, 1);
  const operations = readCommitOperations(writes[0]!.body);
  const directoryNode = readRecord(operations[0]!.node);
  const pageNode = readRecord(operations[1]!.node);
  assert.equal(directoryNode.name, '目录');
  assert.equal(pageNode.parentId, directoryNode.id);
  assert.equal(pageNode.remoteId, 'page1');
  assert.equal(readRecord(operations[1]!.draft).moduleId, 'business-module');
  const tree = await service.listFileTree();
  assert.ok(tree.nodes.some((node) => node.id === 'empty-dir'));
  assert.equal(statusPosts.length, 1);
  const status = readRecord(statusPosts[0]);
  assert.equal(readRecord(status.workspaceChange).fileTreeRevision, result.revision);
  assert.equal(status.applicationId, 'app1');
  assert.equal(status.statusScope, 'scope-user-app');
});

test('LocodeArtifactService keeps module grouping independent from workspace display paths', async () => {
  const workspaceBackend = workspaceFixture();
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    fetchImpl: async (url) => {
      const resourceState = resourceWriteStateResponse(url, 'app1');
      if (resourceState) return resourceState;
      const path = new URL(String(url)).pathname;
      const response = workspaceBackend(path);
      if (response) return response;
      if (path.endsWith('/app/info/app1'))
        return jsonResponse({ code: 0, data: { generation: '7', applicationId: 'app1' } });
      if (path.endsWith('/app/module/list/app1'))
        return jsonResponse({
          code: 0,
          data: [
            {
              moduleId: 'business',
              applicationId: 'app1',
              moduleName: 'Business',
              pageCode: 'page1',
            },
          ],
        });
      if (path.endsWith('/page/info/draft/query'))
        return jsonResponse({ code: 0, data: [{ pageId: 'page1', pageName: 'Page' }] });
      return jsonResponse({ code: 0, data: [] });
    },
  });
  const context = await service.getContext();
  assert.equal(context.artifacts[0]?.path, '未归类/Page.page.json');
  assert.equal(context.artifacts[0]?.moduleId, undefined);
  const stage = await service.stageArtifacts([
    {
      fileType: 'page',
      fileId: 'page1',
      moduleId: 'business',
      path: 'Design/Page.page.json',
      content: { ...pageDoc, id: 'page1' },
    },
  ]);
  assert.equal(stage.ok, true);
  assert.equal(stage.artifacts[0]?.moduleId, 'business');
  assert.equal(stage.artifacts[0]?.path, 'Design/Page.page.json');
});

test('LocodeArtifactService keeps staged artifacts when workspace commit fails', async () => {
  const workspaceBackend = workspaceFixture();
  const requests: Array<{ method: string; pathname: string; body?: unknown }> = [];
  let failCommit = true;
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, pathname: parsed.pathname, body });
    if (parsed.pathname.endsWith('/commit') && failCommit)
      return jsonResponse({ code: 500, message: '提交失败', data: null });
    const workspaceResponse = workspaceBackend(parsed.pathname, body);
    if (workspaceResponse) return workspaceResponse;

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', appName: '测试应用', topUnit: 'UNIT1' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/list/app1')) {
      return jsonResponse({
        code: 0,
        data: [
          { moduleId: 'app1_files', applicationId: 'app1', moduleName: '内部文件模块（勿删）' },
          { moduleId: 'app1_flow', applicationId: 'app1', moduleName: '内部流程模块（勿删）' },
        ],
      });
    }
    if (parsed.pathname.endsWith('/page/info/draft')) {
      return jsonResponse({
        code: 0,
        data: { ...(body as Record<string, unknown>), lastUpdateTime: '2026-06-17 11:00:00' },
      });
    }
    if (parsed.pathname.endsWith('/page/info/publish/a0000001')) {
      return failCommit
        ? jsonResponse({ code: 500, message: '发布失败', data: null })
        : jsonResponse({ code: 0, data: { published: true } });
    }
    if (method === 'GET' && parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
      return jsonResponse({
        code: 0,
        data: {
          locodeIde: {
            fileTree: {
              version: 1,
              applicationId: 'app1',
              updatedAt: '2026-06-16T10:12:10.615Z',
              nodes: [],
              tombstones: [],
            },
          },
        },
      });
    }
    if (method === 'PUT' && parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
      return jsonResponse({ code: 0, data: body });
    }
    return jsonResponse({ code: 0, data: [] });
  };

  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const stage = await service.stageArtifacts([{ fileType: 'page', content: pageDoc }]);
  assert.equal(stage.ok, true);
  assert.ok(stage.stageId);

  await assert.rejects(() => service.commitStage(stage.stageId!), /提交失败/);
  assert.equal(
    requests.some(
      (request) =>
        request.method === 'PUT' && request.pathname.endsWith('/app/module/tableDesign/app1_files'),
    ),
    false,
  );

  failCommit = false;
  await assert.rejects(service.commitStage(stage.stageId!), /WORKSPACE_COMMIT_UNCERTAIN/);
  assert.equal(requests.filter((request) => request.pathname.endsWith('/commit')).length, 1);
  assert.equal(requests.filter((request) => request.pathname.includes('/operations/')).length, 1);
});

test('LocodeArtifactService rejects invalid api artifacts before stage', async () => {
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    fetchImpl: async () => jsonResponse({ code: 0, data: {} }),
  });
  const stage = await service.stageArtifacts([
    { fileType: 'api', content: { id: 'bad00001', name: '错误接口', type: 'wrong' } },
  ]);
  assert.equal(stage.ok, false);
  assert.match(stage.issues[0]?.message ?? '', /api-gateway/);
  assert.equal(stage.stageId, undefined);
});

test('LocodeArtifactService validates cross-artifact page and Gateway references', () => {
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    fetchImpl: async () => jsonResponse({ code: 0, data: {} }),
  });
  const api = {
    ...apiDoc,
    id: 'api-post',
    meta: { ...apiDoc.meta, taskType: 'P' },
    nodes: apiDoc.nodes.map((node) =>
      node.kind === 'start' ? { ...node, config: { ...node.config, httpMethod: 'POST' } } : node,
    ),
  };
  const page = {
    id: 'page-main',
    name: '主页面',
    body: {
      id: 'root',
      component: 'Container',
      children: [{ id: 'embedded', component: 'Model', props: { fileId: 'page-missing' } }],
    },
    methods: {
      load: {
        body: [{ type: 'callGateway', gatewayFileId: 'api-post', method: 'GET' }],
      },
    },
  };
  const invalid = service.validateArtifacts([
    { fileType: 'api', content: api },
    { fileType: 'page', content: page },
  ]);
  assert.equal(invalid.ok, false);
  assert.equal(
    invalid.issues.some((issue) => issue.code === 'page-artifact-reference-missing'),
    true,
  );
  assert.equal(
    invalid.issues.some((issue) => issue.code === 'gateway-artifact-method-mismatch'),
    true,
  );

  const valid = service.validateArtifacts([
    { fileType: 'api', content: api },
    {
      fileType: 'page',
      content: {
        ...page,
        body: {
          ...page.body,
          children: [{ id: 'embedded', component: 'Model', props: { fileId: 'page-child' } }],
        },
        methods: {
          load: {
            body: [{ type: 'callGateway', gatewayFileId: 'api-post', method: 'POST' }],
          },
        },
      },
    },
    {
      fileType: 'page',
      content: {
        id: 'page-child',
        name: '子页面',
        body: { id: 'root-child', component: 'Container', children: [] },
      },
    },
  ]);
  assert.equal(valid.ok, true);
});

test('LocodeArtifactService stages one page that references an existing Gateway artifact', async () => {
  const workspaceBackend = workspaceFixture();
  const fetchImpl: typeof fetch = async (url) => {
    const parsed = new URL(String(url));
    const response = workspaceBackend(parsed.pathname);
    if (response) return response;
    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', appName: '测试应用' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/list/app1')) {
      return jsonResponse({
        code: 0,
        data: [{ moduleId: 'mod1', applicationId: 'app1', moduleName: '模块一' }],
      });
    }
    if (parsed.pathname.endsWith('/page/info/draft/query')) {
      return jsonResponse({ code: 0, data: [] });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/query')) {
      return jsonResponse({
        code: 0,
        data: [
          {
            optApiId: 'api-existing',
            optName: '现有接口',
            routeUrl: '/existing/detail',
            taskType: 'G',
          },
        ],
      });
    }
    if (parsed.pathname.endsWith('/flow/define/draft/query')) {
      return jsonResponse({ code: 0, data: [] });
    }
    return jsonResponse({ code: 0, data: {} });
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const stage = await service.stageArtifacts([
    {
      fileType: 'page',
      content: {
        id: 'page-main',
        name: '主页面',
        body: { id: 'root', component: 'Container', children: [] },
        methods: {
          load: {
            body: [
              {
                type: 'callGateway',
                gatewayFileId: 'api-existing',
              },
            ],
          },
        },
      },
    },
  ]);

  assert.equal(stage.ok, true);
  assert.ok(stage.stageId);
  assert.equal(stage.artifacts.length, 1);
  assert.equal(stage.artifacts[0]?.fileType, 'page');
});

test('LocodeArtifactService does not invent missing references when shape errors skip reference reads', async () => {
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    fetchImpl: async () => {
      throw new Error('Reference lookup not available');
    },
  });
  const artifacts = [
    {
      fileId: 'bad-page',
      fileType: 'page' as const,
      content: {
        id: 'bad-page',
        name: 'Invalid form',
        body: { id: 'root', component: 'Container' },
        methods: { save: [{ type: 'callGateway', gatewayFileId: 'existing-api', method: 'POST' }] },
      },
    },
  ];
  for (const result of [
    await service.validateArtifactsWithContext(artifacts),
    await service.stageArtifacts(artifacts),
  ]) {
    assert.equal(result.ok, false);
    assert.equal(
      result.issues.some((issue) => issue.code === 'page-method-body-invalid'),
      true,
    );
    assert.equal(
      result.issues.some((issue) => issue.code === 'gateway-artifact-reference-missing'),
      false,
    );
  }
});

test('LocodeArtifactService validates one page against existing application artifacts', async () => {
  const fetchImpl: typeof fetch = async (url) => {
    const parsed = new URL(String(url));
    if (parsed.pathname.endsWith('/snapshot')) return workspaceFixture()(parsed.pathname)!;
    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', appName: '测试应用' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/list/app1')) {
      return jsonResponse({
        code: 0,
        data: [{ moduleId: 'mod1', applicationId: 'app1', moduleName: '模块一' }],
      });
    }
    if (parsed.pathname.endsWith('/page/info/draft/query')) {
      return jsonResponse({ code: 0, data: [] });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/query')) {
      return jsonResponse({
        code: 0,
        data: [{ optApiId: 'api-existing', optName: '现有接口', taskType: 'G' }],
      });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/api-existing')) {
      return jsonResponse({
        code: 0,
        data: {
          applicationId: 'app1',
          optApiId: 'api-existing',
          optName: '现有接口',
          taskType: 'G',
          routeUrl: '/test/list',
          schemaProps: {
            gatewayEditorDocument: { ...apiDoc, id: 'api-existing', name: '现有接口' },
          },
        },
      });
    }
    if (parsed.pathname.endsWith('/flow/define/draft/query')) {
      return jsonResponse({ code: 0, data: [] });
    }
    return jsonResponse({ code: 0, data: {} });
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const validation = await service.validateArtifactsWithContext([
    {
      fileType: 'page',
      content: {
        id: 'page-main',
        name: '主页面',
        body: { id: 'root', component: 'Container', children: [] },
        methods: {
          load: {
            body: [{ type: 'callGateway', gatewayFileId: 'api-existing' }],
          },
        },
      },
    },
  ]);

  assert.equal(validation.ok, true);
  assert.deepEqual(validation.issues, []);
});

test('Locode API test tools read node context and save AI test cases', async () => {
  const workspaceBackend = workspaceFixture();
  const requests: Array<{ method: string; pathname: string; body?: unknown }> = [];
  const existingManualCase = {
    caseId: 'manual-case',
    applicationId: 'app1',
    targetFileId: 'api1',
    targetFileType: 'api',
    name: '手工保留用例',
    enabled: true,
    source: 'manual',
    tags: ['manual'],
    content: {
      kind: 'api',
      executionMode: 'remoteDebug',
      method: 'GET',
      path: '/test/list',
      assertions: [{ target: 'status', operator: 'equals', expected: 200 }],
    },
  };
  const existingAiCase = {
    ...existingManualCase,
    caseId: 'old-ai-case',
    name: '旧 AI 用例',
    source: 'ai',
    tags: ['ai'],
  };
  const apiWithTests = {
    ...apiDoc,
    id: 'api1',
    name: '接口一',
    tests: [existingManualCase, existingAiCase],
  };
  const sharedFileTree = emptyFileTree();
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, pathname: parsed.pathname, body });
    const workspaceResponse = workspaceBackend(parsed.pathname, body);
    if (workspaceResponse) return workspaceResponse;

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', appName: '测试应用' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/list/app1')) {
      return jsonResponse({
        code: 0,
        data: [{ moduleId: 'mod1', applicationId: 'app1', moduleName: '模块一' }],
      });
    }
    if (method === 'GET' && parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
      return jsonResponse({
        code: 0,
        data: {
          topLevelMarker: 'keep',
          locodeIde: {
            customIndex: { keep: true },
            fileTree: sharedFileTree,
            testCenterStats: {
              version: 1,
              customField: 'keep',
              statsByTargetId: { other: { total: 9 } },
            },
          },
        },
      });
    }
    if (method === 'PUT' && parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
      return jsonResponse({ code: 0, data: body });
    }
    if (parsed.pathname.endsWith('/page/info/draft/query')) {
      return jsonResponse({ code: 0, data: [] });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/query')) {
      return jsonResponse({
        code: 0,
        data: [{ optApiId: 'api1', optName: '接口一', routeUrl: '/test/list' }],
      });
    }
    if (parsed.pathname.endsWith('/flow/define/draft/query')) {
      return jsonResponse({ code: 0, data: [] });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/api1')) {
      return jsonResponse({
        code: 0,
        data: {
          optApiId: 'api1',
          optName: '接口一',
          routeUrl: '/test/list',
          taskType: 'G',
          requestBodyType: 'obj',
          schemaProps: { gatewayEditorDocument: apiWithTests },
        },
      });
    }
    if (parsed.pathname.endsWith('/dde/info/draft')) {
      return jsonResponse({ code: 0, data: { ...(body as Record<string, unknown>) } });
    }
    return jsonResponse({ code: 0, data: [] });
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const context = (await executeLocodeArtifactTool(
    service,
    LOCODE_TEST_READ_API_TEST_CONTEXT_TOOL_NAME,
    { fileId: 'api1' },
  )) as Awaited<ReturnType<LocodeArtifactService['readApiTestContext']>>;
  assert.equal(context.api.method, 'GET');
  assert.equal(context.api.path, '/test/list');
  assert.equal(context.requestRoot, 'query');
  assert.equal(
    context.nodes.some((node) => node.kind === 'start'),
    true,
  );
  assert.equal(context.existingTests.length, 2);

  const saved = (await executeLocodeArtifactTool(
    service,
    LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME,
    {
      fileId: 'api1',
      cases: [
        {
          name: '正常分页查询',
          content: {
            kind: 'api',
            method: 'GET',
            path: '/test/list',
            query: { page: 1, pageSize: 10 },
            assertions: [
              { target: 'status', operator: 'equals', expected: 200 },
              { target: '$.code', operator: 'equals', expected: 0 },
            ],
          },
        },
      ],
    },
  )) as Awaited<ReturnType<LocodeArtifactService['saveApiTestCases']>>;
  assert.equal(saved.savedCount, 1);
  assert.equal(saved.replacedCount, 1);
  assert.equal(saved.total, 2);

  const apiWrite = requests.find(
    (request) => request.method === 'PUT' && request.pathname.endsWith('/dde/info/draft'),
  );
  const writtenTests = (
    apiWrite?.body as {
      schemaProps?: { gatewayEditorDocument?: { tests?: Array<Record<string, unknown>> } };
    }
  ).schemaProps?.gatewayEditorDocument?.tests;
  assert.equal(
    writtenTests?.some((testCase) => testCase.caseId === 'manual-case'),
    true,
  );
  assert.equal(
    writtenTests?.some((testCase) => testCase.caseId === 'old-ai-case'),
    false,
  );
  const newAiCase = writtenTests?.find((testCase) => testCase.source === 'ai');
  assert.equal(Array.isArray(newAiCase?.tags) && newAiCase.tags.includes('node-derived'), true);
  const assertions = (newAiCase?.content as { assertions?: Array<{ target?: string }> }).assertions;
  assert.deepEqual(
    assertions?.map((assertion) => assertion.target),
    ['status', '$.code'],
  );

  const statsWrite = requests.find(
    (request) =>
      request.method === 'PUT' && request.pathname.endsWith('/app/document/test-stats/app1/api1'),
  );
  const stats = statsWrite?.body as { total?: number; enabled?: number };
  assert.equal(stats.total, 2);
  assert.equal(stats.enabled, 2);
  assert.equal('statsByTargetId' in (statsWrite!.body as object), false);

  await assert.rejects(
    () =>
      executeLocodeArtifactTool(service, LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME, {
        fileId: 'api1',
        cases: [
          {
            name: '路径错误',
            content: { kind: 'api', method: 'GET', path: '/wrong/list' },
          },
        ],
      }),
    /path=\/wrong\/list/,
  );
});

test('LocodeArtifactService propagates target statistics write failure without touching tableDesign', async () => {
  const paths: string[] = [];
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    fetchImpl: async (url) => {
      const resourceState = resourceWriteStateResponse(url, 'app1');
      if (resourceState) return resourceState;
      paths.push(new URL(String(url)).pathname);
      throw new Error('statistics unavailable');
    },
  });
  const internal = service as unknown as {
    writeTestCenterStats(ref: { fileId: string }, stats: object): Promise<void>;
  };
  await assert.rejects(
    () => internal.writeTestCenterStats({ fileId: 'api1' }, { total: 1 }),
    /statistics unavailable/,
  );
  assert.equal(paths.length, 1);
  assert.ok(paths[0]!.endsWith('/app/document/test-stats/app1/api1'));
});

test('Locode API test tools save safe mutation lifecycle cases and reject raw writes', async () => {
  const workspaceBackend = workspaceFixture();
  const requests: Array<{ method: string; pathname: string; body?: unknown }> = [];
  const saveApiDoc = {
    ...apiDoc,
    id: 'save-api',
    name: '采购批次保存',
    meta: { taskType: 'P', routeUrl: '/oil/purchase-batch/save', requestBodyType: 'obj' },
    nodes: [
      {
        id: 'node_start',
        kind: 'start',
        label: '开始',
        position: { x: 0, y: 0 },
        config: { httpMethod: 'POST', path: '/oil/purchase-batch/save' },
      },
      ...apiDoc.nodes.slice(1),
    ],
  };
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, pathname: parsed.pathname, body });
    const workspaceResponse = workspaceBackend(parsed.pathname, body);
    if (workspaceResponse) return workspaceResponse;

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', appName: '测试应用' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/list/app1')) {
      return jsonResponse({
        code: 0,
        data: [{ moduleId: 'mod1', applicationId: 'app1', moduleName: '模块一' }],
      });
    }
    if (method === 'GET' && parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
      return jsonResponse({
        code: 0,
        data: { locodeIde: { fileTree: emptyFileTree(), testCenterStats: {} } },
      });
    }
    if (method === 'PUT' && parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
      return jsonResponse({ code: 0, data: body });
    }
    if (parsed.pathname.endsWith('/page/info/draft/query')) {
      return jsonResponse({ code: 0, data: [] });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/query')) {
      return jsonResponse({
        code: 0,
        data: [
          {
            optApiId: 'save-api',
            optName: '采购批次保存',
            routeUrl: '/oil/purchase-batch/save',
          },
        ],
      });
    }
    if (parsed.pathname.endsWith('/flow/define/draft/query')) {
      return jsonResponse({ code: 0, data: [] });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/save-api')) {
      return jsonResponse({
        code: 0,
        data: {
          optApiId: 'save-api',
          optName: '采购批次保存',
          routeUrl: '/oil/purchase-batch/save',
          taskType: 'P',
          requestBodyType: 'obj',
          schemaProps: { gatewayEditorDocument: saveApiDoc },
        },
      });
    }
    if (parsed.pathname.endsWith('/dde/info/draft')) {
      return jsonResponse({ code: 0, data: { ...(body as Record<string, unknown>) } });
    }
    return jsonResponse({ code: 0, data: [] });
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const saved = (await executeLocodeArtifactTool(
    service,
    LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME,
    {
      fileId: 'save-api',
      cases: [
        {
          name: '采购批次写入生命周期',
          enabled: true,
          tags: ['ai', 'node-derived'],
          content: {
            kind: 'api',
            executionMode: 'remoteDebug',
            method: 'POST',
            path: '/oil/purchase-batch/save',
            steps: [
              {
                id: 'create',
                name: '创建采购批次',
                fileId: 'save-api',
                method: 'POST',
                path: '/oil/purchase-batch/save',
                body: { batchCode: 'AI_TEST_BATCH_001' },
                capture: { createdId: '$.data.id' },
                assertions: [{ target: '$.data.id', operator: 'exists' }],
              },
              {
                id: 'update',
                name: '修改采购批次',
                fileId: 'save-api',
                method: 'POST',
                path: '/oil/purchase-batch/save',
                body: { id: '{{createdId}}', batchCode: 'AI_TEST_BATCH_001' },
                assertions: [{ target: '$.code', operator: 'equals', expected: 0 }],
              },
            ],
            cleanupSteps: [
              {
                id: 'cleanup',
                name: '删除采购批次',
                fileId: 'delete-api',
                method: 'DELETE',
                path: '/oil/purchase-batch/delete',
                query: { id: '{{createdId}}' },
              },
            ],
          },
        },
      ],
    },
  )) as Awaited<ReturnType<LocodeArtifactService['saveApiTestCases']>>;

  assert.equal(saved.savedCount, 1);
  const savedCase = saved.cases.find((item) => item.name === '采购批次写入生命周期');
  assert.equal(savedCase?.tags.includes('mutation'), true);
  const content = savedCase?.content as { steps?: unknown[]; cleanupSteps?: unknown[] };
  assert.equal(content.steps?.length, 2);
  assert.equal(content.cleanupSteps?.length, 1);

  await assert.rejects(
    () =>
      executeLocodeArtifactTool(service, LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME, {
        fileId: 'save-api',
        cases: [
          {
            name: '危险裸写成功用例',
            enabled: true,
            content: {
              kind: 'api',
              executionMode: 'remoteDebug',
              method: 'POST',
              path: '/oil/purchase-batch/save',
              body: { batchCode: 'BATCH-NORMAL-001' },
              assertions: [{ target: '$.code', operator: 'equals', expected: 0 }],
            },
          },
        ],
      }),
    /生命周期步骤/,
  );
});

test('Locode API test tools save static cases without replacing dynamic AI cases', async () => {
  const workspaceBackend = workspaceFixture();
  const requests: Array<{ method: string; pathname: string; body?: unknown }> = [];
  const existingDynamicAiCase = {
    caseId: 'dynamic-ai-case',
    applicationId: 'app1',
    targetFileId: 'api1',
    targetFileType: 'api',
    name: '动态 AI 查询',
    enabled: true,
    source: 'ai',
    tags: ['ai', 'node-derived'],
    content: {
      kind: 'api',
      executionMode: 'remoteDebug',
      method: 'GET',
      path: '/test/list',
      assertions: [{ target: 'status', operator: 'equals', expected: 200 }],
    },
  };
  const existingStaticAiCase = {
    ...existingDynamicAiCase,
    caseId: 'old-static-case',
    name: '旧静态检查',
    tags: ['ai', 'node-derived', 'static'],
    content: {
      kind: 'api-static',
      validatorVersion: 1,
      checks: ['graph'],
    },
  };
  const apiWithTests = {
    ...apiDoc,
    id: 'api1',
    name: '接口一',
    tests: [existingDynamicAiCase, existingStaticAiCase],
  };
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, pathname: parsed.pathname, body });
    const workspaceResponse = workspaceBackend(parsed.pathname, body);
    if (workspaceResponse) return workspaceResponse;

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', appName: '测试应用' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/list/app1')) {
      return jsonResponse({
        code: 0,
        data: [{ moduleId: 'mod1', applicationId: 'app1', moduleName: '模块一' }],
      });
    }
    if (method === 'GET' && parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
      return jsonResponse({
        code: 0,
        data: { locodeIde: { fileTree: emptyFileTree(), testCenterStats: {} } },
      });
    }
    if (method === 'PUT' && parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
      return jsonResponse({ code: 0, data: body });
    }
    if (parsed.pathname.endsWith('/page/info/draft/query')) {
      return jsonResponse({ code: 0, data: [] });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/query')) {
      return jsonResponse({
        code: 0,
        data: [{ optApiId: 'api1', optName: '接口一', routeUrl: '/test/list' }],
      });
    }
    if (parsed.pathname.endsWith('/flow/define/draft/query')) {
      return jsonResponse({ code: 0, data: [] });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/api1')) {
      return jsonResponse({
        code: 0,
        data: {
          optApiId: 'api1',
          optName: '接口一',
          routeUrl: '/test/list',
          taskType: 'G',
          requestBodyType: 'obj',
          schemaProps: { gatewayEditorDocument: apiWithTests },
        },
      });
    }
    if (parsed.pathname.endsWith('/dde/info/draft')) {
      return jsonResponse({ code: 0, data: { ...(body as Record<string, unknown>) } });
    }
    return jsonResponse({ code: 0, data: [] });
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const validation = (await executeLocodeArtifactTool(
    service,
    LOCODE_TEST_VALIDATE_API_STATIC_TOOL_NAME,
    { fileId: 'api1' },
  )) as Awaited<ReturnType<LocodeArtifactService['validateApiStatic']>>;
  assert.equal(validation.ok, true);

  const saved = (await executeLocodeArtifactTool(
    service,
    LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME,
    {
      fileId: 'api1',
      cases: [
        {
          name: '静态结构检查',
          content: {
            kind: 'api-static',
            validatorVersion: 1,
            checks: ['graph', 'ports', 'control-flow', 'node-config', 'expressions'],
          },
        },
      ],
    },
  )) as Awaited<ReturnType<LocodeArtifactService['saveApiTestCases']>>;

  assert.equal(saved.savedCount, 1);
  assert.equal(saved.replacedCount, 1);
  assert.equal(saved.total, 2);
  assert.equal(
    saved.cases.some((testCase) => testCase.caseId === 'dynamic-ai-case'),
    true,
  );
  assert.equal(
    saved.cases.some((testCase) => testCase.caseId === 'old-static-case'),
    false,
  );
  const staticCase = saved.cases.find((testCase) => testCase.content.kind === 'api-static');
  assert.equal(staticCase?.tags.includes('static'), true);
  assert.equal(staticCase?.tags.includes('gateway-graph'), true);
});

test('Locode API test tools keep meaningful negative cases, drop disabled AI cases, and clear stale static invalid lastRun', async () => {
  const workspaceBackend = workspaceFixture();
  const requests: Array<{ method: string; pathname: string; body?: unknown }> = [];
  const staleStaticCase = {
    caseId: 'stale-static-case',
    applicationId: 'app1',
    targetFileId: 'api1',
    targetFileType: 'api',
    name: '静态结构检查',
    enabled: true,
    source: 'ai',
    tags: ['ai', 'node-derived', 'static'],
    content: {
      kind: 'api-static',
      validatorVersion: 1,
      checks: ['graph'],
    },
    lastRun: {
      status: 'failed',
      duration: 0,
      logs: [
        { level: 'error', message: '当前用例不是页面用例', timestamp: '2026-07-03T01:00:00.000Z' },
      ],
      requestLogs: [],
      assertionResults: [],
      error: 'invalid-case',
    },
  };
  const disabledPlaceholderCase = {
    caseId: 'disabled-placeholder-case',
    applicationId: 'app1',
    targetFileId: 'api1',
    targetFileType: 'api',
    name: '删除成功禁用示例',
    enabled: false,
    source: 'ai',
    tags: ['ai', 'node-derived'],
    content: {
      kind: 'api',
      executionMode: 'remoteDebug',
      method: 'GET',
      path: '/test/detail',
      assertions: [{ target: 'status', operator: 'equals', expected: 200 }],
    },
  };
  const apiWithTests = {
    ...apiDoc,
    id: 'api1',
    name: '接口一',
    meta: { method: 'GET', path: '/test/list' },
    tests: [staleStaticCase, disabledPlaceholderCase],
  };
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, pathname: parsed.pathname, body });
    const workspaceResponse = workspaceBackend(parsed.pathname, body);
    if (workspaceResponse) return workspaceResponse;

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', appName: '测试应用' },
      });
    }
    if (method === 'GET' && parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
      return jsonResponse({
        code: 0,
        data: { locodeIde: { fileTree: emptyFileTree(), testCenterStats: {} } },
      });
    }
    if (method === 'PUT' && parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
      return jsonResponse({ code: 0, data: body });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/api1')) {
      return jsonResponse({
        code: 0,
        data: {
          optApiId: 'api1',
          optName: '接口一',
          routeUrl: '/test/list',
          taskType: 'G',
          requestBodyType: 'obj',
          schemaProps: { gatewayEditorDocument: apiWithTests },
        },
      });
    }
    if (parsed.pathname.endsWith('/dde/info/draft')) {
      return jsonResponse({ code: 0, data: { ...(body as Record<string, unknown>) } });
    }
    return jsonResponse({ code: 0, data: [] });
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const saved = await service.saveApiTestCases({
    fileId: 'api1',
    cases: [
      {
        name: '存在主键详情',
        content: {
          kind: 'api',
          executionMode: 'remoteDebug',
          method: 'GET',
          path: '/test/list',
          query: { id: 1 },
          assertions: [{ target: '$.code', operator: 'equals', expected: 0 }],
        },
      },
      {
        name: '不存在主键返回业务错误',
        enabled: true,
        content: {
          kind: 'api',
          executionMode: 'remoteDebug',
          method: 'GET',
          path: '/test/list',
          query: { id: 999999 },
          assertions: [{ target: '$.code', operator: 'notEquals', expected: 0 }],
        },
      },
      {
        name: '缺少主键禁用占位',
        enabled: false,
        content: {
          kind: 'api',
          executionMode: 'remoteDebug',
          method: 'GET',
          path: '/test/list',
          assertions: [{ target: '$.code', operator: 'notEquals', expected: 0 }],
        },
      },
      {
        name: '静态结构检查',
        content: {
          kind: 'api-static',
          validatorVersion: 1,
          checks: ['graph'],
        },
      },
    ],
  });

  assert.equal(saved.savedCount, 3);
  assert.equal(
    saved.cases.some((testCase) => testCase.name === '删除成功禁用示例'),
    false,
  );
  assert.equal(
    saved.cases.some((testCase) => testCase.name === '缺少主键禁用占位'),
    false,
  );
  assert.equal(
    saved.cases.some((testCase) => testCase.name === '不存在主键返回业务错误'),
    true,
  );
  const staticCase = saved.cases.find((testCase) => testCase.name === '静态结构检查');
  assert.equal(Boolean(staticCase?.lastRun), false);
  const statsWrite = requests.find(
    (request) =>
      request.method === 'PUT' && request.pathname.endsWith('/app/document/test-stats/app1/api1'),
  );
  const stats = statsWrite?.body as { total?: number; enabled?: number };
  assert.equal(stats.total, 3);
  assert.equal(stats.enabled, 3);
});

test('Locode MCP run_saved_test_cases executes saved API cases and persists lastRun stats', async () => {
  const requests: Array<{ method: string; pathname: string; body?: unknown }> = [];
  const apiWithTests = {
    ...apiDoc,
    id: 'api1',
    name: '接口一',
    tests: [
      {
        caseId: 'static-case',
        applicationId: 'app1',
        targetFileId: 'api1',
        targetFileType: 'api',
        name: '接口静态检查',
        enabled: true,
        source: 'ai',
        tags: ['ai', 'static'],
        content: { kind: 'api-static', validatorVersion: 1, checks: ['graph'] },
      },
      {
        caseId: 'success-case',
        applicationId: 'app1',
        targetFileId: 'api1',
        targetFileType: 'api',
        name: '接口正常查询',
        enabled: true,
        source: 'ai',
        tags: ['ai'],
        content: {
          kind: 'api',
          executionMode: 'remoteDebug',
          method: 'GET',
          path: '/test/list',
          query: { pageNo: 1, pageSize: 10 },
          assertions: [
            { target: 'status', operator: 'equals', expected: 200 },
            { target: '$.code', operator: 'equals', expected: 0 },
          ],
        },
      },
      {
        caseId: 'failed-case',
        applicationId: 'app1',
        targetFileId: 'api1',
        targetFileType: 'api',
        name: '接口错误断言',
        enabled: true,
        source: 'ai',
        tags: ['ai'],
        content: {
          kind: 'api',
          executionMode: 'remoteDebug',
          method: 'GET',
          path: '/test/list',
          query: { pageNo: 1, pageSize: 10 },
          assertions: [{ target: '$.data.missing', operator: 'exists' }],
        },
      },
      {
        caseId: 'disabled-case',
        applicationId: 'app1',
        targetFileId: 'api1',
        targetFileType: 'api',
        name: '禁用用例',
        enabled: false,
        source: 'manual',
        tags: ['manual'],
        content: {
          kind: 'api',
          executionMode: 'remoteDebug',
          method: 'GET',
          path: '/test/list',
        },
      },
    ],
  };
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    if (parsed.pathname.endsWith('/snapshot')) return workspaceFixture()(parsed.pathname)!;
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, pathname: parsed.pathname, body });

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', appName: '测试应用' },
      });
    }
    if (method === 'GET' && parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
      return jsonResponse({
        code: 0,
        data: { locodeIde: { fileTree: emptyFileTree(), testCenterStats: {} } },
      });
    }
    if (method === 'PUT' && parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
      return jsonResponse({ code: 0, data: body });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/api1')) {
      return jsonResponse({
        code: 0,
        data: {
          optApiId: 'api1',
          optName: '接口一',
          routeUrl: '/test/list',
          taskType: 'G',
          requestBodyType: 'obj',
          schemaProps: { gatewayEditorDocument: apiWithTests },
        },
      });
    }
    if (parsed.pathname.endsWith('/dde/run/api1')) {
      return jsonResponse({
        code: 0,
        data: { objList: [], pageDesc: { totalRows: 0 } },
      });
    }
    if (parsed.pathname.endsWith('/dde/info/draft')) {
      return jsonResponse({ code: 0, data: { ...(body as Record<string, unknown>) } });
    }
    return jsonResponse({ code: 0, data: [] });
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withSavedTestWorkspace(withResourceWriteState('app1', fetchImpl)),
  });

  const result = (await executeLocodeArtifactTool(
    service,
    LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME,
    { fileId: 'api1', waitForCompletion: true },
  )) as LocodeSavedTestCasesRunResult;

  assert.equal(result.status, 'completed');
  assert.ok(result.targetResults[0]?.runtimeRun, JSON.stringify(result));
  assert.deepEqual(result.totals, {
    targetFileType: 'api',
    total: 4,
    enabled: 3,
    passed: 2,
    failed: 1,
    skipped: 0,
    notRun: 1,
    lastStatus: 'failed',
  });
  assert.equal(result.targetResults.length, 1);
  assert.equal(result.failures.length, 1);
  assert.equal(result.failures[0]?.caseId, 'failed-case');
  assert.equal(result.failures[0]?.assertionResults?.[0]?.target, '$.data.missing');
  assert.deepEqual(result.failures[0]?.requestLogs?.[0]?.response, {
    code: 0,
    data: { objList: [], pageDesc: { totalRows: 0 } },
  });

  const apiWrite = requests.find(
    (request) =>
      request.method === 'POST' && request.pathname.endsWith('/app/workspace/app1/commit'),
  );
  const writtenTests = (
    readCommitDraft(apiWrite?.body, 'api') as {
      schemaProps?: { gatewayEditorDocument?: { tests?: Array<Record<string, unknown>> } };
    }
  ).schemaProps?.gatewayEditorDocument?.tests;
  const failedCase = writtenTests?.find((testCase) => testCase.caseId === 'failed-case');
  assert.equal((failedCase?.lastRun as { status?: string } | undefined)?.status, 'failed');
  const successCase = writtenTests?.find((testCase) => testCase.caseId === 'success-case');
  assert.equal((successCase?.lastRun as { status?: string } | undefined)?.status, 'passed');
  const disabledCase = writtenTests?.find((testCase) => testCase.caseId === 'disabled-case');
  assert.equal((disabledCase?.lastRun as { status?: string } | undefined)?.status, undefined);

  const statsWrite = requests.find(
    (request) =>
      request.method === 'PUT' && request.pathname.endsWith('/app/document/test-stats/app1/api1'),
  );
  const stats = statsWrite?.body as { passed?: number; failed?: number };
  assert.equal(stats.passed, 2);
  assert.equal(stats.failed, 1);
});

for (const acceptancePassed of [true, false]) {
  test(`lifecycle captures actual write identity for cleanup when acceptance passed=${acceptancePassed}`, async () => {
    const requests: Array<{ method: string; pathname: string; search: string; body?: unknown }> =
      [];
    const apiWithTests = {
      ...apiDoc,
      id: 'save-api',
      name: '保存接口',
      meta: { taskType: 'P', routeUrl: '/test/save', requestBodyType: 'obj' },
      nodes: [
        {
          id: 'node_start',
          kind: 'start',
          label: '开始',
          position: { x: 0, y: 0 },
          config: { httpMethod: 'POST', path: '/test/save' },
        },
        ...apiDoc.nodes.slice(1),
      ],
      tests: [
        {
          caseId: 'lifecycle-case',
          applicationId: 'app1',
          targetFileId: 'save-api',
          targetFileType: 'api',
          name: '生命周期写入清理',
          enabled: true,
          source: 'ai',
          tags: ['ai', 'mutation'],
          content: {
            kind: 'api',
            executionMode: 'remoteDebug',
            method: 'POST',
            path: '/test/save',
            steps: [
              {
                id: 'create',
                name: '创建',
                fileId: 'save-api',
                method: 'POST',
                path: '/test/save',
                body: { name: 'AI_TEST_NAME' },
                capture: { createdId: '$.data.id' },
                assertions: [
                  {
                    target: '$.data.id',
                    operator: 'equals',
                    expected: acceptancePassed ? 101 : 999,
                  },
                ],
              },
            ],
            cleanupSteps: [
              {
                id: 'cleanup',
                name: '清理',
                fileId: 'delete-api',
                method: 'DELETE',
                path: '/test/delete',
                query: { certNo: 'AI_TEST_{{createdId}}' },
                assertions: [{ target: '$.code', operator: 'equals', expected: 0 }],
              },
            ],
          },
        },
      ],
    };
    const fetchImpl: typeof fetch = async (url, init) => {
      const parsed = new URL(String(url));
      if (parsed.pathname.endsWith('/snapshot')) return workspaceFixture()(parsed.pathname)!;
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ method, pathname: parsed.pathname, search: parsed.search, body });

      if (parsed.pathname.endsWith('/app/info/app1')) {
        return jsonResponse({
          code: 0,
          data: { generation: '7', applicationId: 'app1', appName: '测试应用' },
        });
      }
      if (method === 'GET' && parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
        return jsonResponse({ code: 0, data: { locodeIde: { testCenterStats: {} } } });
      }
      if (method === 'PUT' && parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
        return jsonResponse({ code: 0, data: body });
      }
      if (parsed.pathname.endsWith('/dde/info/draft/save-api')) {
        return jsonResponse({
          code: 0,
          data: {
            optApiId: 'save-api',
            optName: '保存接口',
            routeUrl: '/test/save',
            taskType: 'P',
            requestBodyType: 'obj',
            schemaProps: { gatewayEditorDocument: apiWithTests },
          },
        });
      }
      if (parsed.pathname.endsWith('/dde/run/save-api')) {
        return jsonResponse({ code: 0, data: { id: 101 } });
      }
      if (parsed.pathname.endsWith('/dde/meta/save-api')) {
        return jsonResponse({
          code: 0,
          data: { optApiId: 'save-api', requestBody: { schema: { type: 'object' } } },
        });
      }
      if (parsed.pathname.endsWith('/dde/run/delete-api')) {
        return jsonResponse({ code: 0, data: null });
      }
      if (parsed.pathname.endsWith('/dde/info/draft')) {
        return jsonResponse({ code: 0, data: { ...(body as Record<string, unknown>) } });
      }
      return jsonResponse({ code: 0, data: [] });
    };
    const service = new LocodeArtifactService({
      projectGeneration: '7',
      applicationId: 'app1',
      baseUrl: 'https://locode.example',
      apiPrefix: '/apis/locode',
      fetchImpl: withSavedTestWorkspace(withResourceWriteState('app1', fetchImpl), 'save-api'),
    });

    const result = (await executeLocodeArtifactTool(
      service,
      LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME,
      { fileId: 'save-api' },
    )) as LocodeSavedTestCasesRunResult;

    assert.equal(result.totals.passed, acceptancePassed ? 1 : 0);
    assert.equal(result.failures.length, acceptancePassed ? 0 : 1);
    const cleanupRequest = requests.find((request) =>
      request.pathname.endsWith('/dde/run/delete-api'),
    );
    assert.equal(new URLSearchParams(cleanupRequest?.search).get('certNo'), 'AI_TEST_101');
  });
}

test('saved negative API cases cannot pass on a contract-read failure without execution', async () => {
  let executed = 0;
  const document = {
    ...apiDoc,
    id: 'api1',
    tests: [
      {
        caseId: 'negative',
        name: 'Expected backend denial',
        source: 'manual',
        enabled: true,
        content: {
          kind: 'api',
          method: 'POST',
          executionMode: 'remoteDebug',
          body: 'bad-object',
          assertions: [{ target: 'status', operator: 'equals', expected: 403 }],
        },
      },
    ],
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    fetchImpl: withSavedTestWorkspace(async (url, init) => {
      const resourceState = resourceWriteStateResponse(url, 'app1');
      if (resourceState) return resourceState;
      const path = new URL(String(url)).pathname;
      if (path.endsWith('/snapshot')) return workspaceFixture()(path)!;
      if (path.endsWith('/dde/info/draft/api1'))
        return jsonResponse({
          code: 0,
          data: {
            optApiId: 'api1',
            taskType: 'P',
            requestBodyType: 'obj',
            schemaProps: { gatewayEditorDocument: document },
          },
        });
      if (path.endsWith('/dde/meta/api1'))
        return jsonResponse({ code: 403, message: 'Contract unreadable' }, 403);
      if (path.endsWith('/dde/run/api1')) {
        executed++;
        return jsonResponse({ code: 403 });
      }
      if (path.endsWith('/app/info/app1'))
        return jsonResponse({ code: 0, data: { generation: '7', applicationId: 'app1' } });
      if (path.endsWith('/dde/info/draft'))
        return jsonResponse({ code: 0, data: JSON.parse(String(init?.body)) });
      return jsonResponse({ code: 0, data: [] });
    }),
  });
  const result = await service.runSavedTestCases({ fileId: 'api1' });
  assert.equal(executed, 0);
  assert.equal(result.totals.passed, 0);
  assert.equal(result.totals.failed, 1);
  assert.ok(
    result.failures[0]?.assertionResults?.some(
      (entry) => entry.name === 'Remote execution response received' && !entry.passed,
    ),
  );
});

for (const scenario of [
  {
    name: 'HTTP denial',
    payload: { message: 'Denied' },
    status: 403,
    target: 'status',
    expected: 403,
    passed: true,
  },
  {
    name: 'business denial',
    payload: { code: 701 },
    status: 200,
    target: '$.code',
    expected: 701,
    passed: true,
  },
  {
    name: 'wrong denial',
    payload: { code: 702 },
    status: 200,
    target: '$.code',
    expected: 701,
    passed: false,
  },
  {
    name: 'transport failure',
    payload: undefined,
    status: 500,
    target: 'status',
    expected: 500,
    transport: true,
    passed: false,
  },
  {
    name: 'protocol failure',
    payload: { code: 'invalid' },
    status: 200,
    target: '$.code',
    expected: 0,
    notEquals: true,
    passed: false,
  },
  {
    name: 'missing business code',
    payload: { ok: true },
    status: 200,
    target: '$.code',
    expected: 0,
    notEquals: true,
    passed: false,
  },
  {
    name: 'actual created status',
    payload: { id: 'new-id' },
    status: 201,
    target: 'status',
    expected: 201,
    passed: true,
  },
  {
    name: 'raw response path',
    payload: { id: 'new-id' },
    status: 200,
    target: '$.id',
    expected: 'new-id',
    passed: true,
  },
  {
    name: 'no fabricated code',
    payload: { id: 'new-id' },
    status: 200,
    target: '$.code',
    expected: 0,
    passed: false,
  },
  {
    name: 'lifecycle business denial',
    payload: { code: 701 },
    status: 200,
    target: '$.code',
    expected: 701,
    lifecycle: true,
    passed: true,
  },
  {
    name: 'lifecycle wrong denial',
    payload: { code: 702 },
    status: 200,
    target: '$.code',
    expected: 701,
    lifecycle: true,
    passed: false,
  },
]) {
  test(`saved API assertions preserve ${scenario.name}`, async () => {
    let executed = 0;
    const workspaceBackend = workspaceFixture();
    const assertions = [
      {
        target: scenario.target,
        operator: scenario.notEquals ? 'notEquals' : 'equals',
        expected: scenario.expected,
      },
    ];
    const content = scenario.lifecycle
      ? {
          kind: 'api',
          executionMode: 'remoteDebug',
          method: 'GET',
          steps: [{ method: 'GET', path: '/fixture', assertions }],
        }
      : { kind: 'api', executionMode: 'remoteDebug', method: 'GET', assertions };
    let document: Record<string, unknown> = { ...apiDoc, id: 'api1', tests: [] };
    const service = new LocodeArtifactService({
      projectGeneration: '7',
      applicationId: 'app1',
      baseUrl: 'https://fixture.example',
      fetchImpl: withSavedTestWorkspace(async (url, init) => {
        const resourceState = resourceWriteStateResponse(url, 'app1');
        if (resourceState) return resourceState;
        const path = new URL(String(url)).pathname;
        const workspaceResponse = workspaceBackend(
          path,
          init?.body ? JSON.parse(String(init.body)) : undefined,
        );
        if (workspaceResponse) return workspaceResponse;
        if (path.endsWith('/dde/info/draft/api1'))
          return jsonResponse({
            code: 0,
            data: {
              optApiId: 'api1',
              taskType: 'G',
              schemaProps: { gatewayEditorDocument: document },
            },
          });
        if (path.endsWith('/dde/run/api1')) {
          executed++;
          if (scenario.transport) throw new Error('Response lost');
          return jsonResponse(scenario.payload, scenario.status);
        }
        if (path.endsWith('/app/info/app1'))
          return jsonResponse({ code: 0, data: { generation: '7', applicationId: 'app1' } });
        if (path.endsWith('/dde/info/draft')) {
          const body = JSON.parse(String(init?.body));
          document = body.schemaProps.gatewayEditorDocument;
          return jsonResponse({ code: 0, data: body });
        }
        return jsonResponse({ code: 0, data: [] });
      }),
    });
    await service.saveApiTestCases({
      fileId: 'api1',
      cases: [{ caseId: 'case1', name: scenario.name, content: content as never }],
    });
    const result = await service.runSavedTestCases({ fileId: 'api1' });
    assert.equal(executed, 1, 'the runner never retries the executed request');
    assert.equal(result.totals.passed, scenario.passed ? 1 : 0);
    assert.equal(result.totals.failed, scenario.passed ? 0 : 1);
    if (!scenario.passed) {
      const log = result.failures[0]?.requestLogs?.[0];
      assert.deepEqual(log?.response, scenario.payload);
      assert.equal(log?.status, scenario.transport ? undefined : scenario.status);
    }
  });
}

test('Locode page test tools read context, validate static checks, and save page tests', async () => {
  const workspaceBackend = workspaceFixture();
  const requests: Array<{ method: string; pathname: string; body?: unknown }> = [];
  const manualCase = {
    caseId: 'manual-page-case',
    applicationId: 'app1',
    targetFileId: 'page1',
    targetFileType: 'page',
    name: '手工页面用例',
    enabled: true,
    source: 'manual',
    tags: ['manual'],
    content: {
      kind: 'page',
      steps: [{ type: 'assertVisible', locator: { nodeId: 'root' } }],
    },
  };
  const oldAiCase = {
    ...manualCase,
    caseId: 'old-ai-page-case',
    name: '旧 AI 页面用例',
    source: 'ai',
    tags: ['ai', 'node-derived'],
  };
  const oldStaticAiCase = {
    ...manualCase,
    caseId: 'old-static-page-case',
    name: '旧 AI 静态页面用例',
    source: 'ai',
    tags: ['ai', 'node-derived', 'static', 'page-schema'],
    content: {
      kind: 'page-static',
      validatorVersion: 1,
      checks: ['schema'],
    },
  };
  const pageWithTests = {
    id: 'page1',
    name: '采购批次列表',
    body: [
      {
        id: 'form',
        component: 'Form',
        children: [
          {
            id: 'batch-item',
            component: 'Form.Item',
            props: { name: 'batchCode', label: '批次号', required: true },
            children: [{ id: 'batch-input', component: 'Input' }],
          },
          {
            id: 'search-button',
            component: 'Button',
            children: '查询',
            events: {
              onClick: {
                actions: [
                  { type: 'callMethod', name: 'query' },
                  {
                    type: 'condition',
                    if: true,
                    onSuccess: {
                      actions: [
                        {
                          type: 'callGateway',
                          gatewayFileId: 'api-event-success',
                          method: 'POST',
                        },
                      ],
                    },
                    onFinally: [
                      {
                        type: 'callGateway',
                        gatewayFileId: 'api-event-finally',
                        method: 'POST',
                      },
                    ],
                  },
                ],
              },
            },
          },
          {
            id: 'reset-button',
            component: 'Button',
            props: { title: '重置条件' },
            events: { onClick: [{ type: 'callMethod', name: 'reset' }] },
          },
        ],
      },
      {
        id: 'dialog',
        component: 'Modal',
        props: { title: '批次详情', open: false },
      },
      {
        id: 'table',
        component: 'Table',
        props: {
          rowKey: 'id',
          columns: [{ title: '状态', dataIndex: 'statusName', sorter: true }],
        },
        columns: [{ title: '批次号', dataIndex: 'batchCode', sorter: true }],
      },
    ],
    methods: {
      query: {
        body: [
          {
            type: 'callGateway',
            gatewayFileId: 'api-list',
            method: 'POST',
            data: { batchCode: 'BATCH-HYD' },
            params: { pageNo: 1, pageSize: 20 },
          },
        ],
      },
      legacyQuery: {
        body: [
          {
            type: 'callGateway',
            gatewayFileId: 'api-legacy-list',
            method: 'GET',
          },
        ],
      },
    },
    tests: [manualCase, oldAiCase, oldStaticAiCase],
  };
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, pathname: parsed.pathname, body });
    const workspaceResponse = workspaceBackend(parsed.pathname, body);
    if (workspaceResponse) return workspaceResponse;

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', appName: '测试应用' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/list/app1')) {
      return jsonResponse({
        code: 0,
        data: [{ moduleId: 'mod1', applicationId: 'app1', moduleName: '模块一' }],
      });
    }
    if (method === 'GET' && parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
      return jsonResponse({
        code: 0,
        data: { locodeIde: { fileTree: emptyFileTree(), testCenterStats: {} } },
      });
    }
    if (method === 'PUT' && parsed.pathname.endsWith('/app/module/tableDesign/app1_files')) {
      return jsonResponse({ code: 0, data: body });
    }
    if (parsed.pathname.endsWith('/page/info/draft/query')) {
      return jsonResponse({
        code: 0,
        data: [{ pageId: 'page1', pageName: '采购批次列表' }],
      });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/query')) {
      return jsonResponse({ code: 0, data: [] });
    }
    if (parsed.pathname.endsWith('/flow/define/draft/query')) {
      return jsonResponse({ code: 0, data: [] });
    }
    if (parsed.pathname.endsWith('/page/info/draft/page1')) {
      return jsonResponse({
        code: 0,
        data: {
          pageId: 'page1',
          pageName: '采购批次列表',
          pageDefinition: JSON.stringify({
            body: pageWithTests.body,
          }),
          dataStructure: JSON.stringify({
            methods: pageWithTests.methods,
            tests: pageWithTests.tests,
          }),
        },
      });
    }
    if (parsed.pathname.endsWith('/page/info/draft')) {
      return jsonResponse({ code: 0, data: { ...(body as Record<string, unknown>) } });
    }
    return jsonResponse({ code: 0, data: [] });
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const context = (await executeLocodeArtifactTool(
    service,
    LOCODE_TEST_READ_PAGE_TEST_CONTEXT_TOOL_NAME,
    { fileId: 'page1' },
  )) as Awaited<ReturnType<LocodeArtifactService['readPageTestContext']>>;
  assert.equal(context.page.fileId, 'page1');
  assert.equal(
    context.components.some((component) => component.component === 'Table'),
    true,
  );
  assert.equal(
    context.buttons.some((button) => button.id === 'search-button' && button.label === '查询'),
    true,
  );
  assert.equal(
    context.components.some(
      (component) => component.id === 'dialog' && component.label === '批次详情',
    ),
    true,
  );
  assert.equal(
    context.buttons.some((button) => button.id === 'reset-button' && button.label === '重置条件'),
    true,
  );
  assert.equal(context.forms[0]?.fields[0]?.required, true);
  assert.equal(
    context.tables[0]?.columns.some((column) => column.dataIndex === 'statusName'),
    true,
  );
  assert.equal(
    context.gatewayCalls.some(
      (call) =>
        call.gatewayFileId === 'api-list' &&
        call.dataKeys?.includes('batchCode') &&
        call.paramsKeys?.includes('pageNo'),
    ),
    true,
  );
  assert.equal(
    context.gatewayCalls.some((call) => call.gatewayFileId === 'api-legacy-list'),
    true,
  );
  assert.equal(
    context.gatewayCalls.some((call) => call.gatewayFileId === 'api-event-success'),
    true,
  );
  assert.equal(
    context.gatewayCalls.some((call) => call.gatewayFileId === 'api-event-finally'),
    true,
  );
  assert.equal(context.existingTests.length, 3);

  const validation = (await executeLocodeArtifactTool(
    service,
    LOCODE_TEST_VALIDATE_PAGE_STATIC_TOOL_NAME,
    { fileId: 'page1' },
  )) as Awaited<ReturnType<LocodeArtifactService['validatePageStatic']>>;
  assert.equal(validation.ok, true);

  const saved = (await executeLocodeArtifactTool(
    service,
    LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME,
    {
      fileId: 'page1',
      cases: [
        {
          name: '静态结构检查',
          content: {
            kind: 'page-static',
            validatorVersion: 1,
            checks: ['schema', 'forms', 'gateway'],
          },
        },
        {
          name: '查询条件提交到列表接口',
          content: {
            kind: 'page',
            steps: [
              { type: 'fill', locator: { nodeId: 'batch-input' }, value: 'BATCH-HYD' },
              { type: 'click', locator: { nodeId: 'search-button' } },
              {
                type: 'assertGatewayPayload',
                expected: { gatewayFileId: 'api-list', payload: { batchCode: 'BATCH-HYD' } },
              },
            ],
          },
        },
      ],
    },
  )) as Awaited<ReturnType<LocodeArtifactService['savePageTestCases']>>;

  assert.equal(saved.savedCount, 2);
  assert.equal(saved.replacedCount, 2);
  assert.equal(saved.total, 3);
  assert.equal(
    saved.cases.some((testCase) => testCase.caseId === 'manual-page-case'),
    true,
  );
  assert.equal(
    saved.cases.some((testCase) => testCase.caseId === 'old-ai-page-case'),
    false,
  );
  assert.equal(
    saved.cases.some((testCase) => testCase.caseId === 'old-static-page-case'),
    false,
  );

  const pageWrite = requests.find(
    (request) => request.method === 'PUT' && request.pathname.endsWith('/page/info/draft'),
  );
  const rawDataStructure = (pageWrite?.body as { dataStructure?: unknown }).dataStructure;
  const writtenDataStructure = (
    typeof rawDataStructure === 'string'
      ? JSON.parse(rawDataStructure)
      : isRecord(rawDataStructure)
        ? rawDataStructure
        : {}
  ) as { tests?: Array<Record<string, unknown>> };
  assert.equal(writtenDataStructure.tests?.length, 3);
  assert.equal(
    writtenDataStructure.tests?.some((testCase) => testCase.content?.['kind'] === 'page-static'),
    true,
  );
  assert.equal(
    writtenDataStructure.tests?.some(
      (testCase) =>
        testCase.content?.['kind'] === 'page' &&
        isRecord(testCase.content) &&
        Object.prototype.hasOwnProperty.call(testCase.content, 'schemaSnapshot'),
    ),
    false,
  );

  const statsWrite = requests.find(
    (request) =>
      request.method === 'PUT' && request.pathname.endsWith('/app/document/test-stats/app1/page1'),
  );
  const stats = statsWrite?.body as { total?: number; enabled?: number };
  assert.equal(stats.total, 3);
  assert.equal(stats.enabled, 3);

  await assert.rejects(
    () =>
      executeLocodeArtifactTool(service, LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME, {
        fileId: 'page1',
        cases: [
          {
            name: '空行为用例',
            content: { kind: 'page', steps: [] },
          },
        ],
      }),
    /至少包含一个有效步骤/,
  );

  await assert.rejects(
    () =>
      executeLocodeArtifactTool(service, LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME, {
        fileId: 'page1',
        cases: [
          {
            name: '缺少定位的点击',
            content: { kind: 'page', steps: [{ type: 'click' }] },
          },
        ],
      }),
    /缺少有效 locator/,
  );

  await assert.rejects(
    () =>
      executeLocodeArtifactTool(service, LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME, {
        fileId: 'page1',
        cases: [
          {
            name: '缺少输入值',
            content: {
              kind: 'page',
              steps: [{ type: 'fill', locator: { nodeId: 'batch-input' } }],
            },
          },
        ],
      }),
    /缺少 value/,
  );

  await assert.rejects(
    () =>
      executeLocodeArtifactTool(service, LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME, {
        fileId: 'page1',
        cases: [
          {
            name: '缺少断言期望',
            content: { kind: 'page', steps: [{ type: 'assertGatewayPayload' }] },
          },
        ],
      }),
    /缺少 expected/,
  );
});

test('LocodeArtifactService reads page/api/flow backend drafts as editor JSON', async () => {
  const fetchImpl: typeof fetch = async (url) => {
    const parsed = new URL(String(url));
    if (parsed.pathname.endsWith('/snapshot'))
      return workspaceFixture({
        ...emptyFileTree(),
        nodes: ['page', 'api', 'flow'].map((fileType) => ({
          id: `${fileType}-node`,
          remoteId: `${fileType}1`,
          type: 'file',
          fileType,
          name: fileType,
          parentId: null,
          createdAt: 1,
          updatedAt: 1,
        })),
      })(parsed.pathname)!;
    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', appName: '测试应用' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/list/app1')) {
      return jsonResponse({
        code: 0,
        data: [{ moduleId: 'mod1', applicationId: 'app1', moduleName: '模块一' }],
      });
    }
    if (parsed.pathname.endsWith('/page/info/draft/query')) {
      return jsonResponse({ code: 0, data: [{ pageId: 'page1', pageName: '页面一' }] });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/query')) {
      return jsonResponse({ code: 0, data: [{ optApiId: 'api1', optName: '接口一' }] });
    }
    if (parsed.pathname.endsWith('/flow/define/draft/query')) {
      return jsonResponse({ code: 0, data: [{ flowCode: 'flow1', flowName: '流程一' }] });
    }
    if (parsed.pathname.endsWith('/page/info/draft/page1')) {
      return jsonResponse({
        code: 0,
        data: {
          pageId: 'page1',
          pageName: '页面一',
          pageDefinition: JSON.stringify({ body: pageDoc.body }),
          dataStructure: JSON.stringify({ state: { count: 1 } }),
        },
      });
    }
    if (parsed.pathname.endsWith('/dde/info/draft/api1')) {
      return jsonResponse({
        code: 0,
        data: {
          optApiId: 'api1',
          optName: '接口一',
          routeUrl: '/api/one',
          dataOptDescJson: {
            nodes: [
              {
                id: 'node_start',
                type: 'start',
                name: '开始',
                callParams: {},
                position: { x: 0, y: 0 },
              },
            ],
            edges: [],
          },
          schemaProps: {
            gatewayEditorDocument: apiDoc,
          },
        },
      });
    }
    if (parsed.pathname.endsWith('/flow/define/draft/flow1')) {
      return jsonResponse({
        code: 0,
        data: {
          flowCode: 'flow1',
          flowName: '流程一',
          flowJsonDesc: { nodes: flowDoc.nodes, edges: flowDoc.edges },
        },
      });
    }
    return jsonResponse({ code: 0, data: [] });
  };

  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });

  const page = await service.readFile({ fileId: 'page-node', fileType: 'page' });
  const api = await service.readFile({ fileId: 'api-node', fileType: 'api' });
  const flow = await service.readFile({ fileId: 'flow-node', fileType: 'flow' });

  assert.ok(page.content);
  assert.ok(api.content);
  assert.ok(flow.content);
  assert.equal(page.content.id, 'page1');
  assert.deepEqual(page.content.state, { count: 1 });
  assert.equal(api.content.type, 'api-gateway');
  assert.deepEqual(api.content.nodes, apiDoc.nodes);
  assert.deepEqual((api.content.meta as { routeUrl?: string }).routeUrl, '/api/one');
  assert.equal(flow.content.type, 'workflow-flow');
  assert.deepEqual(flow.content.edges, flowDoc.edges);
});

const pageDoc = {
  id: 'a0000001',
  name: '测试页面',
  body: { id: 'root', component: 'Container', children: [] },
};

const apiDoc = {
  id: 'a0000002',
  name: '测试接口',
  type: 'api-gateway',
  meta: { taskType: 'G', routeUrl: '/test/list', requestBodyType: 'obj' },
  params: {},
  nodes: [
    {
      id: 'node_start',
      kind: 'start',
      label: '开始',
      position: { x: 0, y: 0 },
      config: { httpMethod: 'GET', path: '/test/list' },
    },
    {
      id: 'node_end',
      kind: 'end',
      label: '结束',
      position: { x: 240, y: 0 },
      config: { resultType: 'data', returnData: { __type__: 'variable', value: 'node_start' } },
    },
  ],
  edges: [
    {
      id: 'edge-start-end',
      source: 'node_start',
      sourceHandle: 'request',
      target: 'node_end',
      targetHandle: 'result',
    },
  ],
};

const flowDoc = {
  id: 'a0000003',
  name: '测试流程',
  type: 'workflow-flow',
  attrs: { flowName: '测试流程', moduleId: 'business-flow' },
  layout: { version: 1, direction: 'horizontal', engineVersion: 'test' },
  nodes: [
    { id: 'node-start', type: 'start', x: 80, y: 120, properties: { nodeName: '开始' } },
    { id: 'node-end', type: 'end', x: 320, y: 120, properties: { nodeName: '结束' } },
  ],
  edges: [
    {
      id: 'edge-start-end',
      startNodeId: 'node-start',
      endNodeId: 'node-end',
      type: 'customLine',
      properties: {},
      layout: {
        version: 1,
        mode: 'auto',
        points: [
          { x: 112, y: 136 },
          { x: 320, y: 136 },
        ],
        sourcePort: { side: 'right', offset: 0.5, mode: 'auto' },
        targetPort: { side: 'left', offset: 0.5, mode: 'auto' },
      },
    },
  ],
};

const reactPageSource = `
type ReactPageProps = {
  React: typeof import('react');
  antd: typeof import('antd');
};

export default function Page({ React, antd }: ReactPageProps) {
  const { Button } = antd;
  const [count, setCount] = React.useState(0);
  return <Button onClick={() => setCount(count + 1)}>Count: {count}</Button>;
}
`.trim();

interface TestManifestNode extends Record<string, unknown> {
  id: string;
  type: 'directory' | 'file';
  name: string;
  parentId: string | null;
}

function testDirectoryNode(
  id: string,
  name: string,
  parentId: string | null = null,
): TestManifestNode {
  return {
    id,
    type: 'directory',
    name,
    parentId,
    createdAt: 1,
    updatedAt: 1,
  };
}

function testFileNode(
  id: string,
  name: string,
  fileType: 'page' | 'api',
  parentId: string | null = null,
): TestManifestNode {
  return {
    id,
    type: 'file',
    fileType,
    name,
    parentId,
    remoteId: id,
    remoteModuleId: 'app1_files',
    createdAt: 1,
    updatedAt: 1,
  };
}

function createV2FileOperationHarness(initialNodes: TestManifestNode[]) {
  const requests: Array<{ method: string; pathname: string; body?: unknown }> = [];
  let revision = '1';
  let manifest: Record<string, unknown> = {
    version: 1,
    applicationId: 'app1',
    updatedAt: '2026-06-17T10:00:00.000Z',
    nodes: structuredClone(initialNodes),
    tombstones: [],
  };
  const receipts = new Map<string, { fingerprint: string; result: Record<string, unknown> }>();
  const fetchImpl: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url));
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, pathname: parsed.pathname, body });

    if (parsed.pathname.endsWith('/app/info/app1')) {
      return jsonResponse({
        code: 0,
        data: { generation: '7', applicationId: 'app1', topUnit: 'UNIT1' },
      });
    }
    if (parsed.pathname.endsWith('/app/module/list/app1')) {
      return jsonResponse({
        code: 0,
        data: [
          { moduleId: 'app1_files', applicationId: 'app1', moduleName: '内部文件模块（勿删）' },
          { moduleId: 'app1_flow', applicationId: 'app1', moduleName: '内部流程模块（勿删）' },
        ],
      });
    }
    if (method === 'GET' && parsed.pathname.endsWith('/app/workspace/app1/snapshot')) {
      return jsonResponse({
        code: 0,
        data: {
          applicationId: 'app1',
          mode: 'v2',
          generation: '7',
          revision,
          minRetainedRevision: '0',
          fileTree: manifest,
        },
      });
    }
    if (method === 'POST' && parsed.pathname.endsWith('/app/workspace/app1/commit')) {
      const command = body as {
        operationId: string;
        transactionId: string;
        baseRevision: string;
        operations: Array<{ kind?: string; manifest?: Record<string, unknown> }>;
      };
      const fingerprint = JSON.stringify(command);
      const receipt = receipts.get(command.operationId);
      if (receipt) {
        assert.equal(receipt.fingerprint, fingerprint);
        return jsonResponse({
          code: 0,
          data: { ...receipt.result, fileTree: manifest, idempotentReplay: true },
        });
      }
      if (command.baseRevision !== revision) {
        return new Response(
          JSON.stringify({
            code: 'WORKSPACE_REVISION_CONFLICT',
            message: 'workspace revision conflict',
          }),
          { status: 409, headers: { 'content-type': 'application/json' } },
        );
      }
      assert.equal(command.operations.length, 1);
      assert.equal(command.operations[0]?.kind, 'replaceManifest');
      assert.ok(command.operations[0]?.manifest);
      manifest = structuredClone(command.operations[0]!.manifest!);
      revision = String(Number(revision) + 1);
      const result = {
        status: 'committed',
        applicationId: 'app1',
        operationId: command.operationId,
        transactionId: command.transactionId,
        revision,
        fileTree: manifest,
      };
      receipts.set(command.operationId, { fingerprint, result });
      return jsonResponse({ code: 0, data: result });
    }
    return jsonResponse({ code: 0, data: body ?? {} });
  };

  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: withResourceWriteState('app1', fetchImpl),
  });
  return {
    service,
    requests,
    getManifestNodes: () => structuredClone(manifest.nodes as TestManifestNode[]),
    advanceRevision: () => {
      revision = String(Number(revision) + 1);
    },
  };
}

test('file tree pages retain the full denominator and every stable identity once', async () => {
  const initial = Array.from({ length: 137 }, (_, i) =>
    testFileNode(`file_${String(i).padStart(3, '0')}`, `Item ${i}`, 'page'),
  );
  const harness = createV2FileOperationHarness(initial);
  const first = await harness.service.listFileTree();
  assert.equal(first.nodes.length, 50);
  assert.deepEqual(first.nodePage, {
    total: 137,
    matched: 137,
    offset: 0,
    limit: 50,
    returned: 50,
    hasMore: true,
    nextOffset: 50,
  });
  assert.equal('flatNodes' in first, false);
  assert.equal(
    first.nodes.some((node) => 'children' in node),
    false,
  );
  const second = await harness.service.listFileTree({ offset: 50, expectedRevision: '1' });
  const third = await harness.service.listFileTree({
    offset: second.nodePage.nextOffset!,
    expectedRevision: '1',
  });
  assert.equal(third.nodePage.nextOffset, null);
  assert.equal(third.nodePage.returned, 37);
  assert.deepEqual(
    [...first.nodes, ...second.nodes, ...third.nodes].map((n) => n.id),
    initial.map((n) => n.id),
  );
  assert.equal(
    harness.requests.some((r) => r.method !== 'GET'),
    false,
  );
});

test('file tree path filtering excludes siblings but retains parent and remote identities', async () => {
  const harness = createV2FileOperationHarness([
    testDirectoryNode('dir', 'Scope'),
    testDirectoryNode('sibling', 'ScopeExtra'),
    testFileNode('target', 'Item', 'page', 'dir'),
    testFileNode('other', 'Item', 'page', 'sibling'),
  ]);
  const tree = (await executeLocodeArtifactTool(harness.service, LOCODE_FILE_TREE_LIST_TOOL_NAME, {
    pathPrefix: '\\Scope\\',
    limit: 1,
  })) as Awaited<ReturnType<LocodeArtifactService['listFileTree']>>;
  assert.equal(tree.nodePage.total, 4);
  assert.equal(tree.nodePage.matched, 2);
  assert.equal(tree.nodes[0]?.id, 'dir');
  const next = await harness.service.listFileTree({
    pathPrefix: '/Scope',
    offset: 1,
    expectedRevision: tree.workspaceSync.revision,
  });
  assert.deepEqual(
    next.nodes.map((n) => [n.id, n.parentId, n.remoteId, n.path]),
    [['target', 'dir', 'target', '/Scope/Item.page.json']],
  );
  const missing = await harness.service.listFileTree({ pathPrefix: '/Missing' });
  assert.equal(missing.nodePage.total, 4);
  assert.equal(missing.nodePage.matched, 0);
  assert.equal(missing.nodePage.nextOffset, null);
});

test('file tree continuation refuses changed revisions rather than mixing pages', async () => {
  const harness = createV2FileOperationHarness([testDirectoryNode('dir', 'Scope')]);
  const first = await harness.service.listFileTree();
  harness.advanceRevision();
  await assert.rejects(
    () =>
      harness.service.listFileTree({ offset: 1, expectedRevision: first.workspaceSync.revision }),
    /revision changed/,
  );
  const restarted = await harness.service.listFileTree({ expectedRevision: '2' });
  assert.equal(restarted.workspaceSync.revision, '2');
  assert.equal(
    harness.requests.some((r) => r.method !== 'GET'),
    false,
  );
});

test('file tree invalid paging and revisions fail before backend I/O', async () => {
  const harness = createV2FileOperationHarness([]);
  for (const input of [
    { offset: -1 },
    { offset: 0.5 },
    { limit: 0 },
    { limit: 101 },
    { limit: Number.MAX_SAFE_INTEGER + 1 },
    { expectedRevision: '' },
  ]) {
    await assert.rejects(() => harness.service.listFileTree(input));
  }
  await assert.rejects(() =>
    executeLocodeArtifactTool(harness.service, LOCODE_FILE_TREE_LIST_TOOL_NAME, { pathPrefix: 7 }),
  );
  await assert.rejects(() =>
    executeLocodeArtifactTool(harness.service, LOCODE_FILE_TREE_LIST_TOOL_NAME, {
      expectedRevision: 1,
    }),
  );
  assert.equal(harness.requests.length, 0);
});

function emptyFileTree(): Record<string, unknown> {
  return {
    version: 1,
    applicationId: 'app1',
    updatedAt: '2026-06-17T10:00:00.000Z',
    nodes: [],
    tombstones: [],
  };
}

function jsonResponse(payload: unknown, status = 200): Response {
  const fixtureEnvelope = payload as { data?: Record<string, unknown> };
  const fixtureData = fixtureEnvelope?.data ?? (payload as Record<string, unknown>);
  if (fixtureData && typeof fixtureData === 'object' && !Array.isArray(fixtureData)) {
    const data = fixtureData;
    if (
      data.mode === 'v2' ||
      (data.applicationId &&
        !data.moduleId &&
        !data.pageId &&
        !data.optApiId &&
        !data.flowCode &&
        !data.docId)
    )
      data.generation = '7';
  }
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
