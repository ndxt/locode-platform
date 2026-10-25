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
  LOCODE_ARTIFACT_PUBLISH_TOOL_NAME,
  LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME,
  LOCODE_SKILL_READ_TOOL_NAME,
} from '../src/toolDefinitions.js';
import { sha256Hex } from '../src/sha256.js';
import { LocodeBackendError } from '../src/client.js';
import { workspaceCommitFailure } from '../src/workspaceCommitFailure.js';

test('external publication reports failures and respects preview/confirmation activity boundary', async () => {
  const events: Array<{ phase: string }> = [];
  let writes = 0;
  const service = {
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
    applicationId: 'app-publication',
    recordMcpHeartbeat: async () => undefined,
    recordMcpActivity: async (event: never) => {
      events.push(event);
      return event;
    },
    publishArtifact: async (input: { confirmPublish?: boolean }) => {
      if (input.confirmPublish) writes++;
      return {
        ok: !input.confirmPublish,
        writeAttempted: !!input.confirmPublish,
        readback: 'unknown',
        error: 'publication not observed',
      };
    },
  };
  const server = createLocodeMcpServer(service as never);
  const client = new Client({ name: 'publication-test', version: '1.0.0' }, { capabilities: {} });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(st), client.connect(ct)]);
  try {
    const input = { fileId: 'native-one', fileType: 'api' };
    assert.equal(
      (await client.callTool({ name: LOCODE_ARTIFACT_PUBLISH_TOOL_NAME, arguments: input }))
        .isError,
      undefined,
    );
    assert.equal(events.length, 0);
    const malformed = await client.callTool({
      name: LOCODE_ARTIFACT_PUBLISH_TOOL_NAME,
      arguments: { ...input, confirmPublish: true },
    });
    assert.equal(malformed.isError, true);
    assert.equal(events.length, 0);
    assert.equal(writes, 0);
    for (const name of ['locode', 'locode-api'])
      await client.callTool({ name: LOCODE_SKILL_READ_TOOL_NAME, arguments: { name } });
    const failed = await client.callTool({
      name: LOCODE_ARTIFACT_PUBLISH_TOOL_NAME,
      arguments: { ...input, confirmPublish: true, expectedDraftDigest: 'digest' },
    });
    assert.equal(failed.isError, true);
    assert.equal(writes, 1);
    assert.deepEqual(
      events.map((e) => e.phase),
      ['started', 'failed'],
    );
  } finally {
    await client.close();
    await server.close();
  }
});

test('artifact commit exposes structured recovery without leaking backend draft payloads', async () => {
  const failure = workspaceCommitFailure(
    new LocodeBackendError(
      'module invalid',
      200,
      {
        code: 611,
        data: {
          object: {
            status: 'rejected',
            code: 'WORKSPACE_ARTIFACT_VALIDATION_FAILED',
            nodeId: 'n1',
            remoteId: 'api1',
            fileType: 'api',
            currentRevision: '8',
            cause: {
              code: 'ARTIFACT_MODULE_INVALID',
              moduleId: 'foreign',
              draft: 'private-content',
            },
          },
        },
      },
      611,
      'business',
    ),
    'stage1',
    'app1',
    { operationId: 'stage1', baseRevision: '7' },
  );
  const service = {
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
    applicationId: 'app1',
    recordMcpHeartbeat: async () => undefined,
    recordMcpActivity: async () => undefined,
    commitStage: async () => {
      throw failure;
    },
  };
  const server = createLocodeMcpServer(service as never);
  const client = new Client({ name: 'test-client', version: '1.0.0' }, { capabilities: {} });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    const result = await client.callTool({
      name: LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
      arguments: { stageId: 'stage1' },
    });
    assert.equal(result.isError, true);
    assert.deepEqual(
      (result.structuredContent as Record<string, unknown>)?.error,
      failure.diagnostic,
    );
    assert.equal(JSON.stringify(result).includes('private-content'), false);
  } finally {
    await client.close();
    await server.close();
  }
});

