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
    counts: { objects: 7, files: 3 },
  };
  const receipt = {
    operationId: 'o'.repeat(22),
    operationType: 'SNAPSHOT',
    state: 'SUCCEEDED',
    phase: 'COMPLETED',
    syncStatus: 'LOCAL_ONLY',
    commitId: 'c'.repeat(40),
  };
  const releaseReceipt = { ...receipt, operationId: 'r'.repeat(22), operationType: 'RELEASE' };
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
    } else if (url.pathname === `/api/app/version/${projectId}/releases`) {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      recorded.body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      data = releaseReceipt;
    } else if (
      url.pathname === `/api/app/version/${projectId}/operations/${releaseReceipt.operationId}`
    ) {
      data = releaseReceipt;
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
  assert.equal(initialized.serverInfo?.version, '6.0.0');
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
    assert.equal(versionRequests[1].body, '');

    const plan = preview.structuredContent.result.plan;
    const command = {
      planId: plan.planId,
      fingerprint: plan.fingerprint,
      expectedGeneration: plan.expectedGeneration,
      expectedRevision: plan.expectedRevision,
      configRevision: plan.configRevision,
      expectedHead: plan.expectedHead,
      idempotencyKey: 'confirmed-release',
    };
    const missingLabel = await callTool(rpc, 'project_version_publish', {
      applicationId: projectId,
      confirmWrite: true,
      command,
    });
    assert.equal(missingLabel.structuredContent.error.code, 'LOCODE_TOOL_INPUT_INVALID');
    assert.ok(
      missingLabel.structuredContent.error.issues.some((issue) => issue.includes('versionLabel')),
    );
    const invalidPreview = await callTool(rpc, 'project_version_publish', {
      applicationId: projectId,
      versionLabel: '2.4.0',
    });
    assert.equal(invalidPreview.structuredContent.error.code, 'LOCODE_TOOL_INPUT_INVALID');
    const confirmedCommand = { ...command, versionLabel: '2.4.0', note: 'Reviewed release' };
    const confirmed = await callTool(rpc, 'project_version_publish', {
      applicationId: projectId,
      confirmWrite: true,
      command: confirmedCommand,
    });
    assert.equal(confirmed.isError, undefined, JSON.stringify(confirmed));
    assert.equal(
      confirmed.structuredContent.result.operation.operationId,
      releaseReceipt.operationId,
    );
    assert.deepEqual(
      requests
        .filter((request) => request.path === `/api/app/version/${projectId}/releases`)
        .map((request) => request.body),
      [confirmedCommand],
    );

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

test('built CLI reads native docType documents and mixed catalog pages over stdio', async (t) => {
  const applicationId = 'app-document-protocol';
  const revision = '12';
  const documents = ['plan', 'requirement', 'tableDesign'].map((docType) => ({
    docId: `${docType}-document`,
    applicationId,
    docType,
    docName: `${docType} source`,
    docContent:
      docType === 'tableDesign'
        ? JSON.stringify({ version: 2, tables: [] })
        : `# ${docType}\nOriginal source, including its trailing newline.\n`,
  }));
  const files = [
    ...documents.map((document) => ({
      id: `node-${document.docId}`,
      type: 'file',
      docType: document.docType,
      remoteId: document.docId,
      name: document.docName,
      parentId: null,
      createdAt: 1,
      updatedAt: 1,
    })),
    ...['page', 'api'].map((docType) => ({
      id: `node-${docType}`,
      type: 'file',
      docType,
      remoteId: `${docType}-document`,
      name: `${docType} source`,
      parentId: null,
      createdAt: 1,
      updatedAt: 1,
    })),
  ];
  const requests = [];
  let readbackPatch = {};
  const backend = createServer(async (request, response) => {
    response.setHeader('Content-Type', 'application/json');
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined;
    requests.push({ method: request.method, path: url.pathname, body });
    const application = { applicationId, appName: 'Document protocol test', generation: '7' };
    let data;
    if (url.pathname.endsWith('/app/info')) {
      data = { list: [application], pageDesc: { totalRows: 1 } };
    } else if (url.pathname.endsWith(`/app/info/${applicationId}`)) {
      data = application;
    } else if (url.pathname.endsWith('/sys/auth/userTenants')) {
      data = [{ topUnit: 'tenant-document-protocol', tenantName: 'Document protocol tenant' }];
    } else if (url.pathname.endsWith(`/app/module/list/${applicationId}`)) {
      data = [];
    } else if (url.pathname.endsWith(`/app/workspace/${applicationId}/snapshot`)) {
      data = {
        mode: 'v2',
        generation: '7',
        revision,
        fileTree: { version: 1, applicationId, updatedAt: '', nodes: files, tombstones: [] },
      };
    } else if (url.pathname.endsWith(`/app/document/list/${applicationId}`)) {
      data = documents.map(({ docContent, ...document }) => document);
    } else if (url.pathname.endsWith('/page/info/draft/query')) {
      data = [{ pageId: 'page-document', applicationId, pageName: 'page source' }];
    } else if (url.pathname.endsWith('/dde/info/draft/query')) {
      data = [{ optApiId: 'api-document', applicationId, optName: 'api source' }];
    } else if (url.pathname.endsWith('/flow/define/draft/query')) {
      data = [];
    } else if (url.pathname.endsWith(`/app/workspace/${applicationId}/contents:batch`)) {
      if (
        !Array.isArray(body) ||
        body.some(
          (item) =>
            !item ||
            typeof item.remoteId !== 'string' ||
            typeof item.docType !== 'string' ||
            Object.keys(item).sort().join(',') !== 'docType,remoteId',
        )
      ) {
        response.statusCode = 400;
        response.end(JSON.stringify({ code: 400, message: 'Expected remoteId and docType only.' }));
        return;
      }
      data = {
        items: body.map((item) => {
          const document = documents.find(
            (candidate) => candidate.docId === item.remoteId && candidate.docType === item.docType,
          );
          return document
            ? { status: 'ok', draft: { ...document, ...readbackPatch } }
            : { status: 'not_found' };
        }),
      };
    } else {
      response.statusCode = 403;
      response.end(JSON.stringify({ code: 403, message: 'Outside the protocol fixture scope.' }));
      return;
    }
    response.end(JSON.stringify({ code: 0, data }));
  });
  await new Promise((resolveListen) => backend.listen(0, '127.0.0.1', resolveListen));
  t.after(() => backend.close());
  const address = backend.address();
  assert.ok(address && typeof address === 'object');
  const stateDir = await mkdtemp(join(tmpdir(), 'locode-mcp-document-protocol-'));
  t.after(() => rm(stateDir, { recursive: true, force: true }));
  const child = spawn(process.execPath, [cliPath], {
    cwd: packageRoot,
    env: {
      ...process.env,
      LOCODE_BASE_URL: `http://127.0.0.1:${address.port}`,
      LOCODE_API_PREFIX: '/api',
      LOCODE_AUTH_MODE: 'bearer',
      LOCODE_AUTH_TOKEN: 'loc_pat_test.document-protocol',
      LOCODE_APPLICATION_ID: applicationId,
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
    clientInfo: { name: 'document-protocol-test', version: '1.0.0' },
  });
  assert.equal(initialized.serverInfo?.name, 'locode');
  rpc.notify('notifications/initialized', {});
  const tools = (await rpc.request('tools/list', {})).tools;
  for (const name of ['file_read', 'file_search']) {
    const schema = tools.find((tool) => tool.name === name).inputSchema;
    assert.equal('fileType' in schema.properties, false);
    assert.equal(schema.additionalProperties, false);
    for (const docType of ['plan', 'requirement', 'tableDesign'])
      assert.ok(schema.properties.docType.enum.includes(docType));
  }
  const expectedIds = files.map((file) => file.remoteId).sort();
  const treeIds = [];
  let offset = 0;
  do {
    const read = await callTool(rpc, 'file_tree_list', {
      applicationId,
      offset,
      limit: 2,
      expectedRevision: revision,
    });
    assert.equal(read.isError, undefined, JSON.stringify(read));
    const page = read.structuredContent.result;
    assert.equal(page.nodePage.total, expectedIds.length);
    assert.equal(page.workspaceSync.revision, revision);
    treeIds.push(...page.nodes.map((file) => file.remoteId));
    offset = page.nodePage.nextOffset;
    assert.ok(treeIds.length <= expectedIds.length);
  } while (offset !== null);
  assert.deepEqual(treeIds.sort(), expectedIds);
  const found = [];
  offset = 0;
  do {
    const read = await callTool(rpc, 'file_search', { applicationId, offset, limit: 2 });
    assert.equal(read.isError, undefined, JSON.stringify(read));
    const page = read.structuredContent.result;
    assert.equal(page.total, expectedIds.length);
    found.push(...page.results);
    offset = page.nextOffset;
    assert.ok(found.length <= expectedIds.length);
  } while (offset !== null);
  assert.deepEqual(found.map((file) => file.fileId).sort(), expectedIds);
  for (const document of documents) {
    const reference = found.find((file) => file.fileId === document.docId);
    assert.equal(reference.docType, document.docType);
    for (const selector of [
      { fileId: document.docId },
      { fileId: document.docId, docType: document.docType },
      { path: reference.path },
    ]) {
      const read = await callTool(rpc, 'file_read', { applicationId, ...selector });
      assert.equal(read.isError, undefined, JSON.stringify(read));
      const result = read.structuredContent.result;
      assert.equal(result.ref.fileId, document.docId);
      assert.equal(result.ref.docType, document.docType);
      assert.equal(result.ref.raw.applicationId, applicationId);
      if (document.docType === 'tableDesign')
        assert.deepEqual(result.content, JSON.parse(document.docContent));
      else assert.equal(result.source, document.docContent);
      assert.deepEqual(requests.at(-1).body, [
        { remoteId: document.docId, docType: document.docType },
      ]);
    }
  }
  const beforeLegacyInput = requests.length;
  const legacy = await callTool(rpc, 'file_read', {
    applicationId,
    fileId: 'plan-document',
    fileType: 'md',
  });
  assert.equal(legacy.isError, true);
  assert.equal(requests.length, beforeLegacyInput, 'Obsolete input must fail before backend IO.');
  for (const selector of [
    { fileId: 'plan-document', docType: 'requirement' },
    { fileId: 'missing-document', docType: 'plan' },
    { applicationId: 'another-application', fileId: 'plan-document', docType: 'plan' },
  ]) {
    const read = await callTool(rpc, 'file_read', { applicationId, ...selector });
    assert.equal(read.isError, true, JSON.stringify(read));
  }
  for (const [field, value] of [
    ['docId', 'another-document'],
    ['applicationId', 'another-application'],
    ['docType', 'requirement'],
  ]) {
    readbackPatch = { [field]: value };
    const read = await callTool(rpc, 'file_read', {
      applicationId,
      fileId: 'plan-document',
      docType: 'plan',
    });
    assert.equal(read.isError, true, JSON.stringify(read));
    assert.match(JSON.stringify(read), /identity, application scope or type differs/);
  }
  readbackPatch = {};
  const recovered = await callTool(rpc, 'file_read', {
    applicationId,
    fileId: 'plan-document',
    docType: 'plan',
  });
  assert.equal(recovered.isError, undefined, JSON.stringify(recovered));
  assert.equal(recovered.structuredContent.result.source, documents[0].docContent);
  assert.ok(
    requests.every(
      (request) => request.method === 'GET' || request.path.endsWith('/contents:batch'),
    ),
    'Readback failures and recovery must never create or commit another artifact.',
  );
});

async function callTool(rpc, name, args) {
  return await rpc.request('tools/call', { name, arguments: args });
}

test('specialty stdio exposes only delegated knowledge tools and contacts only the knowledge API', async (t) => {
  const seen = [];
  const capabilities = '/api/specialty/capabilities';
  const search = '/api/specialty/search';
  const read = '/api/specialty/read';
  const publishBatch = '/api/specialty/release_publish_batch';
  const entryId = 'approval.amount-boundary';
  const current = { entry: { entryId, version: '1.0.1' }, ref: entryId + '@1.0.1' };
  const actions = ['search', 'read', 'candidate_create', 'release_publish_batch'];
  const batch = {
    operationId: 'fixture-import',
    items: Array.from({ length: 125 }, (_, i) => ({
      candidateId: 'rule-' + i,
      expectedRevision: i + 1,
      contentHash: 'a'.repeat(64),
    })),
  };
  const searchBodies = [];
  const backend = createServer(async (request, response) => {
    seen.push(`${request.method} ${request.url}`);
    response.setHeader('Content-Type', 'application/json');
    if (request.url === capabilities) {
      response.end(JSON.stringify({ code: 0, data: { channel: 'mcp', actions } }));
    } else if (request.url === publishBatch) {
      const chunks = [];
      for await (const part of request) chunks.push(part);
      assert.deepEqual(JSON.parse(Buffer.concat(chunks).toString()), batch);
      response.end(JSON.stringify({ code: 0, data: { releaseId: 'fixture-release' } }));
    } else if (request.url === read) {
      const chunks = [];
      for await (const part of request) chunks.push(part);
      assert.deepEqual(JSON.parse(Buffer.concat(chunks).toString()), { entryId });
      response.end(JSON.stringify({ code: 0, data: current }));
    } else if (request.url === search) {
      const chunks = [];
      for await (const part of request) chunks.push(part);
      const body = JSON.parse(Buffer.concat(chunks).toString());
      searchBodies.push(body);
      response.end(
        JSON.stringify({
          code: 0,
          data: {
            items: [],
            total: 2,
            watermark: 17,
            confirmedSeq: 18,
            ...(body.cursor ? {} : { nextCursor: 'opaque-token' }),
          },
        }),
      );
    } else {
      response.writeHead(403).end();
    }
  });
  await new Promise((listen) => backend.listen(0, '127.0.0.1', listen));
  t.after(() => backend.close());
  const origin = `http://127.0.0.1:${backend.address().port}`;
  const child = spawn(process.execPath, [cliPath, 'serve'], {
    cwd: packageRoot,
    env: {
      ...process.env,
      LOCODE_MCP_USAGE: 'specialty',
      LOCODE_BASE_URL: origin,
      LOCODE_API_PREFIX: '/api',
      LOCODE_AUTH_MODE: 'bearer',
      LOCODE_AUTH_TOKEN: 'loc_pat_test.specialty-fixture',
      LOCODE_APPLICATION_ID: 'unavailable-project',
      LOCODE_MCP_STATUS_URL: origin + '/status',
      LOCODE_MCP_STATUS_SCOPE: 'irrelevant',
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  t.after(() => child.kill());
  const rpc = createLineRpcClient(child);
  const init = await rpc.request('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'specialty-stdio-test', version: '1' },
  });
  assert.equal(init.serverInfo.name, 'locode-specialty');
  assert.deepEqual(Object.keys(init.capabilities), ['tools']);
  for (const instruction of [
    'search',
    'read',
    'entryId',
    'ref',
    'contentHash',
    'candidate_read',
    'merge_preview',
  ]) {
    assert.ok(init.instructions.includes(instruction), instruction);
  }
  rpc.notify('notifications/initialized', {});
  const pref = 'mcp__locode_domain_knowledge__';
  const list = await rpc.request('tools/list', {});
  assert.deepEqual(
    list.tools.map(({ name }) => name),
    actions.map((action) => pref + action),
  );
  const searchSchema = list.tools.find(({ name }) => name === pref + 'search').inputSchema;
  for (const field of [
    'documentNumber',
    'clause',
    'sourceRegion',
    'cursor',
    'sourceSubject',
    'sourceRef',
  ]) {
    assert.equal(searchSchema.properties[field].type, 'string');
  }
  assert.ok(!('history' in searchSchema.properties));
  const readSchema = list.tools.find(({ name }) => name === pref + 'read').inputSchema;
  assert.deepEqual(Object.keys(readSchema.properties), ['entryId']);
  assert.deepEqual(readSchema.required, ['entryId']);
  const candidateTool = list.tools.find(({ name }) => name === pref + 'candidate_create');
  assert.deepEqual(searchSchema.properties.sourceRole.enum, ['primary', 'transition', 'context']);
  assert.deepEqual(searchSchema.properties.sourceMatchMode.enum, ['discovery', 'strict']);
  assert.deepEqual(
    candidateTool.inputSchema.properties.entry.properties.sourceRefs.items.required,
    ['ref', 'anchor', 'supports', 'claim', 'role', 'subjects', 'validity'],
  );
  assert.match(candidateTool.description, /复用/);
  assert.match(candidateTool.inputSchema.properties.rationale.description, /检索/);
  for (const method of ['resources/list', 'prompts/list']) {
    await assert.rejects(rpc.request(method, {}), /-32601/);
  }
  const project = await callTool(rpc, 'application_list', {});
  assert.equal(project.isError, true);
  const filters = {
    query: '审批',
    sourceRegion: '江苏省/南京市',
    documentNumber: 'GB/T 44890-2024',
    clause: '8.2.2',
    sourceRole: 'transition',
    sourceMatchMode: 'discovery',
    sourceSubject: '在办申请',
  };
  const first = (await callTool(rpc, pref + 'search', filters)).structuredContent.result;
  assert.equal(first.watermark, 17);
  assert.equal(first.confirmedSeq, 18);
  const second = await callTool(rpc, pref + 'search', { ...filters, cursor: first.nextCursor });
  assert.equal(second.structuredContent.result.nextCursor, undefined);
  assert.deepEqual(searchBodies, [filters, { ...filters, cursor: 'opaque-token' }]);
  const detail = await callTool(rpc, pref + 'read', { entryId });
  assert.deepEqual(detail.structuredContent.result, current);
  const receipt = await callTool(rpc, pref + 'release_publish_batch', batch);
  assert.equal(receipt.structuredContent.result.releaseId, 'fixture-release');
  actions.length = 0;
  assert.equal((await callTool(rpc, pref + 'search', {})).isError, true);
  assert.deepEqual(seen, [
    `GET ${capabilities}`,
    `GET ${capabilities}`,
    `POST ${search}`,
    `GET ${capabilities}`,
    `POST ${search}`,
    `GET ${capabilities}`,
    `POST ${read}`,
    `GET ${capabilities}`,
    `POST ${publishBatch}`,
    `GET ${capabilities}`,
  ]);
});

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
