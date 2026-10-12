import assert from 'node:assert/strict';
import test from 'node:test';
import { resourceWriteStateResponse } from './resourceWriteState.js';

import { LocodeArtifactService } from '../src/artifactService.js';
import {
  createMcpWriteActivityContext,
  isMcpPersistentWriteToolCall,
  reportMcpActivityFailed,
  reportMcpActivitySucceeded,
} from '../src/activity.js';
import { executeLocodeArtifactToolWithActivity } from '../src/toolHandlers.js';
import { LocodePartialWriteError } from '../src/partialWrite.js';
import {
  LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME,
  LOCODE_DB_DELETE_TABLE_ROWS_TOOL_NAME,
  LOCODE_DB_INSERT_TABLE_ROWS_TOOL_NAME,
  LOCODE_DB_PUBLISH_TABLE_TOOL_NAME,
  LOCODE_DB_REVERT_TABLE_TOOL_NAME,
  LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME,
  LOCODE_DB_SAVE_METADATA_RELATION_TOOL_NAME,
  LOCODE_DB_SEED_MOCK_DATA_TOOL_NAME,
  LOCODE_DB_SYNC_METADATA_TOOL_NAME,
  LOCODE_DB_UPDATE_TABLE_ROWS_TOOL_NAME,
  LOCODE_DICTIONARY_CREATE_TOOL_NAME,
  LOCODE_DICTIONARY_UPDATE_TOOL_NAME,
  LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME,
  LOCODE_GATEWAY_RUN_TOOL_NAME,
  LOCODE_MENU_COMMIT_TOOL_NAME,
  LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME,
  LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME,
  LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME,
  LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME,
} from '../src/toolDefinitions.js';
import type { McpActivityEventV1 } from '@shenbi/locode-mcp-activity';

function createService() {
  return new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app-activity',
    fetchImpl: async () => new Response(JSON.stringify({ data: {} }), { status: 200 }),
  });
}

test('artifact commit producer emits stable file targets and a primary target', async () => {
  const service = createService();
  const input = { stageId: 'stage-1' };
  const context = createMcpWriteActivityContext(service, LOCODE_ARTIFACT_COMMIT_TOOL_NAME, input);
  assert.ok(context);
  const activity = await reportMcpActivitySucceeded(
    service,
    context,
    LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
    input,
    {
      committed: [
        {
          fileId: 'page-1',
          fileType: 'page',
          name: '订单页',
          operation: 'create',
          published: true,
        },
        {
          fileId: 'api-1',
          fileType: 'api',
          name: '订单接口',
          operation: 'update',
          published: true,
        },
      ],
    },
  );
  assert.deepEqual(
    activity.targets.map((target) => [target.kind, target.targetId]),
    [
      ['file', 'file:page-1'],
      ['file', 'file:api-1'],
    ],
  );
  assert.equal(activity.primaryTargetId, 'file:api-1');
});

test('activity targets are deduplicated and bounded before they enter the outbox', async () => {
  const service = createService();
  const input = { stageId: 'stage-many-targets' };
  const context = createMcpWriteActivityContext(service, LOCODE_ARTIFACT_COMMIT_TOOL_NAME, input);
  assert.ok(context);
  const committed = [
    ...Array.from({ length: 55 }, (_, index) => ({
      fileId: `page-${index}`,
      fileType: 'page',
      operation: 'create',
    })),
    { fileId: 'page-10', fileType: 'page', operation: 'update' },
  ];

  const activity = await reportMcpActivitySucceeded(
    service,
    context,
    LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
    input,
    { committed },
  );

  assert.equal(activity.targets.length, 50);
  assert.equal(new Set(activity.targets.map((target) => target.targetId)).size, 50);
  assert.equal(
    activity.targets.some((target) => target.targetId === 'file:page-0'),
    false,
  );
  assert.equal(activity.targets.at(-1)?.targetId, 'file:page-10');
  assert.equal(activity.primaryTargetId, 'file:page-10');
});

