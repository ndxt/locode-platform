import test from 'node:test';
import assert from 'node:assert/strict';
import { recordMcpToolListActivity } from '../src/server.js';
import { createLocodeMcpServer } from '../src/server.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ProgressNotificationSchema } from '@modelcontextprotocol/sdk/types.js';
import { LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME } from '../src/toolDefinitions.js';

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
        columns: [],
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
        columns: [],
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