test('recordMcpToolListActivity records tool-list activity heartbeat', async () => {
  const calls: Array<{ source?: string; lastToolName?: string }> = [];
  const service = {
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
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
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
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
        columns: [{ columnName: 'ID', fieldType: 'identity' }],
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
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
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
        columns: [{ columnName: 'ID', fieldType: 'identity' }],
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

test('invalid artifact input returns a redacted structured diagnostic before side effects', async (t) => {
  let stageCalls = 0;
  let heartbeatCalls = 0;
  let activityCalls = 0;
  const previousServerVersion = process.env.LOCODE_MCP_SERVER_VERSION;
  process.env.LOCODE_MCP_SERVER_VERSION = '1.4.0';
  t.after(() => {
    if (previousServerVersion === undefined) delete process.env.LOCODE_MCP_SERVER_VERSION;
    else process.env.LOCODE_MCP_SERVER_VERSION = previousServerVersion;
  });
  const service = {
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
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
  const invalidContent = '{"secret":"must-not-appear"}';
  const privatePath = 'C:\\private\\account.api.json';
  const privateToken = 'loc_pat_public.must-not-appear';
  client.setNotificationHandler(ProgressNotificationSchema, (notification) => {
    progress.push(notification.params);
  });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    const result = await client.callTool({
      name: LOCODE_ARTIFACT_STAGE_TOOL_NAME,
      arguments: {
        applicationId: 'app-invalid-artifact',
        artifacts: [
          { fileType: 'api', path: privatePath, content: invalidContent },
          { fileType: 'page', name: '没有 content 的页面' },
        ],
        unsupported: privateToken,
      },
      _meta: { progressToken: 'invalid-artifact-progress' },
    });
    assert.equal(result.isError, true);
    const textResult = result.content.find((item) => item.type === 'text');
    const text = textResult?.type === 'text' ? textResult.text : '';
    assert.match(text, /LOCODE_TOOL_INPUT_INVALID/);
    assert.match(
      text,
      /before Locode validation, progress reporting, activity reporting, or backend access/,
    );
    assert.equal(text.includes(invalidContent), false);
    assert.equal(text.includes(privatePath), false);
    assert.equal(text.includes(privateToken), false);
    const diagnostic = (
      result.structuredContent as {
        error?: {
          code?: string;
          serverVersion?: string;
          toolName?: string;
          topLevelKeys?: string[];
          artifactCount?: number;
          artifacts?: Array<Record<string, unknown>>;
          issues?: string[];
          issueCount?: number;
          issuesTruncated?: boolean;
        };
      }
    ).error;
    assert.equal(diagnostic?.code, 'LOCODE_TOOL_INPUT_INVALID');
    assert.equal(diagnostic?.serverVersion, '1.4.0');
    assert.equal(diagnostic?.toolName, 'artifact_stage');
    assert.equal(diagnostic?.topLevelKeyCount, 3);
    assert.deepEqual(diagnostic?.topLevelKeys, ['applicationId', 'artifacts', 'unsupported']);
    assert.equal(diagnostic?.artifactCount, 2);
    assert.deepEqual(diagnostic?.artifacts?.[0], {
      artifactIndex: 0,
      fileType: 'api',
      contentPresent: true,
      contentType: 'string',
      contentBytes: Buffer.byteLength(JSON.stringify(invalidContent), 'utf8'),
      contentSha256: sha256Hex(JSON.stringify(invalidContent)),
    });
    assert.deepEqual(diagnostic?.artifacts?.[1], {
      artifactIndex: 1,
      fileType: 'page',
      contentPresent: false,
      contentType: 'missing',
      contentBytes: null,
      contentSha256: null,
    });
    assert.ok((diagnostic?.issues?.length ?? 0) > 0);
    assert.ok((diagnostic?.issues?.length ?? 0) <= 4);
    assert.ok((diagnostic?.issueCount ?? 0) >= (diagnostic?.issues?.length ?? 0));
    assert.equal(diagnostic?.issuesTruncated, diagnostic!.issueCount! > diagnostic!.issues!.length);
    assert.equal(stageCalls, 0);
    assert.equal(heartbeatCalls, 0);
    assert.equal(activityCalls, 0);
    assert.deepEqual(progress, []);
  } finally {
    await client.close();
    await server.close();
  }
});

test('invalid localFiles input returns a redacted structured diagnostic before side effects', async (t) => {
  let stageCalls = 0;
  let heartbeatCalls = 0;
  let activityCalls = 0;
  const previousRoot = process.env.LOCODE_MCP_LOCAL_ARTIFACT_ROOT;
  const previousServerVersion = process.env.LOCODE_MCP_SERVER_VERSION;
  delete process.env.LOCODE_MCP_LOCAL_ARTIFACT_ROOT;
  process.env.LOCODE_MCP_SERVER_VERSION = '1.4.0';
  t.after(() => {
    if (previousRoot === undefined) delete process.env.LOCODE_MCP_LOCAL_ARTIFACT_ROOT;
    else process.env.LOCODE_MCP_LOCAL_ARTIFACT_ROOT = previousRoot;
    if (previousServerVersion === undefined) delete process.env.LOCODE_MCP_SERVER_VERSION;
    else process.env.LOCODE_MCP_SERVER_VERSION = previousServerVersion;
  });
  const service = {
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
    applicationId: 'app-invalid-local-file',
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
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    const privatePath = 'C:\\private\\account.api.json';
    const result = await client.callTool({
      name: LOCODE_ARTIFACT_STAGE_TOOL_NAME,
      arguments: {
        applicationId: 'app-invalid-local-file',
        localFiles: [{ path: privatePath }],
      },
    });
    assert.equal(result.isError, true);
    const textResult = result.content.find((item) => item.type === 'text');
    const text = textResult?.type === 'text' ? textResult.text : '';
    assert.equal(text.includes(privatePath), false);
    const diagnostic = (
      result.structuredContent as {
        error?: {
          code?: string;
          serverVersion?: string;
          toolName?: string;
          topLevelKeyCount?: number;
          topLevelKeys?: string[];
          localFileCount?: number;
          localFiles?: Array<Record<string, unknown>>;
          issueCount?: number;
          issuesTruncated?: boolean;
        };
      }
    ).error;
    assert.equal(diagnostic?.code, 'LOCODE_LOCAL_FILES_DISABLED');
    assert.equal(diagnostic?.serverVersion, '1.4.0');
    assert.equal(diagnostic?.toolName, 'artifact_stage');
    assert.equal(diagnostic?.topLevelKeyCount, 2);
    assert.deepEqual(diagnostic?.topLevelKeys, ['applicationId', 'localFiles']);
    assert.equal(diagnostic?.localFileCount, 1);
    assert.equal(diagnostic?.issueCount, 1);
    assert.equal(diagnostic?.issuesTruncated, false);
    assert.deepEqual(diagnostic?.localFiles, [
      {
        localFileIndex: 0,
        pathPresent: true,
        pathType: 'string',
      },
    ]);
    assert.equal(stageCalls, 0);
    assert.equal(heartbeatCalls, 0);
    assert.equal(activityCalls, 0);
  } finally {
    await client.close();
    await server.close();
  }
});

test('invalid artifact diagnostics preserve totals while bounding entries and hashing', async () => {
  let stageCalls = 0;
  const service = {
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
    applicationId: 'app-bounded-diagnostics',
    recordMcpHeartbeat: async () => undefined,
    stageArtifacts: async () => {
      stageCalls += 1;
      return { ok: true, issues: [], stageId: 'must-not-exist', artifacts: [] };
    },
  };
  const server = createLocodeMcpServer(service as never);
  const client = new Client({ name: 'test-client', version: '1.0.0' }, { capabilities: {} });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    const result = await client.callTool({
      name: LOCODE_ARTIFACT_STAGE_TOOL_NAME,
      arguments: {
        applicationId: 'app-bounded-diagnostics',
        artifacts: Array.from({ length: 12 }, (_, index) => ({
          fileType: 'api',
          content: `${index}:${'x'.repeat(48 * 1024)}`,
        })),
      },
    });
    assert.equal(result.isError, true);
    const diagnostic = (
      result.structuredContent as {
        error?: {
          artifactCount?: number;
          artifacts?: Array<{ contentHashBudgetExceeded?: boolean }>;
          artifactsTruncated?: boolean;
          issues?: string[];
          issueCount?: number;
          issuesTruncated?: boolean;
        };
      }
    ).error;
    assert.equal(diagnostic?.artifactCount, 12);
    assert.equal(diagnostic?.artifacts?.length, 8);
    assert.equal(diagnostic?.artifactsTruncated, true);
    assert.equal(
      diagnostic?.artifacts?.some((artifact) => artifact.contentHashBudgetExceeded === true),
      true,
    );
    assert.equal(diagnostic?.issuesTruncated, false);
    assert.equal(diagnostic?.issues?.length, diagnostic?.issueCount);
    for (let index = 0; index < 12; index++)
      assert.ok(diagnostic?.issues?.some((issue) => issue.includes(`/artifacts/${index}/content`)));
    assert.equal(JSON.stringify(diagnostic).includes('x'.repeat(128)), false);
    assert.equal(stageCalls, 0);
  } finally {
    await client.close();
    await server.close();
  }
});

test('stdio MCP preserves the same API payload larger than 64KB for validate, diff, and stage', async () => {
  const largeText = '大接口字段'.repeat(20_000);
  const input = {
    applicationId: 'app-large-artifact',
    artifacts: [
      {
        fileType: 'api',
        fileId: 'large-api',
        name: '大接口',
        content: {
          id: 'large-api',
          name: '大接口',
          type: 'api-gateway',
          nodes: [],
          edges: [],
          metadata: { largeText },
        },
      },
    ],
  };
  assert.ok(Buffer.byteLength(JSON.stringify(input), 'utf8') > 64 * 1024);
  const received: Array<{ tool: string; artifacts: unknown[] }> = [];
  const service = {
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
    applicationId: 'app-large-artifact',
    recordMcpHeartbeat: async () => undefined,
    recordMcpActivity: async () => undefined,
    validateArtifactsWithContext: async (artifacts: unknown[]) => {
      received.push({ tool: 'validate', artifacts });
      return { ok: true, issues: [] };
    },
    diffArtifacts: async ({ artifacts }: { artifacts: unknown[] }) => {
      received.push({ tool: 'diff', artifacts });
      return { ok: true, artifacts: [] };
    },
    stageArtifacts: async (artifacts: unknown[]) => {
      received.push({ tool: 'stage', artifacts });
      return { ok: true, issues: [], stageId: 'large-api-stage', artifacts: [] };
    },
  };
  const server = createLocodeMcpServer(service as never);
  const client = new Client({ name: 'test-client', version: '1.0.0' }, { capabilities: {} });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    await readRequiredArtifactSkills(client, 'locode-api');
    for (const name of [
      LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
      LOCODE_ARTIFACT_DIFF_TOOL_NAME,
      LOCODE_ARTIFACT_STAGE_TOOL_NAME,
    ]) {
      const result = await client.callTool({ name, arguments: input });
      assert.equal(result.isError, undefined, JSON.stringify(result));
    }
    assert.deepEqual(
      received.map((item) => item.tool),
      ['validate', 'diff', 'stage'],
    );
    for (const call of received) {
      assert.deepEqual(call.artifacts, input.artifacts);
      assert.ok(Buffer.byteLength(JSON.stringify(call.artifacts), 'utf8') > 64 * 1024);
    }
  } finally {
    await client.close();
    await server.close();
  }
});

test('stdio MCP commits the immutable localFiles Stage snapshot after the source changes', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'locode-server-local-files-'));
  t.after(async () => {
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(join(root, '账号管理'));
  const file = join(root, '账号管理', '账号查询.api.json');
  const original = {
    id: 'api-local-server',
    name: '账号查询',
    type: 'api-gateway',
    nodes: [],
    edges: [],
    metadata: { marker: 'staged-original' },
  };
  await writeFile(file, JSON.stringify(original), 'utf8');
  const previousRoot = process.env.LOCODE_MCP_LOCAL_ARTIFACT_ROOT;
  process.env.LOCODE_MCP_LOCAL_ARTIFACT_ROOT = root;
  t.after(() => {
    if (previousRoot === undefined) delete process.env.LOCODE_MCP_LOCAL_ARTIFACT_ROOT;
    else process.env.LOCODE_MCP_LOCAL_ARTIFACT_ROOT = previousRoot;
  });

  const received: Array<{ tool: string; artifacts: unknown[] }> = [];
  let stagedSnapshot: unknown[] | undefined;
  let committedSnapshot: unknown[] | undefined;
  const service = {
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
    applicationId: 'app-local-server',
    recordMcpHeartbeat: async () => undefined,
    recordMcpActivity: async () => undefined,
    validateArtifactsWithContext: async (artifacts: unknown[]) => {
      received.push({ tool: 'validate', artifacts });
      return { ok: true, issues: [] };
    },
    diffArtifacts: async ({ artifacts }: { artifacts: unknown[] }) => {
      received.push({ tool: 'diff', artifacts });
      return { ok: true, artifacts: [] };
    },
    stageArtifacts: async (artifacts: unknown[]) => {
      received.push({ tool: 'stage', artifacts });
      stagedSnapshot = structuredClone(artifacts);
      return { ok: true, issues: [], stageId: 'local-file-stage', artifacts: [] };
    },
    commitStage: async (stageId: string) => {
      assert.equal(stageId, 'local-file-stage');
      committedSnapshot = structuredClone(stagedSnapshot ?? []);
      return { stageId, status: 'completed', committed: [], replayed: false };
    },
  };
  const server = createLocodeMcpServer(service as never);
  const client = new Client({ name: 'test-client', version: '1.0.0' }, { capabilities: {} });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    await readRequiredArtifactSkills(client, 'locode-api');
    const localInput = {
      applicationId: 'app-local-server',
      localFiles: [{ path: '账号管理/账号查询.api.json' }],
    };
    let stageId: string | undefined;
    for (const name of [
      LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
      LOCODE_ARTIFACT_DIFF_TOOL_NAME,
      LOCODE_ARTIFACT_STAGE_TOOL_NAME,
    ]) {
      const result = await client.callTool({ name, arguments: localInput });
      assert.equal(result.isError, undefined, JSON.stringify(result));
      if (name === LOCODE_ARTIFACT_STAGE_TOOL_NAME) {
        stageId = (result.structuredContent as { result?: { stageId?: string } }).result?.stageId;
      }
    }
    assert.equal(stageId, 'local-file-stage');
    await writeFile(
      file,
      JSON.stringify({ ...original, metadata: { marker: 'changed-after-stage' } }),
      'utf8',
    );
    const commitResult = await client.callTool({
      name: LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
      arguments: { stageId },
    });
    assert.equal(commitResult.isError, undefined, JSON.stringify(commitResult));
    assert.deepEqual(
      received.map((item) => item.tool),
      ['validate', 'diff', 'stage'],
    );
    for (const call of received) {
      assert.deepEqual(call.artifacts, [
        {
          fileType: 'api',
          content: original,
          path: '账号管理/账号查询.api.json',
          fileId: 'api-local-server',
          name: '账号查询',
        },
      ]);
    }
    assert.deepEqual((committedSnapshot?.[0] as { content?: unknown }).content, original);
  } finally {
    await client.close();
    await server.close();
  }
});

test('stdio MCP rejects artifacts and localFiles in the same request', async () => {
  let serviceCalls = 0;
  const service = {
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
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

async function readRequiredArtifactSkills(client: Client, specializedSkill: string): Promise<void> {
  for (const name of ['locode', specializedSkill]) {
    const result = await client.callTool({
      name: LOCODE_SKILL_READ_TOOL_NAME,
      arguments: { name },
    });
    assert.equal(result.isError, undefined, JSON.stringify(result));
  }
}