test('failed activity messages are bounded by the shared wire contract', async () => {
  const service = createService();
  const input = { stageId: 'stage-long-failure' };
  const context = createMcpWriteActivityContext(service, LOCODE_ARTIFACT_COMMIT_TOOL_NAME, input);
  assert.ok(context);

  const activity = await reportMcpActivityFailed(service, context, new Error('x'.repeat(2_000)));

  assert.equal(activity.failure?.message.length, 1_024);
  assert.match(activity.failure?.message ?? '', /…$/);
});

test('database structure producers emit resource and table focus targets', async () => {
  const service = createService();
  const cases = [
    [
      LOCODE_DB_REVERT_TABLE_TOOL_NAME,
      { confirmWrite: true, resourceId: 'db-1', draftTableId: 'table-1' },
      {
        resourceId: 'db-1',
        result: [{ status: 'reverted', draftTableId: 'table-1', tableName: 'orders' }],
      },
      'draft-reverted',
    ],
    [
      LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME,
      { confirmWrite: true, resourceId: 'db-1', tableName: 'orders' },
      { confirmed: true, resourceId: 'db-1', tableId: 'table-1', tableName: 'orders' },
      'draft-created',
    ],
    [
      LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME,
      { confirmWrite: true, resourceId: 'db-1', tableId: 'table-1' },
      { confirmed: true, resourceId: 'db-1', tableId: 'table-1', tableName: 'orders' },
      'columns-updated',
    ],
    [
      LOCODE_DB_PUBLISH_TABLE_TOOL_NAME,
      { confirmPublish: true, resourceId: 'db-1', tableId: 'table-1' },
      { confirmed: true, resourceId: 'db-1', tableId: 'table-1', tableName: 'orders' },
      'published',
    ],
  ] as const;
  for (const [toolName, input, result, expectedAction] of cases) {
    const context = createMcpWriteActivityContext(service, toolName, input);
    assert.ok(context);
    const activity = await reportMcpActivitySucceeded(service, context, toolName, input, result);
    const target = activity.targets[0];
    assert.equal(target?.kind, 'database');
    if (target?.kind !== 'database') continue;
    assert.equal(target.resourceId, 'db-1');
    assert.equal(target.tableName, 'orders');
    assert.equal(target.action, expectedAction);
    assert.deepEqual(target.focus, {
      kind: 'database-table',
      resourceId: 'db-1',
      tableName: 'orders',
      tableId: 'table-1',
    });
  }
});

test('metadata sync semantic failure emits failed activity without synced targets', async () => {
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app-sync-activity',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: async (url, init) => {
      const resourceState = resourceWriteStateResponse(url, 'app-sync-activity');
      if (resourceState) return resourceState;
      const pathname = new URL(String(url)).pathname;
      if (pathname.endsWith('/app/info/app-sync-activity')) {
        return jsonResponse({
          code: 0,
          data: { generation: '7', applicationId: 'app-sync-activity' },
        });
      }
      if (pathname.endsWith('/app/info/resources/services/app-sync-activity')) {
        return jsonResponse({
          code: 0,
          data: { objList: [{ serviceId: 'db-sync-activity', asDefault: 'T' }] },
        });
      }
      if (pathname.endsWith('/res/meta/syncTables') && init?.method === 'POST') {
        return jsonResponse({
          code: 0,
          data: {
            databaseId: 'db-sync-activity',
            tables: [
              {
                tableName: 'TODO_ITEM',
                metadataTableId: null,
                syncStatus: 'physical_missing',
                physical: null,
                metadata: null,
              },
            ],
          },
        });
      }
      return jsonResponse({ code: 0, data: [] });
    },
  });
  await service.readDatabaseContext({ resourceId: 'db-sync-activity' });
  const activities: McpActivityEventV1[] = [];
  const originalRecordActivity = service.recordMcpActivity.bind(service);
  service.recordMcpActivity = async (input) => {
    const activity = await originalRecordActivity(input);
    activities.push(activity);
    return activity;
  };

  await assert.rejects(
    executeLocodeArtifactToolWithActivity(service, LOCODE_DB_SYNC_METADATA_TOOL_NAME, {
      resourceId: 'db-sync-activity',
      tableNames: ['TODO_ITEM'],
      confirmWrite: true,
    }),
    /TODO_ITEM: syncStatus=physical_missing/,
  );

  assert.deepEqual(
    activities.map((activity) => activity.phase),
    ['started', 'failed'],
  );
  assert.deepEqual(activities[1]?.targets, []);
});

