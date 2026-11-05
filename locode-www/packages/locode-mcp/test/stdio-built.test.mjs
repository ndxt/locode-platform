import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

const packageRoot = resolve(process.cwd());
const cliPath = process.env.LOCODE_MCP_TEST_CLI
  ? resolve(process.env.LOCODE_MCP_TEST_CLI)
  : join(packageRoot, 'dist/cli.cjs');
const toolNames = {
  skillRead: 'mcp__locode_skill__read',
  dictionaryCreate: 'mcp__locode_dictionary__create',
  dictionaryUpdate: 'mcp__locode_dictionary__update',
  validate: 'mcp__locode_artifact__validate',
  diff: 'mcp__locode_artifact__diff',
  stage: 'mcp__locode_artifact__stage',
  approvalFragment: 'mcp__locode_flow__build_approval_fragment',
};

test('built CLI preserves a 64KB artifact through real stdio Validate, Diff, and Stage', async (t) => {
  const stateDir = await mkdtemp(join(tmpdir(), 'locode-mcp-built-stdio-'));
  t.after(() => rm(stateDir, { recursive: true, force: true }));
  const requests = [];
  const projectId = 'app-built-stdio';
  const gitStatus = { applicationId: projectId, generation: '7', branch: 'development' };
  const releasePlan = {
    applicationId: projectId,
    planId: 'p'.repeat(22),
    fingerprint: 'f'.repeat(64),
    expectedRevision: '9007199254740993',
    expectedGeneration: '7',
    expectedHead: null,
    configRevision: '1',
    versionLabel: '2.4.0',
    note: 'Reviewed release description',
  };
  const receipt = {
    operationId: 'o'.repeat(22),
    operationType: 'SNAPSHOT',
    state: 'SUCCEEDED',
    phase: 'COMPLETED',
    syncStatus: 'LOCAL_ONLY',
    commitId: 'c'.repeat(40),
  };
  const backend = createServer(async (request, response) => {
    response.setHeader('Content-Type', 'application/json');
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    const recorded = { method: request.method, path: url.pathname, query: url.search };
    requests.push(recorded);
    let data = {};
    if (url.pathname.endsWith('/sys/auth/userTenants')) {
      data = [{ topUnit: 'tenant-built', tenantName: 'Built test tenant' }];
    } else if (url.pathname.endsWith('/app/info')) {
      data = {
        list: [
          {
            applicationId: 'app-built-stdio',
            appName: 'Built stdio test',
            topUnit: 'tenant-built',
            generation: '7',
          },
        ],
        pageDesc: { totalRows: 1 },
      };
    } else if (url.pathname.endsWith('/app/info/app-built-stdio')) {
      data = {
        applicationId: 'app-built-stdio',
        appName: 'Built stdio test',
        topUnit: 'tenant-built',
        generation: '7',
        appSetUp: { workspace: { mode: 'tabs' }, privateConfig: 'not-for-context' },
      };
    } else if (url.pathname.endsWith('/app/module/list/app-built-stdio')) {
      data = [];
    } else if (url.pathname === `/api/app/git/${projectId}/status`) {
      data = gitStatus;
    } else if (url.pathname === `/api/app/version/${projectId}/release-plans`) {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      recorded.body = Buffer.concat(chunks).toString('utf8');
      data = releasePlan;
    } else if (url.pathname === `/api/app/version/${projectId}/operations`) {
      data = url.searchParams.get('idempotencyKey') === 'original+stdio-key' ? receipt : null;
    } else if (url.pathname.endsWith('/app/workspace/app-built-stdio/snapshot')) {
      data = {
        mode: 'v2',
        generation: '7',
        revision: '1',
        fileTree: {
          version: 1,
          applicationId: 'app-built-stdio',
          updatedAt: '2026-09-15T00:00:00.000Z',
          nodes: [],
          tombstones: [],
        },
      };
    } else if (url.pathname.endsWith('/draft/query')) {
      data = [];
    } else if (url.pathname.includes('/draft/')) {
      response.statusCode = 404;
      response.end(JSON.stringify({ code: 404, message: 'No saved fixture draft' }));
      return;
    }
    response.end(JSON.stringify({ code: 0, data }));
  });
  await new Promise((resolveListen) => backend.listen(0, '127.0.0.1', resolveListen));
  t.after(() => backend.close());
  const address = backend.address();
  assert.ok(address && typeof address === 'object');

  const child = spawn(process.execPath, [cliPath], {
    cwd: packageRoot,
    env: {
      ...process.env,
      LOCODE_BASE_URL: `http://127.0.0.1:${address.port}`,
      LOCODE_API_PREFIX: '/api',
      LOCODE_AUTH_MODE: 'bearer',
      LOCODE_AUTH_TOKEN: 'loc_pat_test.stdio',
      LOCODE_APPLICATION_ID: 'app-built-stdio',
      LOCODE_MCP_STATE_DIR: stateDir,
      LOCODE_MCP_STATUS_URL: '',
      LOCODE_MCP_STATUS_SCOPE: '',
      LOCODE_MCP_SERVER_VERSION: '',
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  t.after(() => {
    if (!child.killed) child.kill();
  });
  const rpc = createLineRpcClient(child);
  const initialized = await rpc.request('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'built-stdio-test', version: '1.0.0' },
  });
  assert.equal(initialized.serverInfo?.name, 'locode');
  assert.equal(initialized.serverInfo?.version, '5.0.0');
  rpc.notify('notifications/initialized', {});

  const listedTools = await rpc.request('tools/list', {});
  assert.equal(
    listedTools.tools.some((tool) =>
      /^(?:mcp__locode_)?(?:progress|plan)__|^plan_(?:read|stage)$/.test(tool.name),
    ),
    false,
    'Retired plan/progress tools must not be bundled or aliased.',
  );
  for (const tool of listedTools.tools)
    assert.equal('acceptancePlan' in (tool.inputSchema.properties ?? {}), false);
  const listedToolNames = listedTools.tools?.map((tool) => tool.name) ?? [];
  assert.equal(
    listedToolNames.some((name) => /^(?:mcp__locode_)?test(?:__|_)/.test(name)),
    false,
    'Retired Test Center tools must not be bundled or aliased',
  );
  assert.equal(listedToolNames.includes(toolNames.dictionaryCreate), true);
  assert.equal(listedToolNames.includes(toolNames.dictionaryUpdate), true);
  assert.equal(listedToolNames.includes('flow_layout'), true);
  const approvalTool = listedTools.tools.find((tool) => tool.name === toolNames.approvalFragment);
  assert.ok(approvalTool);
  assert.equal('applicationId' in approvalTool.inputSchema.properties, false);
  assert.equal(approvalTool._meta['locode/capability'].scope, 'application-independent');
  const beforeApproval = requests.length;
  const approval = await callTool(rpc, toolNames.approvalFragment, {
    mode: 'S',
    nodeCode: 'REVIEW',
    reject: 'route',
  });
  assert.equal(approval.isError, undefined, JSON.stringify(approval));
  assert.equal(
    requests.length,
    beforeApproval,
    'Pure approval construction must not call the backend',
  );
  const fragment = approval.structuredContent.result;
  assert.deepEqual(
    fragment.nodes.map((node) => node.type),
    ['instance', 'commonly', 'branch'],
  );
  assert.equal(fragment.entryNodeId, fragment.nodes[0].id);
  assert.equal(fragment.approveNodeId, fragment.nodes[1].id);
  assert.equal(fragment.resultNodeId, fragment.nodes[2].id);
  assert.equal(fragment.resultVariable, '_approveResult_REVIEW');
  assert.equal(fragment.passCondition, "_approveResult_REVIEW == 'agree'");
  assert.equal(fragment.rejectCondition, 'else');
  assert.deepEqual(JSON.parse(fragment.nodes[1].properties.optParam).approve, {
    mode: 'S',
    reject: 'route',
  });
  assert.deepEqual(
    fragment.edges.map((edge) => [edge.startNodeId, edge.endNodeId]),
    [
      [fragment.entryNodeId, fragment.approveNodeId],
      [fragment.approveNodeId, fragment.resultNodeId],
    ],
  );
  assert.equal(listedToolNames.includes('artifact_publish'), true);
  assert.equal(listedToolNames.includes('artifact_resolve_uncertain'), true);
  assert.equal(
    listedToolNames.some((name) => name.startsWith('business_')),
    false,
  );
  assert.equal(
    listedTools.tools.some((tool) => tool._meta?.['locode/businessCapability'] !== undefined),
    false,
  );
  const treeSchema = listedTools.tools.find((tool) => tool.name === 'file_tree_list').inputSchema;
  assert.ok(treeSchema.properties.expectedRevision);
  const diffSchema = listedTools.tools.find((tool) => tool.name === 'artifact_diff').inputSchema;
  assert.ok(diffSchema.properties.expectedSnapshots);
  const columnsTool = listedTools.tools.find((tool) =>
    tool.name.endsWith('save_draft_table_columns'),
  );
  assert.ok(columnsTool.inputSchema.required.includes('expectedFingerprint'));
  for (const skill of ['locode', 'locode-api', 'locode-flow', 'locode-page', 'locode-page-theme']) {
    const result = await callTool(rpc, toolNames.skillRead, { name: skill });
    assert.equal(result.isError, undefined, JSON.stringify(result));
  }
  const context = await callTool(rpc, 'context_get', { applicationId: 'app-built-stdio' });
  assert.equal(context.isError, undefined, JSON.stringify(context));
  assert.equal('artifacts' in context.structuredContent.result, false);
  assert.equal(context.structuredContent.result.application.workspace.mode, 'tabs');
  assert.equal(JSON.stringify(context.structuredContent.result).includes('not-for-context'), false);
  const workspaceGuide = await callTool(rpc, toolNames.skillRead, {
    name: 'locode-page',
    path: 'references/workspace-tabs.md',
  });
  assert.equal(workspaceGuide.isError, undefined, JSON.stringify(workspaceGuide));
  assert.ok(JSON.stringify(workspaceGuide).includes('onRefresh'));
  const workspacePage = await callTool(rpc, toolNames.validate, {
    applicationId: 'app-built-stdio',
    artifacts: [
      {
        docType: 'page',
        fileId: 'workspace-built-page',
        name: 'Workspace page',
        content: {
          id: 'workspace-built-page',
          name: 'Workspace page',
          body: { component: 'Container', children: [] },
          workspace: { title: '{{ params.contractCode }}', dirty: '{{ state.changed }}' },
          lifecycle: { onRefresh: [{ type: 'refreshTabs', target: { key: 'contracts' } }] },
        },
      },
    ],
  });
  assert.equal(workspacePage.isError, undefined, JSON.stringify(workspacePage));
  assert.equal(workspacePage.structuredContent.result.ok, true, JSON.stringify(workspacePage));

  const tree = await callTool(rpc, 'file_tree_list', { applicationId: 'app-built-stdio' });
  const treeResult = tree.structuredContent.result;
  assert.equal(treeResult.nodePage.total, 0);
  assert.equal(treeResult.nodePage.nextOffset, null);
  assert.equal(treeResult.workspaceSync.revision, '1');
  assert.equal('flatNodes' in treeResult, false);
  const beforeInvalidSave = requests.length;
  const missingFingerprint = await callTool(rpc, columnsTool.name, {
    applicationId: 'app-built-stdio',
    columns: [{ columnName: 'ID', fieldType: 'string' }],
  });
  assert.equal(missingFingerprint.isError, true);
  assert.equal(requests.length, beforeInvalidSave, 'Missing fingerprint must fail before IO');

  const sourceFlow = {
    id: 'layout-built',
    name: '布局回归',
    type: 'workflow-flow',
    attrs: { moduleId: 'business' },
    nodes: [
      { id: 'start', type: 'start', x: 0, y: 0, properties: { nodeName: '开始' } },
      { id: 'end', type: 'end', x: 0, y: 0, properties: { nodeName: '结束' } },
    ],
    edges: [
      { id: 'finish', startNodeId: 'start', endNodeId: 'end', properties: { transName: '完成' } },
    ],
    variables: [{ name: 'business', token: 'caller-owned-data' }],
  };
  const laidOut = await callTool(rpc, 'flow_layout', {
    document: sourceFlow,
    direction: 'vertical',
    operation: 'rearrange',
    scope: { type: 'all' },
    manualRoutes: 'preserve',
  });
  assert.equal(laidOut.isError, undefined, JSON.stringify(laidOut));
  const layoutResult = laidOut.structuredContent.result;
  assert.equal(layoutResult.status, 'candidate');
  assert.ok(layoutResult.changes.nodeIds.length > 0);
  assert.ok(Array.isArray(layoutResult.protection));
  assert.ok(Number.isFinite(layoutResult.metrics.after.area));
  assert.equal(layoutResult.quality.nodeOverlaps, 0);
  assert.equal(layoutResult.quality.edgeNodeHits, 0);
  assert.deepEqual(
    layoutResult.quality.issues.filter((issue) => issue.severity === 'error'),
    [],
  );
  assert.equal(layoutResult.document.variables[0].token, 'caller-owned-data');
  assert.deepEqual(layoutResult.document.attrs, {
    ...sourceFlow.attrs,
    layoutDirection: 'vertical',
  });
  const legacyFlow = structuredClone(layoutResult.document);
  for (const node of legacyFlow.nodes) delete node.layout;
  const protectedPreview = await callTool(rpc, 'flow_layout', { document: legacyFlow });
  assert.equal(protectedPreview.isError, undefined, JSON.stringify(protectedPreview));
  const protectedResult = protectedPreview.structuredContent.result;
  assert.equal(protectedResult.status, 'unchanged');
  assert.deepEqual(protectedResult.document, legacyFlow);
  assert.deepEqual(protectedResult.changes.nodeIds, []);
  assert.ok(protectedResult.protection.some((element) => element.kind === 'node'));
  const blockedPreview = await callTool(rpc, 'flow_layout', {
    document: legacyFlow,
    operation: 'rearrange',
    scope: { type: 'selection', nodeIds: ['missing'] },
  });
  assert.equal(blockedPreview.structuredContent.result.status, 'blocked');
  assert.deepEqual(blockedPreview.structuredContent.result.document, legacyFlow);
  const geometryCheck = await callTool(rpc, toolNames.validate, {
    applicationId: 'app-built-stdio',
    artifacts: [{ docType: 'flow', content: sourceFlow }],
  });
  assert.equal(geometryCheck.structuredContent.result.ok, true);
  const geometryPreview = await callTool(rpc, 'flow_layout', { document: sourceFlow });
  assert.equal(geometryPreview.isError, undefined, JSON.stringify(geometryPreview));
  assert.ok(
    geometryPreview.structuredContent.result.quality.issues.some(
      (issue) => issue.code === 'FLOW_LAYOUT_NODE_OVERLAP',
    ),
  );

  const largeText = '构建产物大接口字段'.repeat(12_000);
  const input = {
    applicationId: 'app-built-stdio',
    artifacts: [
      {
        docType: 'api',
        fileId: 'built-large-api',
        name: '构建产物大接口',
        content: {
          id: 'built-large-api',
          name: '构建产物大接口',
          type: 'api-gateway',
          meta: {
            taskType: 'P',
            routeUrl: '/built-large-api',
            requestBodyType: 'obj',
          },
          nodes: [
            {
              id: 'node_start',
              kind: 'start',
              label: '开始',
              position: { x: 0, y: 0 },
              config: { httpMethod: 'POST', path: '/built-large-api' },
            },
            {
              id: 'node_script',
              kind: 'script',
              label: '生成结果',
              position: { x: 240, y: 0 },
              config: {
                scriptType: 'js',
                scriptText: 'function runOpt(bizModel) { return bizModel; }',
              },
            },
            {
              id: 'node_end',
              kind: 'end',
              label: '结束',
              position: { x: 480, y: 0 },
              config: {
                resultType: 'data',
                returnData: { __type__: 'variable', value: 'node_script' },
              },
            },
          ],
          edges: [
            {
              id: 'edge_start_script',
              source: 'node_start',
              sourceHandle: 'request',
              target: 'node_script',
              targetHandle: 'input',
            },
            {
              id: 'edge_script_end',
              source: 'node_script',
              sourceHandle: 'output',
              target: 'node_end',
              targetHandle: 'result',
            },
          ],
          metadata: { largeText },
        },
      },
    ],
  };
  assert.ok(Buffer.byteLength(JSON.stringify(input), 'utf8') > 64 * 1024);

  for (const name of [toolNames.validate, toolNames.diff, toolNames.stage]) {
    const result = await callTool(rpc, name, input);
    assert.equal(result.isError, undefined, `${name}: ${JSON.stringify(result)}`);
    assert.notEqual(result.structuredContent?.result?.ok, false, JSON.stringify(result));
    if (name === toolNames.stage) {
      assert.equal(
        typeof result.structuredContent?.result?.stageId,
        'string',
        JSON.stringify(result),
      );
    }
    if (name === toolNames.diff) {
      assert.equal(result.structuredContent.result.applicationId, 'app-built-stdio');
      const comparison = result.structuredContent.result.result[0];
      assert.equal(comparison.changed, null);
      assert.equal(comparison.baseReadback, 'unavailable');
      assert.equal(comparison.operation, 'unknown');
      assert.equal(comparison.snapshot.baseDigest, null);
      assert.match(comparison.snapshot.proposedDigest, /^[a-f0-9]{64}$/);
    }
  }
  const brokenFlow = {
    applicationId: 'app-built-stdio',
    artifacts: [
      {
        docType: 'flow',
        fileId: 'bad-flow',
        moduleId: 'business',
        content: {
          id: 'bad-flow',
          name: 'Invalid flow',
          type: 'workflow-flow',
          attrs: { moduleId: 'business' },
          nodes: [
            { id: 'ordinary', type: 'auto', x: 0, y: 0, properties: { optType: 'N' } },
            { id: 'a', type: 'end', x: 0, y: 160, properties: {} },
            { id: 'b', type: 'end', x: 200, y: 160, properties: {} },
          ],
          edges: [
            { id: 'ea', startNodeId: 'ordinary', endNodeId: 'a', properties: {} },
            { id: 'eb', startNodeId: 'ordinary', endNodeId: 'b', properties: {} },
          ],
        },
      },
    ],
  };
  for (const name of [toolNames.validate, toolNames.stage]) {
    const result = await callTool(rpc, name, brokenFlow);
    const validation = result.structuredContent?.result;
    assert.equal(result.isError, undefined, JSON.stringify(result));
    assert.equal(validation?.ok, true, JSON.stringify(result));
    assert.ok(
      validation.diagnostics[0].issues.some((issue) => issue.code === 'FLOW_OUTGOING_LIMIT'),
    );
    if (name === toolNames.stage) assert.equal(typeof validation.stageId, 'string');
  }
  assert.equal(
    requests.some((request) => request.method !== 'GET'),
    false,
  );

  await t.test('built CLI discovers and calls application version tools over stdio', async () => {
    for (const [name, external, observationMode] of [
      ['project_version_read', 'read', 'always'],
      ['project_version_save', 'write', 'input-dependent'],
      ['project_version_publish', 'write', 'input-dependent'],
      ['file_version_read', 'read', 'always'],
      ['file_version_create', 'write', 'input-dependent'],
      ['file_version_restore', 'write', 'never'],
    ]) {
      const tool = listedTools.tools.find((entry) => entry.name === name);
      assert.ok(tool, `Missing public tool: ${name}`);
      assert.ok(tool.inputSchema.properties.applicationId);
      const capability = tool._meta['locode/capability'];
      assert.equal(capability.scope, 'application', name);
      assert.deepEqual(capability.effects, { workspace: 'none', external, observationMode }, name);
    }

    const before = requests.length;
    const status = await callTool(rpc, 'project_version_read', {
      applicationId: projectId,
      view: 'status',
    });
    assert.equal(status.isError, undefined, JSON.stringify(status));
    assert.deepEqual(status.structuredContent.result, gitStatus);

    const preview = await callTool(rpc, 'project_version_publish', {
      applicationId: projectId,
      versionLabel: releasePlan.versionLabel,
      note: releasePlan.note,
    });
    assert.equal(preview.isError, undefined, JSON.stringify(preview));
    assert.equal(preview.structuredContent.result.preview, true);
    assert.deepEqual(preview.structuredContent.result.plan, releasePlan);

    const original = await callTool(rpc, 'project_version_read', {
      applicationId: projectId,
      view: 'operation',
      idempotencyKey: 'original+stdio-key',
    });
    assert.equal(original.isError, undefined, JSON.stringify(original));
    assert.deepEqual(original.structuredContent.result, { ...receipt, applicationId: projectId });

    const versionRequests = requests
      .slice(before)
      .filter((request) => /\/app\/(git|version)\//.test(request.path));
    assert.deepEqual(
      versionRequests.map(({ method, path, query }) => [method, path, query]),
      [
        ['GET', `/api/app/git/${projectId}/status`, ''],
        ['POST', `/api/app/version/${projectId}/release-plans`, ''],
        ['GET', `/api/app/version/${projectId}/operations`, '?idempotencyKey=original%2Bstdio-key'],
      ],
    );
    assert.deepEqual(JSON.parse(versionRequests[1].body), {
      versionLabel: releasePlan.versionLabel,
      note: releasePlan.note,
    });

    const beforeInvalid = requests.length;
    const invalid = await callTool(rpc, 'project_version_save', {
      applicationId: projectId,
      confirmWrite: true,
    });
    assert.equal(invalid.isError, true, JSON.stringify(invalid));
    assert.equal(invalid.structuredContent.error.code, 'LOCODE_TOOL_INPUT_INVALID');
    assert.ok(invalid.structuredContent.error.issues.some((issue) => issue.includes('command')));
    assert.equal(requests.length, beforeInvalid, 'A missing reviewed command must fail before IO');
  });
});

async function callTool(rpc, name, args) {
  return await rpc.request('tools/call', { name, arguments: args });
}

test('built CLI does not expose Agent Bubble as an external MCP persona', () => {
  const result = spawnSync(process.execPath, [cliPath, 'business'], {
    cwd: packageRoot,
    encoding: 'utf8',
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr ?? '', /Unknown command: business/);
  assert.doesNotMatch(result.stdout ?? '', /business_(?:session|tool|form|knowledge)/);
});
function createLineRpcClient(child) {
  let nextId = 1;
  let stdout = '';
  let stderr = '';
  const pending = new Map();
  child.stderr.on('data', (chunk) => {
    stderr += String(chunk);
  });
  child.stdout.on('data', (chunk) => {
    stdout += String(chunk);
    for (;;) {
      const newline = stdout.indexOf('\n');
      if (newline < 0) break;
      const line = stdout.slice(0, newline).replace(/\r$/u, '');
      stdout = stdout.slice(newline + 1);
      if (!line) continue;
      const message = JSON.parse(line);
      if (message.id === undefined) continue;
      const waiter = pending.get(message.id);
      if (!waiter) continue;
      pending.delete(message.id);
      clearTimeout(waiter.timer);
      if (message.error) waiter.reject(new Error(JSON.stringify(message.error)));
      else waiter.resolve(message.result);
    }
  });
  child.once('exit', (code, signal) => {
    const error = new Error(
      `built MCP exited before replying (code=${code}, signal=${signal}): ${stderr}`,
    );
    for (const waiter of pending.values()) {
      clearTimeout(waiter.timer);
      waiter.reject(error);
    }
    pending.clear();
  });
  return {
    request(method, params) {
      const id = nextId++;
      return new Promise((resolveRequest, rejectRequest) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          rejectRequest(new Error(`Timed out waiting for ${method}: ${stderr}`));
        }, 20_000);
        pending.set(id, { resolve: resolveRequest, reject: rejectRequest, timer });
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
      });
    },
    notify(method, params) {
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
    },
  };
}
