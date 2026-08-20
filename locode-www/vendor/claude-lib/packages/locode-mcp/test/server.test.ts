import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { recordMcpToolListActivity } from '../src/server.js';
import { createLocodeMcpServer } from '../src/server.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ProgressNotificationSchema } from '@modelcontextprotocol/sdk/types.js';
import {
  LOCODE_ARTIFACT_DIFF_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME,
} from '../src/toolDefinitions.js';

test('recordMcpToolListActivity records tool-list activity heartbeat', async () => {
  const calls: Array<{ source?: string; lastToolName?: string }> = [];
  const service = {
    recordMcpHeartbeat: async (input: { source?: string; lastToolName?: string }) => {
      calls.push(input);
    },
  };

  await recordMcpToolListActivity(service as never);

  assert.deepEqual(calls, [
    {
      source: 'stdio',
      lastToolName: 'tools_list',
    },
  ]);
});

test('write tool calls return structured activity and standard progress notifications', async () => {
  const activities: unknown[] = [];
  const service = {
    applicationId: 'app-server',
    recordMcpHeartbeat: async () => undefined,
    recordMcpActivity: async (input: Record<string, unknown>) => {
      const activity = {
        schemaVersion: 1,
        ...input,
        applicationId: 'app-server',
        statusScope: 'scope-server',
        source: { clientId: 'client-server', transport: 'stdio' },
      };
      activities.push(activity);
      return activity;
    },
    createDatabaseDraftTable: async () => ({
      operation: 'create_draft_table',
      confirmed: true,
      requiresConfirmation: false,
      resourceId: 'db-1',
      tableId: 'table-1',
      tableName: 'orders',
      endpoint: '/res/table',
      method: 'POST',
      payload: {},
      issues: [],
    }),
  };
  const server = createLocodeMcpServer(service as never);
  const client = new Client({ name: 'test-client', version: '1.0.0' }, { capabilities: {} });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const progress: Array<{ progress: number; total?: number; message?: string }> = [];
  client.setNotificationHandler(ProgressNotificationSchema, (notification) => {
    progress.push(notification.params);
  });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    const result = await client.callTool({
      name: LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME,
      arguments: {
        applicationId: 'app-server',
        resourceId: 'db-1',
        tableName: 'orders',
        tableLabelName: '订单',
        columns: [{ name: 'ID' }],
        confirmWrite: true,
      },
      _meta: { progressToken: 'write-progress' },
    });
    assert.equal(result.isError, undefined, JSON.stringify(result));
    assert.equal(
      (result.structuredContent as { result?: { confirmed?: boolean } }).result?.confirmed,
      true,
    );
    assert.equal(
      (result.structuredContent as { activity?: { phase?: string } }).activity?.phase,
      'succeeded',
    );
    const textResult = result.content.find((item) => item.type === 'text');
    assert.deepEqual(
      textResult?.type === 'text' ? JSON.parse(textResult.text) : undefined,
      (result.structuredContent as { result?: unknown }).result,
    );
    assert.deepEqual(
      progress.map((item) => [item.progress, item.total]),
      [
        [0, 1],
        [1, 1],
      ],
    );
    assert.deepEqual(
      activities.map((value) => (value as { phase?: string }).phase),
      ['started', 'succeeded'],
    );
  } finally {
    await client.close();
    await server.close();
  }
});

test('failed write tool calls send terminal progress and failed activity', async () => {
  const activities: unknown[] = [];
  const service = {
    applicationId: 'app-server-failure',
    recordMcpHeartbeat: async () => undefined,
    recordMcpActivity: async (input: Record<string, unknown>) => {
      const activity = {
        schemaVersion: 1,
        ...input,
        applicationId: 'app-server-failure',
        statusScope: 'scope-server-failure',
      };
      activities.push(activity);
      return activity;
    },
    createDatabaseDraftTable: async () => {
      throw new Error('draft write rejected');
    },
  };
  const server = createLocodeMcpServer(service as never);
  const client = new Client({ name: 'test-client', version: '1.0.0' }, { capabilities: {} });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const progress: Array<{ progress: number; total?: number; message?: string }> = [];
  client.setNotificationHandler(ProgressNotificationSchema, (notification) => {
    progress.push(notification.params);
  });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    const result = await client.callTool({
      name: LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME,
      arguments: {
        applicationId: 'app-server-failure',
        tableName: 'orders',
        tableLabelName: '订单',
        columns: [{ name: 'ID' }],
        confirmWrite: true,
      },
      _meta: { progressToken: 'write-failure-progress' },
    });
    assert.equal(result.isError, true);
    assert.deepEqual(
      progress.map((item) => [item.progress, item.total]),
      [
        [0, 1],
        [1, 1],
      ],
    );
    assert.match(progress.at(-1)?.message ?? '', /draft write rejected/);
    assert.deepEqual(
      activities.map((value) => (value as { phase?: string }).phase),
      ['started', 'failed'],
    );
  } finally {
    await client.close();
    await server.close();
  }
});