test('page test save uses the persisted mobile target type for navigation', async () => {
  const service = createService();
  const input = { fileId: 'mobile-page-1' };
  const context = createMcpWriteActivityContext(
    service,
    LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME,
    input,
  );
  assert.ok(context);
  const activity = await reportMcpActivitySucceeded(
    service,
    context,
    LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME,
    input,
    { revision: 'revision-mobile-tests', stats: { targetFileType: 'mobile' } },
  );
  assert.deepEqual(activity.targets, [
    {
      targetId: 'file:mobile-page-1',
      kind: 'file',
      fileId: 'mobile-page-1',
      surface: 'mobile',
      action: 'test-saved',
    },
  ]);
  assert.equal(activity.workspace?.revision, 'revision-mobile-tests');
});

test('API test and contract metadata saves include workspace checkpoints', async () => {
  const service = createService();
  for (const [toolName, revision] of [
    [LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME, 'revision-api-tests'],
    [LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME, 'revision-swagger'],
  ] as const) {
    const input = { fileId: 'api-workspace-1' };
    const context = createMcpWriteActivityContext(service, toolName, input);
    assert.ok(context);
    const activity = await reportMcpActivitySucceeded(service, context, toolName, input, {
      revision,
    });
    assert.deepEqual(activity.workspace, {
      changeId: `workspace:${revision}`,
      revision,
      updatedAt: activity.workspace?.updatedAt,
      reason: 'file-tree-manifest-updated',
    });
    assert.match(activity.workspace?.updatedAt ?? '', /^\d{4}-\d{2}-\d{2}T/);
  }
});

test('unconfirmed database previews do not create activity contexts', () => {
  const service = createService();
  assert.equal(
    createMcpWriteActivityContext(service, LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME, {
      confirmWrite: false,
    }),
    undefined,
  );
});

test('persistent write coverage excludes previews, runs, and unconfirmed database writes', () => {
  const alwaysPersistent = [
    LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
    LOCODE_MENU_COMMIT_TOOL_NAME,
    LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME,
    LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME,
    LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME,
    LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME,
  ];
  for (const toolName of alwaysPersistent) {
    assert.equal(isMcpPersistentWriteToolCall(toolName, {}), true, toolName);
  }

  const confirmedWrites = [
    [LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME, 'confirmWrite'],
    [LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME, 'confirmWrite'],
    [LOCODE_DB_SYNC_METADATA_TOOL_NAME, 'confirmWrite'],
    [LOCODE_DB_SAVE_METADATA_RELATION_TOOL_NAME, 'confirmWrite'],
    [LOCODE_DB_INSERT_TABLE_ROWS_TOOL_NAME, 'confirmWrite'],
    [LOCODE_DB_UPDATE_TABLE_ROWS_TOOL_NAME, 'confirmWrite'],
    [LOCODE_DB_DELETE_TABLE_ROWS_TOOL_NAME, 'confirmWrite'],
    [LOCODE_DB_SEED_MOCK_DATA_TOOL_NAME, 'confirmWrite'],
    [LOCODE_DICTIONARY_CREATE_TOOL_NAME, 'confirmWrite'],
    [LOCODE_DICTIONARY_UPDATE_TOOL_NAME, 'confirmWrite'],
    [LOCODE_DB_PUBLISH_TABLE_TOOL_NAME, 'confirmPublish'],
  ] as const;
  for (const [toolName, confirmation] of confirmedWrites) {
    assert.equal(
      isMcpPersistentWriteToolCall(toolName, { [confirmation]: false }),
      false,
      toolName,
    );
    assert.equal(isMcpPersistentWriteToolCall(toolName, { [confirmation]: true }), true, toolName);
  }
  assert.equal(isMcpPersistentWriteToolCall(LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME, {}), false);
  assert.equal(isMcpPersistentWriteToolCall(LOCODE_GATEWAY_RUN_TOOL_NAME, {}), false);
});

test('dictionary write activity keeps V1 targets empty and carries encoded catalog focus', async () => {
  const service = createService();
  const context = createMcpWriteActivityContext(service, LOCODE_DICTIONARY_CREATE_TOOL_NAME, {
    catalogCode: '考勤:类别/一',
    confirmWrite: true,
  });
  assert.ok(context);
  assert.match(
    context.operationId,
    /:dictionary:%E8%80%83%E5%8B%A4%3A%E7%B1%BB%E5%88%AB%2F%E4%B8%80:/,
  );
  const activity = await reportMcpActivitySucceeded(
    service,
    context,
    LOCODE_DICTIONARY_CREATE_TOOL_NAME,
    { catalogCode: '考勤:类别/一', confirmWrite: true },
    { confirmed: true },
  );
  assert.deepEqual(activity.targets, []);
});

test('artifact partial failure navigates only completed targets and then preserves failure', async () => {
  const activities: McpActivityEventV1[] = [];
  const service = {
    applicationId: 'app-partial-artifact',
    recordMcpActivity: async (
      input: Omit<McpActivityEventV1, 'schemaVersion' | 'applicationId' | 'statusScope' | 'source'>,
    ) => {
      const activity: McpActivityEventV1 = {
        schemaVersion: 1,
        ...input,
        applicationId: 'app-partial-artifact',
        statusScope: 'scope-partial-artifact',
      };
      activities.push(activity);
      return activity;
    },
    commitStage: async () => {
      throw new Error('发布第二个页面失败');
    },
    readMcpArtifactStagePartialResult: async () => ({
      result: {
        committed: [
          {
            fileId: 'page-success',
            fileType: 'page',
            name: '已成功页面',
            operation: 'create',
            published: true,
          },
        ],
      },
      completedCount: 1,
      failureTarget: '失败页面',
    }),
  };

  await assert.rejects(
    executeLocodeArtifactToolWithActivity(service as never, LOCODE_ARTIFACT_COMMIT_TOOL_NAME, {
      stageId: 'stage-partial',
    }),
    /发布第二个页面失败/,
  );

  assert.deepEqual(
    activities.map((activity) => activity.phase),
    ['started', 'succeeded', 'failed'],
  );
  assert.deepEqual(
    activities[1]?.targets.map((target) => target.targetId),
    ['file:page-success'],
  );
  assert.deepEqual(
    activities[2]?.targets.map((target) => target.targetId),
    ['file:page-success'],
  );
  assert.equal(activities[2]?.failure?.code, 'PARTIAL_WRITE');
  assert.match(activities[2]?.failure?.message ?? '', /失败目标：失败页面/);
});