test('invalid artifact input is rejected before progress, activity, or service access', async () => {
  let stageCalls = 0;
  let heartbeatCalls = 0;
  let activityCalls = 0;
  const service = {
    applicationId: 'app-invalid-artifact',
    recordMcpHeartbeat: async () => {
      heartbeatCalls += 1;
    },
    recordMcpActivity: async () => {
      activityCalls += 1;
      return undefined;
    },
    stageArtifacts: async () => {
      stageCalls += 1;
      return { ok: true, issues: [], stageId: 'must-not-exist', artifacts: [] };
    },
  };
  const server = createLocodeMcpServer(service as never);
  const client = new Client({ name: 'test-client', version: '1.0.0' }, { capabilities: {} });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const progress: unknown[] = [];
  client.setNotificationHandler(ProgressNotificationSchema, (notification) => {
    progress.push(notification.params);
  });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    const result = await client.callTool({
      name: LOCODE_ARTIFACT_STAGE_TOOL_NAME,
      arguments: {
        applicationId: 'app-invalid-artifact',
        artifacts: [{ fileType: 'page', name: '没有 content 的页面' }],
      },
      _meta: { progressToken: 'invalid-artifact-progress' },
    });
    assert.equal(result.isError, true);
    const textResult = result.content.find((item) => item.type === 'text');
    assert.match(textResult?.type === 'text' ? textResult.text : '', /LOCODE_TOOL_INPUT_INVALID/);
    assert.match(textResult?.type === 'text' ? textResult.text : '', /content/);
    assert.equal(stageCalls, 0);
    assert.equal(heartbeatCalls, 0);
    assert.equal(activityCalls, 0);
    assert.deepEqual(progress, []);
  } finally {
    await client.close();
    await server.close();
  }
});

test('stdio MCP preserves a valid artifact payload larger than 64KB', async () => {
  const largeText = '大页面字段'.repeat(20_000);
  const input = {
    applicationId: 'app-large-artifact',
    artifacts: [
      {
        fileType: 'page',
        fileId: 'large-page',
        name: '大页面',
        content: {
          id: 'large-page',
          name: '大页面',
          body: { id: 'root', component: 'Container', children: [] },
          state: { largeText },
        },
      },
    ],
  };
  assert.ok(Buffer.byteLength(JSON.stringify(input), 'utf8') > 64 * 1024);
  let receivedSize = 0;
  const service = {
    applicationId: 'app-large-artifact',
    recordMcpHeartbeat: async () => undefined,
    diffArtifacts: async ({ artifacts }: { artifacts: unknown[] }) => {
      receivedSize = Buffer.byteLength(JSON.stringify(artifacts), 'utf8');
      return { ok: true, artifacts: [] };
    },
  };
  const server = createLocodeMcpServer(service as never);
  const client = new Client({ name: 'test-client', version: '1.0.0' }, { capabilities: {} });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    const result = await client.callTool({
      name: LOCODE_ARTIFACT_DIFF_TOOL_NAME,
      arguments: input,
    });
    assert.equal(result.isError, undefined, JSON.stringify(result));
    assert.ok(receivedSize > 64 * 1024);
  } finally {
    await client.close();
    await server.close();
  }
});

test('stdio MCP validates and snapshots a configured local artifact file', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'locode-server-local-files-'));
  t.after(async () => {
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(join(root, '账号管理'));
  const file = join(root, '账号管理', '账号列表.page.json');
  const original = {
    id: 'page-local-server',
    name: '账号列表',
    body: { id: 'root', component: 'Container', children: [] },
  };
  await writeFile(file, JSON.stringify(original), 'utf8');
  const previousRoot = process.env.LOCODE_MCP_LOCAL_ARTIFACT_ROOT;
  process.env.LOCODE_MCP_LOCAL_ARTIFACT_ROOT = root;
  t.after(() => {
    if (previousRoot === undefined) delete process.env.LOCODE_MCP_LOCAL_ARTIFACT_ROOT;
    else process.env.LOCODE_MCP_LOCAL_ARTIFACT_ROOT = previousRoot;
  });

  let received: unknown[] = [];
  const service = {
    applicationId: 'app-local-server',
    recordMcpHeartbeat: async () => undefined,
    diffArtifacts: async ({ artifacts }: { artifacts: unknown[] }) => {
      received = artifacts;
      return { ok: true, artifacts: [] };
    },
  };
  const server = createLocodeMcpServer(service as never);
  const client = new Client({ name: 'test-client', version: '1.0.0' }, { capabilities: {} });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    const result = await client.callTool({
      name: LOCODE_ARTIFACT_DIFF_TOOL_NAME,
      arguments: {
        applicationId: 'app-local-server',
        localFiles: [{ path: '账号管理/账号列表.page.json' }],
      },
    });
    assert.equal(result.isError, undefined, JSON.stringify(result));
    await writeFile(file, JSON.stringify({ ...original, name: '后来修改' }), 'utf8');
    assert.deepEqual(received, [
      {
        fileType: 'page',
        content: original,
        path: '账号管理/账号列表.page.json',
        fileId: 'page-local-server',
        name: '账号列表',
      },
    ]);
  } finally {
    await client.close();
    await server.close();
  }
});

test('stdio MCP rejects artifacts and localFiles in the same request', async () => {
  let serviceCalls = 0;
  const service = {
    applicationId: 'app-mutually-exclusive',
    recordMcpHeartbeat: async () => undefined,
    diffArtifacts: async () => {
      serviceCalls += 1;
      return [];
    },
  };
  const server = createLocodeMcpServer(service as never);
  const client = new Client({ name: 'test-client', version: '1.0.0' }, { capabilities: {} });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    const result = await client.callTool({
      name: LOCODE_ARTIFACT_DIFF_TOOL_NAME,
      arguments: {
        applicationId: 'app-mutually-exclusive',
        artifacts: [
          {
            fileType: 'page',
            content: {
              id: 'page-1',
              name: '页面',
              body: { id: 'root', component: 'Container', children: [] },
            },
          },
        ],
        localFiles: [{ path: '页面.page.json' }],
      },
    });
    assert.equal(result.isError, true);
    assert.equal(serviceCalls, 0);
  } finally {
    await client.close();
    await server.close();
  }
});