test('database row partial failure reports only rows confirmed written', async () => {
  let writeAttempt = 0;
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app-db-partial',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: async (url, init) => {
      const pathname = new URL(String(url)).pathname;
      if (pathname.endsWith('/app/info/app-db-partial')) {
        return jsonResponse({
          code: 0,
          data: { generation: '7', applicationId: 'app-db-partial' },
        });
      }
      if (pathname.endsWith('/app/info/resources/services/app-db-partial')) {
        return jsonResponse({
          code: 0,
          data: { objList: [{ serviceId: 'db-partial', asDefault: 'T' }] },
        });
      }
      if (pathname.endsWith('/res/meta/tables/db-partial')) {
        return jsonResponse({
          code: 0,
          data: { objList: [{ tableId: 'table-orders', tableName: 'ORDERS' }] },
        });
      }
      if (pathname.endsWith('/res/meta/table/table-orders')) {
        return jsonResponse({
          code: 0,
          data: { tableId: 'table-orders', tableName: 'ORDERS' },
        });
      }
      if (pathname.endsWith('/res/meta/columns/table-orders')) {
        return jsonResponse({
          code: 0,
          data: { objList: [{ columnName: 'ORDER_ID', propertyName: 'orderId' }] },
        });
      }
      if (pathname.endsWith('/res/data/table-orders') && init?.method === 'POST') {
        writeAttempt += 1;
        return writeAttempt === 1
          ? jsonResponse({ code: 0, data: {} })
          : jsonResponse({ error: 'second row rejected' }, 500);
      }
      return jsonResponse({ code: 0, data: [] });
    },
  });
  const activities: McpActivityEventV1[] = [];
  const originalRecordActivity = service.recordMcpActivity.bind(service);
  service.recordMcpActivity = async (input) => {
    const activity = await originalRecordActivity(input);
    activities.push(activity);
    return activity;
  };

  await assert.rejects(
    executeLocodeArtifactToolWithActivity(service, LOCODE_DB_INSERT_TABLE_ROWS_TOOL_NAME, {
      resourceId: 'db-partial',
      tableName: 'ORDERS',
      rows: [{ orderId: '1' }, { orderId: '2' }],
      confirmWrite: true,
    }),
    /second row rejected/,
  );

  assert.deepEqual(
    activities.map((activity) => activity.phase),
    ['started', 'succeeded', 'failed'],
  );
  const partialTarget = activities[1]?.targets[0];
  assert.equal(partialTarget?.kind, 'database');
  if (partialTarget?.kind === 'database') {
    assert.equal(partialTarget.tableName, 'ORDERS');
    assert.equal(partialTarget.affectedRows, 1);
  }
  assert.deepEqual(activities[2]?.targets, activities[1]?.targets);
  assert.equal(activities[2]?.failure?.code, 'PARTIAL_WRITE');
});

test('draft column save preserves the write receipt but reports failed readback', async () => {
  let draftReadCount = 0;
  let writeCount = 0;
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app-db-columns-partial',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: async (url, init) => {
      const resourceState = resourceWriteStateResponse(url, 'app-db-columns-partial');
      if (resourceState) return resourceState;
      const pathname = new URL(String(url)).pathname;
      const method = init?.method ?? 'GET';
      if (pathname.endsWith('/app/info/app-db-columns-partial')) {
        return jsonResponse({
          code: 0,
          data: { generation: '7', applicationId: 'app-db-columns-partial' },
        });
      }
      if (pathname.endsWith('/app/info/resources/services/app-db-columns-partial')) {
        return jsonResponse({
          code: 0,
          data: { objList: [{ serviceId: 'db-columns', asDefault: 'T' }] },
        });
      }
      if (pathname.endsWith('/res/table/list/db-columns')) {
        return jsonResponse({
          code: 0,
          data: { objList: [{ tableId: 'draft-orders', tableName: 'orders' }] },
        });
      }
      if (pathname.endsWith('/res/table/draft-orders') && method === 'GET') {
        draftReadCount += 1;
        return draftReadCount === 1
          ? jsonResponse({
              code: 0,
              data: {
                tableId: 'draft-orders',
                serviceId: 'db-columns',
                tableName: 'orders',
                tableLabelName: '订单表',
                metadataJson: { columns: [] },
              },
            })
          : jsonResponse({ error: 'draft readback unavailable' }, 500);
      }
      if (pathname.endsWith('/res/table') && method === 'PUT') {
        writeCount++;
        return jsonResponse({ code: 0, data: { saved: true } });
      }
      return jsonResponse({ code: 0, data: [] });
    },
  });
  const activities: McpActivityEventV1[] = [];
  const originalRecordActivity = service.recordMcpActivity.bind(service);
  service.recordMcpActivity = async (input) => {
    const activity = await originalRecordActivity(input);
    activities.push(activity);
    return activity;
  };

  await service.readDatabaseContext({ resourceId: 'db-columns' });
  await assert.rejects(
    executeLocodeArtifactToolWithActivity(service, LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME, {
      resourceId: 'db-columns',
      tableId: 'draft-orders',
      expectedFingerprint: 'baseline-1',
      columns: [{ columnName: 'id', fieldType: 'long' }],
      confirmWrite: true,
    }),
    (error: unknown) => {
      assert.ok(error instanceof LocodePartialWriteError);
      assert.equal(error.details.completedCount, 1);
      assert.match(error.details.failureTarget ?? '', /readback/);
      assert.equal((error.details.result as { draftTable?: unknown }).draftTable, undefined);
      return true;
    },
  );
  assert.equal(writeCount, 1);

  assert.deepEqual(
    activities.map((activity) => activity.phase),
    ['started', 'succeeded', 'failed'],
  );
  const target = activities[1]?.targets[0];
  assert.equal(target?.kind, 'database');
  if (target?.kind === 'database') {
    assert.equal(target.resourceId, 'db-columns');
    assert.equal(target.tableId, 'draft-orders');
    assert.equal(target.tableName, 'orders');
    assert.equal(target.action, 'columns-updated');
  }
});

test('direct draft partial failure navigates the persisted resource but not the failed sync step', async () => {
  const activities: McpActivityEventV1[] = [];
  const service = {
    applicationId: 'app-partial-swagger',
    recordMcpActivity: async (
      input: Omit<McpActivityEventV1, 'schemaVersion' | 'applicationId' | 'statusScope' | 'source'>,
    ) => {
      const activity: McpActivityEventV1 = {
        schemaVersion: 1,
        ...input,
        applicationId: 'app-partial-swagger',
        statusScope: 'scope-partial-swagger',
      };
      activities.push(activity);
      return activity;
    },
    saveApiContractMetadata: async () => {
      throw new LocodePartialWriteError(new Error('workspace revision conflict'), {
        result: { fileId: 'api-persisted' },
        completedCount: 1,
        failureTarget: '工作区文件树同步',
      });
    },
  };

  await assert.rejects(
    executeLocodeArtifactToolWithActivity(
      service as never,
      LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME,
      { fileId: 'api-persisted', reviewedMetadata: { optDesc: 'Reviewed description' } },
    ),
    /workspace revision conflict/,
  );

  assert.deepEqual(
    activities.map((activity) => activity.phase),
    ['started', 'succeeded', 'failed'],
  );
  assert.deepEqual(
    activities[1]?.targets.map((target) => target.targetId),
    ['file:api-persisted'],
  );
  assert.deepEqual(activities[2]?.targets, activities[1]?.targets);
  assert.match(activities[2]?.failure?.message ?? '', /失败目标：工作区文件树同步/);
});

test('file copy targets the created nodes instead of the source node', async () => {
  const service = createService();
  const input = { stageId: 'file-stage-1' };
  const context = createMcpWriteActivityContext(
    service,
    LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME,
    input,
  );
  assert.ok(context);
  const activity = await reportMcpActivitySucceeded(
    service,
    context,
    LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME,
    input,
    {
      revision: 'revision-2',
      committed: [
        {
          action: 'copy',
          nodeId: 'source-file',
          nodeName: '订单页面',
          createdNodeIds: ['copy-file', 'copy-child'],
          targetParentPath: '/copies',
        },
      ],
    },
  );
  assert.deepEqual(
    activity.targets.map((target) => target.kind === 'workspace-node' && target.nodeId),
    ['copy-file', 'copy-child'],
  );
});

test('file rmdir reveals the surviving parent instead of the deleted node', async () => {
  const service = createService();
  const input = { stageId: 'file-stage-rmdir' };
  const context = createMcpWriteActivityContext(
    service,
    LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME,
    input,
  );
  assert.ok(context);
  const activity = await reportMcpActivitySucceeded(
    service,
    context,
    LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME,
    input,
    {
      revision: 'revision-rmdir',
      committed: [
        {
          action: 'rmdir',
          nodeId: 'deleted-directory',
          nodeName: '废弃目录',
          targetParentPath: '/业务目录',
        },
      ],
    },
  );
  assert.deepEqual(activity.targets, [
    {
      targetId: 'workspace-node:0:0',
      kind: 'workspace-node',
      action: 'rmdir',
      parentPath: '/业务目录',
      label: '废弃目录',
    },
  ]);
});

test('activity outbox retries without allowing succeeded to overtake started', async () => {
  const attempts: string[] = [];
  let resolveDelivered!: () => void;
  const delivered = new Promise<void>((resolve) => {
    resolveDelivered = resolve;
  });
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app-outbox',
    mcpStatusUrl: 'http://status.invalid/api/agent/mcp/status',
    mcpStatusScope: 'scope-outbox',
    fetchImpl: async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { activity?: { phase?: string } };
      attempts.push(body.activity?.phase ?? 'unknown');
      if (attempts.length === 1) return new Response('', { status: 503 });
      if (attempts.length === 3) resolveDelivered();
      return new Response('{}', { status: 200 });
    },
  });
  const common = {
    operationId: 'operation-outbox',
    occurredAt: new Date().toISOString(),
    toolName: LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
    targets: [],
  } as const;
  await service.recordMcpActivity({
    ...common,
    eventId: 'operation-outbox:started',
    phase: 'started',
  });
  await service.recordMcpActivity({
    ...common,
    eventId: 'operation-outbox:succeeded',
    phase: 'succeeded',
  });

  const timeout = new Promise<never>((_, reject) => {
    const timer = setTimeout(
      () => reject(new Error('activity outbox did not retry in time')),
      3_000,
    );
    timer.unref?.();
  });
  await Promise.race([delivered, timeout]);
  assert.deepEqual(attempts, ['started', 'started', 'succeeded']);
  await service.recordMcpActivity({
    ...common,
    eventId: 'operation-outbox:succeeded',
    phase: 'succeeded',
  });
  await new Promise<void>((resolve) => setTimeout(resolve, 25));
  assert.deepEqual(attempts, ['started', 'started', 'succeeded']);
});

test('activity is delivered before recordMcpActivity returns when the status hub is available', async () => {
  const attempts: string[] = [];
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app-immediate-activity',
    mcpStatusUrl: 'http://status.invalid/api/agent/mcp/status',
    mcpStatusScope: 'scope-immediate-activity',
    fetchImpl: async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { activity?: { eventId?: string } };
      attempts.push(body.activity?.eventId ?? 'unknown');
      return new Response('{}', { status: 200 });
    },
  });

  await service.recordMcpActivity({
    eventId: 'operation-immediate:succeeded',
    operationId: 'operation-immediate',
    phase: 'succeeded',
    occurredAt: new Date().toISOString(),
    toolName: LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
    targets: [],
  });

  assert.deepEqual(attempts, ['operation-immediate:succeeded']);
  await service.recordMcpActivity({
    eventId: 'operation-immediate:succeeded',
    operationId: 'operation-immediate',
    phase: 'succeeded',
    occurredAt: new Date().toISOString(),
    toolName: LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
    targets: [],
  });
  assert.deepEqual(attempts, ['operation-immediate:succeeded']);
});

function jsonResponse(body: unknown, status = 200): Response {
  const fixtureEnvelope = body as { data?: Record<string, unknown> };
  const fixtureData = fixtureEnvelope?.data ?? (body as Record<string, unknown>);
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
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
