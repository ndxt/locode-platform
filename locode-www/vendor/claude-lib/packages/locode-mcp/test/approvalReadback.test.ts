import test from 'node:test';
import assert from 'node:assert/strict';
import {
  projectBusinessProgress,
  savedTestArtifactFingerprint,
  type BatchProgress,
} from '@local/claude-code-agent-core/browser';
import { captureRequirements } from '../../core/src/runtime/batchRequirements.js';
import { RuntimeAppStateStore } from '../../core/src/runtime/RuntimeAppState.js';
import { LocodeArtifactService } from '../src/artifactService.js';
import { LocodeBackendClient } from '../src/client.js';
import {
  readNativeApproval,
  type LocodeApprovalReadbackInput,
} from '../src/approvalReadbackService.js';
import { MemoryStageRepository } from '../src/stageRepository.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { renderBusinessPlan } from '../src/businessProgressService.js';
import { getLocodeCapabilityMetadata } from '../src/locodeCapabilityMetadata.js';
import { LOCODE_ARTIFACT_TOOLS, resolveLocodeToolWireName } from '../src/toolDefinitions.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createLocodeMcpServer } from '../src/server.js';

const name = 'mcp__locode_flow__verify_approval';
const flowPath = '/workspace/approval.flow.json';
const reqPath = '/workspace/requirements.md';
const depPath = '/workspace/policy.md';
const input = (): LocodeApprovalReadbackInput => ({
  fileId: 'flow1',
  flowInstId: 'instance1',
  nodeInstId: 'review1',
  expected: {
    flowCode: 'flow1',
    flowVersion: 3,
    nodeCode: 'review',
    approvalResult: 'agree',
    reviewerUserCode: 'reviewer',
    applicantUserCode: 'applicant',
    recordKey: 'order1',
    business: {
      resourceId: 'db1',
      tableId: 'orders',
      keyProperty: 'orderId',
      stateProperty: 'state',
      terminalState: 'approved',
    },
  },
});

function fixture() {
  const state = {
    app: { applicationId: 'app1', generation: '7', topUnit: 'tenant1', appName: 'Orders' },
    status: {
      flowCode: 'flow1',
      applicationId: 'app1',
      fileType: 'flow',
      flowVersion: 3,
      status: 'published',
      hasPublishedVersion: true,
      draftDigest: '1'.repeat(64),
      publishedDigest: '1'.repeat(64),
    },
    definition: {
      flowCode: 'flow1',
      flowVersion: 3,
      applicationId: 'app1',
      topUnit: 'tenant1',
      moduleId: 'mod1',
    },
    published: {
      nodeList: [
        {
          nodeId: 'published-review',
          nodeCode: 'review',
          nodeType: 'C',
          optParam: { mode: 'form', approve: { mode: 'S', reject: 'end' } },
        },
      ],
    },
    table: {
      tableId: 'orders',
      serviceId: 'db1',
      tableName: 'ORDERS',
    },
    columns: [
      {
        tableId: 'orders',
        propertyName: 'orderId',
        columnName: 'ORDER_ID',
        fieldType: 'string',
        primaryKey: true,
      },
      {
        tableId: 'orders',
        propertyName: 'state',
        columnName: 'STATE',
        fieldType: 'string',
        primaryKey: false,
      },
    ],
    resources: [{ serviceId: 'db1', serviceType: 'D', topUnit: 'tenant1' }],
    instance: {
      flowInstId: 'instance1',
      flowCode: 'flow1',
      flowVersion: 3,
      applicationId: 'app1',
      topUnit: 'tenant1',
      flowOptId: 'order1',
      userCode: 'applicant',
      instState: 'C',
    },
    nodes: [
      {
        nodeInstId: 'review1',
        flowInstId: 'instance1',
        nodeId: 'published-review',
        userCode: 'reviewer',
        nodeState: 'C',
        nodeOptTag: 'agree',
      },
    ],
    record: {
      orderId: 'order1' as string | number | boolean,
      state: 'approved',
      privateNote: 'must not be returned',
    },
    draft: {
      flowCode: 'flow1',
      applicationId: 'app1',
      topUnit: 'tenant1',
      moduleId: 'mod1',
      flowName: 'Approval',
      flowJsonDesc: { nodeList: [], transList: [] },
    },
    source:
      '```task-requirements\n' +
      JSON.stringify({
        requirements: [
          {
            id: 'REQ-1',
            criterion: 'Reviewed order approval',
            checks: [{ target: flowPath, pointer: '/id', equals: 'flow1' }],
          },
        ],
      }) +
      '\n```\n',
    dependency: 'Independent approval policy',
    revision: '1',
    requirementRevision: '1',
    dependencyRevision: '1',
    plan: undefined as string | undefined,
    planRevision: '1',
  };
  const requests: Array<{
    method: string;
    path: string;
    query: URLSearchParams;
    headers: Headers;
  }> = [];
  const counts = new Map<string, number>();
  let intercept: ((path: string, count: number) => void) | undefined;
  let denied: string | undefined;
  let incompletePage = false;
  let columnPage: ((pageNo: number, payload: unknown) => unknown) | undefined;
  const repository = new MemoryStageRepository();
  const fetchImpl: typeof fetch = async (url, init) => {
    const u = new URL(String(url)),
      path = u.pathname.replace(/^\/locode2\/api/, '');
    const method = init?.method ?? 'GET',
      headers = new Headers(init?.headers);
    requests.push({ method, path, query: u.searchParams, headers });
    const count = (counts.get(path) ?? 0) + 1;
    counts.set(path, count);
    intercept?.(path, count);
    if (path === denied)
      return Response.json({ code: 403, message: 'native denied' }, { status: 403 });
    assert.ok(
      method === 'GET' || (method === 'POST' && path.endsWith('/contents:batch')),
      `No native business mutation is allowed: ${method} ${path}`,
    );
    let data: unknown;
    if (path === '/app/info/app1') data = state.app;
    else if (path === '/flow/define/publication-status/flow1') data = state.status;
    else if (path === '/flow/define/detail/flow1/3') data = state.definition;
    else if (path === '/flow/define/json/flow1/3') data = state.published;
    else if (path === '/res/meta/table/orders' || path === '/res/data/orders') {
      assert.equal(headers.get('X-Locode-Application-Id'), 'app1');
      assert.equal(headers.get('X-Locode-Reference-Kind'), 'resource');
      if (path === '/res/data/orders') {
        assert.deepEqual([...u.searchParams.keys()], ['orderId']);
        assert.equal(u.searchParams.get('orderId'), String(state.record.orderId));
        data = state.record;
      } else data = state.table;
    } else if (path === '/res/meta/columns/orders') {
      assert.equal(headers.get('X-Locode-Application-Id'), 'app1');
      assert.equal(headers.get('X-Locode-Reference-Kind'), 'resource');
      assert.deepEqual([...u.searchParams.keys()].sort(), ['pageNo', 'pageSize']);
      const pageNo = Number(u.searchParams.get('pageNo'));
      assert.ok(Number.isSafeInteger(pageNo) && pageNo >= 1 && pageNo <= 10);
      assert.equal(u.searchParams.get('pageSize'), '100');
      data = {
        objList: state.columns.slice((pageNo - 1) * 100, pageNo * 100),
        pageDesc: { totalRows: state.columns.length },
      };
      if (columnPage) data = columnPage(pageNo, data);
    } else if (path === '/app/info/resources/services/app1') {
      assert.equal(u.searchParams.get('serviceType'), 'D');
      assert.deepEqual([...u.searchParams.keys()].sort(), ['pageNo', 'pageSize', 'serviceType']);
      const page = Number(u.searchParams.get('pageNo'));
      const pageSize = Number(u.searchParams.get('pageSize'));
      assert.ok(Number.isSafeInteger(page) && page >= 1 && page <= 10);
      assert.ok(pageSize === 100 || pageSize === 500);
      data = {
        objList: incompletePage
          ? []
          : state.resources.slice((page - 1) * pageSize, page * pageSize),
        pageDesc: { totalRows: state.resources.length },
      };
    } else if (path === '/flow/manager/instance/instance1')
      data = { flowInst: state.instance, stages: [] };
    else if (path === '/flow/manager/instance/instance1/nodeList') data = state.nodes;
    else if (path === '/app/workspace/app1/snapshot')
      data = {
        applicationId: 'app1',
        mode: 'v2',
        generation: state.app.generation,
        revision: state.revision,
        fileTree: {
          version: 1,
          applicationId: 'app1',
          tombstones: [],
          nodes: [
            {
              id: 'flow-node',
              remoteId: 'flow1',
              fileType: 'flow',
              type: 'file',
              name: 'approval.flow.json',
              parentId: null,
              remoteModuleId: 'mod1',
              nodeRevision: state.revision,
              contentRevision: state.revision,
            },
            ...[
              ['req1', 'requirements.md', 'requirement', state.requirementRevision],
              ['dep1', 'policy.md', 'reference', state.dependencyRevision],
              ...(state.plan !== undefined
                ? [['plan1', 'development-plan.md', 'plan', state.planRevision]]
                : []),
            ].map(([remoteId, name, docType, revision]) => ({
              id: `${remoteId}-node`,
              remoteId,
              fileType: 'md',
              type: 'file',
              name,
              parentId: null,
              docType,
              nodeRevision: revision,
              contentRevision: revision,
            })),
          ],
        },
      };
    else if (path === '/app/module/list/app1')
      data = [{ moduleId: 'mod1', applicationId: 'app1', moduleName: 'Orders', moduleType: 'C' }];
    else if (path === '/flow/define/draft/query') data = [state.draft];
    else if (path === '/page/info/draft/query' || path === '/dde/info/draft/query') data = [];
    else if (path === '/flow/define/draft/flow1') data = state.draft;
    else if (path === '/app/document/list/app1')
      data = [
        { docId: 'req1', applicationId: 'app1', docName: 'Requirements', docType: 'requirement' },
        { docId: 'dep1', applicationId: 'app1', docName: 'Policy', docType: 'reference' },
        ...(state.plan !== undefined
          ? [{ docId: 'plan1', applicationId: 'app1', docName: 'Plan', docType: 'plan' }]
          : []),
      ];
    else if (path === '/app/workspace/app1/contents:batch') {
      const body = JSON.parse(String(init?.body));
      data = {
        applicationId: 'app1',
        items: body.map((selector: { remoteId: string }) => ({
          status: 'ok',
          remoteId: selector.remoteId,
          fileType: 'md',
          nodeRevision:
            selector.remoteId === 'req1'
              ? state.requirementRevision
              : selector.remoteId === 'dep1'
                ? state.dependencyRevision
                : state.planRevision,
          contentRevision:
            selector.remoteId === 'req1'
              ? state.requirementRevision
              : selector.remoteId === 'dep1'
                ? state.dependencyRevision
                : state.planRevision,
          draft: {
            docId: selector.remoteId,
            applicationId: 'app1',
            docType:
              selector.remoteId === 'req1'
                ? 'requirement'
                : selector.remoteId === 'dep1'
                  ? 'reference'
                  : 'plan',
            docContent:
              selector.remoteId === 'req1'
                ? state.source
                : selector.remoteId === 'dep1'
                  ? state.dependency
                  : state.plan,
          },
        })),
      };
    } else throw new Error(`Unexpected authenticated native request ${method} ${path}`);
    return Response.json({ code: 0, data });
  };
  const options = {
    applicationId: 'app1',
    projectGeneration: '7',
    baseUrl: 'https://fixture.test',
    apiPrefix: '',
    fetchImpl,
  };
  const client = new LocodeBackendClient(options);
  const service = new LocodeArtifactService({ ...options, stageRepository: repository });
  return {
    state,
    requests,
    counts,
    service,
    repository,
    read: (value: unknown = input()) =>
      readNativeApproval(
        { client, applicationId: 'app1', expectedGeneration: () => '7', moduleId: 'mod1' },
        value,
      ),
    intercept: (callback: typeof intercept) => {
      intercept = callback;
    },
    deny: (path: string) => {
      denied = path;
    },
    incompletePage: () => {
      incompletePage = true;
    },
    columnPage: (callback: typeof columnPage) => {
      columnPage = callback;
    },
  };
}

async function batchFor(f: ReturnType<typeof fixture>, withDependency = false) {
  const identity = {
    applicationId: 'app1',
    generation: '7',
    fileId: 'flow1',
    fileType: 'flow',
    moduleId: 'mod1',
  };
  const sourceIdentity = { applicationId: 'app1', generation: '7', fileId: 'req1', fileType: 'md' };
  const dependencyIdentity = {
    applicationId: 'app1',
    generation: '7',
    fileId: 'dep1',
    fileType: 'md',
  };
  const actual = await f.service.readFile({ fileId: 'flow1', fileType: 'flow' });
  const verified = {
    saved: true,
    valid: true,
    checksPassed: true,
    readback: 'matched' as const,
    checkedAt: Date.now(),
    details: [],
  };
  const dependencyFp = await savedTestArtifactFingerprint(f.state.dependency, dependencyIdentity);
  const batch: BatchProgress = {
    id: 'review',
    objective: 'Order approval',
    scopes: [
      {
        id: 'review',
        objective: 'Order approval',
        targets: [reqPath, flowPath, ...(withDependency ? [depPath] : [])],
      },
    ],
    items: [
      {
        path: reqPath,
        status: 'completed',
        checks: [{ pointer: '', contains: 'REQ-1' }],
        verification: {
          ...verified,
          identity: sourceIdentity,
          fingerprint: await savedTestArtifactFingerprint(f.state.source, sourceIdentity),
        },
      },
      {
        path: flowPath,
        status: 'completed',
        checks: [{ pointer: '/id', equals: 'flow1' }],
        ...(withDependency ? { dependencies: [depPath] } : {}),
        verification: {
          ...verified,
          identity,
          fingerprint: await savedTestArtifactFingerprint(actual.content, identity),
          requirements: {},
          ...(withDependency ? { dependencies: { [depPath]: dependencyFp } } : {}),
        },
      },
      ...(withDependency
        ? [
            {
              path: depPath,
              status: 'completed' as const,
              checks: [{ pointer: '', equals: f.state.dependency }],
              verification: {
                ...verified,
                identity: dependencyIdentity,
                fingerprint: dependencyFp,
              },
            },
          ]
        : []),
    ],
    requirements: { source: reqPath, knownIds: [], rows: [] },
  };
  await captureRequirements(batch, batch.items[0]!, f.state.source);
  batch.items[1]!.verification!.requirements = { 'REQ-1': batch.requirements!.rows[0]!.revision };
  return batch;
}

async function runRuntime(f: ReturnType<typeof fixture>, batch: BatchProgress, value = input()) {
  const appState = new RuntimeAppStateStore({
    permissionMode: 'default',
    todos: [],
    batchProgress: batch,
  });
  const tool = createLocodeArtifactRuntimeTools(f.service).find(
    (candidate) => candidate.name === name,
  )!;
  assert.ok(tool);
  const iterator = tool.execute(value, {
    toolUseId: 'approval-proof',
    services: {
      appState,
      sessionId: 'session1',
      currentDirectory: '',
      permissionChannel: {
        async *request() {
          yield* [];
          return { behavior: 'allow' };
        },
      },
    },
  } as never);
  let next = await iterator.next();
  while (!next.done) next = await iterator.next();
  return { result: next.value, appState };
}

test('native approval uses actual published node identity and exact PK GET, returning only terminal identity/state fields', async () => {
  const f = fixture();
  const result = await f.read();
  assert.equal(result.node.nodeCode, 'review');
  assert.deepEqual(result.business.record, { orderId: 'order1', state: 'approved' });
  assert.ok(!JSON.stringify(result).includes('privateNote'));
  assert.ok(f.requests.every((request) => request.method === 'GET'));
  assert.equal(f.counts.get('/res/data/orders'), 2);
  assert.equal(f.counts.get('/flow/define/json/flow1/3'), 2);
  const membershipReads = f.requests.filter(
    (request) => request.path === '/app/info/resources/services/app1',
  );
  assert.equal(membershipReads.length, 2);
  assert.ok(
    membershipReads.every(
      (request) =>
        request.method === 'GET' &&
        request.query.get('serviceType') === 'D' &&
        request.query.get('pageNo') === '1' &&
        request.query.get('pageSize') === '100',
    ),
  );
  assert.equal(f.counts.get('/app/resources/services/app1'), undefined);
});

test('denied native application resource directory stops before instance or business record reads', async () => {
  const f = fixture();
  f.deny('/app/info/resources/services/app1');
  await assert.rejects(f.read(), /native denied/);
  assert.equal(f.counts.get('/app/info/resources/services/app1'), 1);
  assert.equal(f.counts.get('/app/resources/services/app1'), undefined);
  assert.equal(f.counts.get('/flow/manager/instance/instance1'), undefined);
  assert.equal(f.counts.get('/flow/manager/instance/instance1/nodeList'), undefined);
  assert.equal(f.counts.get('/res/data/orders'), undefined);
  assert.ok(f.requests.every((request) => request.method === 'GET'));
});

test('input cannot inject native readback, auth scope, SQL, a forged proof, ambiguous properties or self approval', async () => {
  const invalid = [
    { ...input(), readback: { instance: { instState: 'C' } } },
    { ...input(), proof: { state: 'passed' } },
    { ...input(), topUnit: 'other' },
    { ...input(), sql: 'select * from secret' },
    { ...input(), expected: { ...input().expected, applicantUserCode: 'reviewer' } },
    { ...input(), expected: { ...input().expected, flowCode: 'different' } },
    {
      ...input(),
      expected: {
        ...input().expected,
        business: { ...input().expected.business, stateProperty: 'orderId' },
      },
    },
  ];
  for (const value of invalid) {
    const f = fixture();
    await assert.rejects(f.read(value));
    assert.equal(f.requests.length, 0);
  }
});

test('foreign app/tenant, unpublished or stale version, unrelated resource and missing native permissions never produce readback', async () => {
  const mutations: Array<(f: ReturnType<typeof fixture>) => void> = [
    (f) => {
      f.state.instance.applicationId = 'app2';
    },
    (f) => {
      f.state.definition.topUnit = 'tenant2';
    },
    (f) => {
      f.state.status.status = 'modified';
    },
    (f) => {
      f.state.status.flowVersion = 4;
    },
    (f) => {
      f.state.resources = [];
    },
    (f) => {
      f.state.table.serviceId = 'foreign-db';
    },
    (f) => {
      f.state.definition.moduleId = 'other-module';
    },
    (f) => {
      f.state.app.generation = '8';
    },
    (f) => {
      f.deny('/res/data/orders');
    },
  ];
  for (const mutate of mutations) {
    const f = fixture();
    mutate(f);
    await assert.rejects(f.read());
    assert.ok(f.requests.every((request) => request.method === 'GET'));
  }
});

test('native complete metadata requires one primitive PK, unique property mapping and uniquely identified published/instance nodes', async () => {
  const mutations: Array<(f: ReturnType<typeof fixture>) => void> = [
    (f) => {
      f.state.columns[1]!.primaryKey = true;
    },
    (f) => {
      f.state.columns[0]!.primaryKey = false;
    },
    (f) => {
      f.state.columns[0]!.fieldType = 'json';
    },
    (f) => {
      f.state.columns[0]!.propertyName = '';
    },
    (f) => {
      f.state.columns[1]!.propertyName = 'orderId';
    },
    (f) => {
      f.state.columns[1]!.tableId = 'foreign-table';
    },
    (f) => {
      f.state.nodes.push({ ...f.state.nodes[0]! });
    },
    (f) => {
      f.state.nodes[0]!.nodeId = 'draft-review';
    },
    (f) => {
      f.state.nodes[0]!.userCode = 'applicant';
    },
    (f) => {
      f.state.published.nodeList.push({ ...f.state.published.nodeList[0]! });
    },
    (f) => {
      f.state.instance.flowOptId = 'order2';
    },
  ];
  for (const mutate of mutations) {
    const f = fixture();
    mutate(f);
    await assert.rejects(f.read());
  }
});

test('approval reads the native table DTO and separate complete scoped column pages', async () => {
  const f = fixture();
  assert.equal(Object.hasOwn(f.state.table, 'columns'), false);
  const readback = await f.read();
  assert.deepEqual(readback.business.record, { orderId: 'order1', state: 'approved' });
  assert.equal(f.counts.get('/res/meta/table/orders'), 2);
  assert.equal(f.counts.get('/res/meta/columns/orders'), 2);
  assert.ok(f.requests.every((request) => request.method === 'GET'));
});

test('complete multi-page column reads tolerate only ordering changes across the metadata fence', async () => {
  const f = fixture();
  f.state.columns.push(
    ...Array.from({ length: 99 }, (_, i) => ({
      tableId: 'orders',
      propertyName: `extra${i}`,
      columnName: `EXTRA_${i}`,
      fieldType: 'string',
      primaryKey: false,
    })),
  );
  f.intercept((path, count) => {
    if (path === '/res/meta/columns/orders' && count === 3) f.state.columns.reverse();
  });
  await f.read();
  assert.equal(f.counts.get('/res/meta/columns/orders'), 4);
});

test('missing native table identity or denied table/column reads stop before terminal data reads', async () => {
  const mutations: Array<(f: ReturnType<typeof fixture>) => void> = [
    (f) => {
      f.state.table.tableId = '';
    },
    (f) => {
      f.state.table.tableName = '';
    },
    (f) => {
      f.deny('/res/meta/table/orders');
    },
    (f) => {
      f.deny('/res/meta/columns/orders');
    },
  ];
  for (const mutate of mutations) {
    const f = fixture();
    mutate(f);
    await assert.rejects(f.read());
    assert.equal(f.counts.get('/flow/manager/instance/instance1'), undefined);
    assert.equal(f.counts.get('/res/data/orders'), undefined);
  }
});

test('native column pages reject absent shape, invalid total, missing identity and duplicate columns', async () => {
  const malformed: unknown[] = [
    [],
    { pageDesc: { totalRows: 2 } },
    { objList: [] },
    { objList: [], pageDesc: {} },
    { objList: [], pageDesc: { totalRows: 0 } },
    { objList: [], pageDesc: { totalRows: -1 } },
    { objList: [], pageDesc: { totalRows: 2.5 } },
    { objList: [], pageDesc: { totalRows: 1001 } },
    { objList: [null], pageDesc: { totalRows: 1 } },
  ];
  for (const payload of malformed) {
    const f = fixture();
    f.columnPage(() => payload);
    await assert.rejects(f.read(), /column metadata/);
    assert.equal(f.counts.get('/flow/manager/instance/instance1'), undefined);
    assert.equal(f.counts.get('/res/data/orders'), undefined);
  }
  for (const mutate of [
    (f: ReturnType<typeof fixture>) => {
      f.state.columns[0]!.columnName = '';
    },
    (f: ReturnType<typeof fixture>) => {
      f.state.columns[1]!.columnName = 'ORDER_ID';
    },
  ]) {
    const f = fixture();
    mutate(f);
    await assert.rejects(f.read(), /column identity/);
    assert.equal(f.counts.get('/flow/manager/instance/instance1'), undefined);
  }
});

test('incomplete, overlapping or changed-total native column pagination never becomes terminal evidence', async () => {
  for (const kind of ['empty', 'overlap', 'total'] as const) {
    const f = fixture();
    f.state.columns.push(
      ...Array.from({ length: 99 }, (_, i) => ({
        tableId: 'orders',
        propertyName: `extra${i}`,
        columnName: `EXTRA_${i}`,
        fieldType: 'string',
        primaryKey: false,
      })),
    );
    f.columnPage((pageNo, payload) => {
      if (pageNo !== 2) return payload;
      return {
        objList: kind === 'empty' ? [] : [f.state.columns[0]],
        pageDesc: { totalRows: kind === 'total' ? 102 : 101 },
      };
    });
    await assert.rejects(f.read(), /column/);
    assert.equal(f.counts.get('/res/meta/columns/orders'), 2);
    assert.equal(f.counts.get('/flow/manager/instance/instance1'), undefined);
    assert.equal(f.counts.get('/res/data/orders'), undefined);
  }
});

test('native table and column changes during the readback fence reject without replay', async () => {
  for (const kind of ['table', 'columns'] as const) {
    const f = fixture();
    f.intercept((path, count) => {
      if (count !== 2) return;
      if (kind === 'table' && path === '/res/meta/table/orders')
        f.state.table.tableName = 'OTHER_ORDERS';
      if (kind === 'columns' && path === '/res/meta/columns/orders')
        f.state.columns[1]!.fieldType = 'text';
    });
    await assert.rejects(f.read(), /changed during approval readback/);
    assert.equal(f.counts.get('/res/data/orders'), 1);
    assert.ok(f.requests.every((request) => request.method === 'GET'));
  }
});

test('native primitive numeric/boolean PKs include zero and false without accepting imprecise or noncanonical keys', async () => {
  for (const [type, value] of [
    ['integer', 0],
    ['boolean', false],
  ] as const) {
    const f = fixture(),
      valueInput = input();
    f.state.columns[0]!.fieldType = type;
    f.state.record.orderId = value;
    f.state.instance.flowOptId = String(value);
    valueInput.expected.recordKey = String(value);
    assert.equal((await f.read(valueInput)).business.record.orderId, value);
  }
  for (const key of ['01', '-0', 'NaN', '9223372036854775808', '-9223372036854775809']) {
    const f = fixture(),
      valueInput = input();
    f.state.columns[0]!.fieldType = 'long';
    f.state.instance.flowOptId = key;
    valueInput.expected.recordKey = key;
    await assert.rejects(f.read(valueInput), /signed 64-bit range/);
    assert.equal(f.counts.get('/res/data/orders'), undefined);
    assert.equal(f.counts.get('/flow/manager/instance/instance1'), undefined);
  }
});

test('approval readback preserves exact long/identity primary-key text in both native data URLs', async () => {
  for (const type of ['long', 'identity']) {
    for (const key of ['2109701955474575360', '9223372036854775807', '-9223372036854775808']) {
      const f = fixture();
      const valueInput = input();
      f.state.columns[0]!.fieldType = type;
      f.state.record.orderId = key;
      f.state.instance.flowOptId = key;
      valueInput.expected.recordKey = key;
      assert.equal((await f.read(valueInput)).business.record.orderId, key);
      const nativeReads = f.requests.filter((request) => request.path === '/res/data/orders');
      assert.equal(nativeReads.length, 2);
      assert.deepEqual(
        nativeReads.map((request) => request.query.get('orderId')),
        [key, key],
      );
    }
  }
});

test('approval rejects integer32 overflow and already rounded native long keys', async () => {
  const overflow = fixture();
  const overflowInput = input();
  overflow.state.columns[0]!.fieldType = 'integer';
  overflowInput.expected.recordKey = '2147483648';
  await assert.rejects(overflow.read(overflowInput), /signed 32-bit range/);
  assert.equal(overflow.counts.get('/flow/manager/instance/instance1'), undefined);
  assert.equal(overflow.counts.get('/res/data/orders'), undefined);

  const rounded = fixture();
  const roundedInput = input();
  rounded.state.columns[0]!.fieldType = 'long';
  rounded.state.record.orderId = Number('2109701955474575360');
  roundedInput.expected.recordKey = String(rounded.state.record.orderId);
  rounded.state.instance.flowOptId = roundedInput.expected.recordKey;
  await assert.rejects(rounded.read(roundedInput), /Unsafe JavaScript numbers/);
  assert.equal(rounded.counts.get('/res/data/orders'), 1);
});

test('application membership paginates native D resources completely and rejects empty/inconsistent pages', async () => {
  const f = fixture();
  f.state.resources = Array.from({ length: 100 }, (_, i) => ({
    serviceId: `other${i}`,
    serviceType: 'D',
    topUnit: 'tenant1',
  })).concat(f.state.resources);
  await f.read();
  assert.equal(f.counts.get('/app/info/resources/services/app1'), 4);
  const incomplete = fixture();
  incomplete.incompletePage();
  await assert.rejects(incomplete.read(), /pagination/);
});

test('fresh publication/resource/instance/node/record changes during readback are rejected rather than replayed', async () => {
  for (const kind of ['publication', 'resource', 'instance', 'node', 'record'] as const) {
    const f = fixture();
    f.intercept((path, count) => {
      if (count !== 2) return;
      if (kind === 'publication' && path === '/flow/define/publication-status/flow1')
        f.state.status.publishedDigest = '2'.repeat(64);
      if (kind === 'resource' && path === '/app/info/resources/services/app1')
        f.state.resources[0]!.topUnit = 'tenant2';
      if (kind === 'instance' && path === '/flow/manager/instance/instance1')
        f.state.instance.instState = 'F';
      if (kind === 'node' && path.endsWith('/nodeList')) f.state.nodes[0]!.nodeOptTag = 'reject';
      if (kind === 'record' && path === '/res/data/orders') f.state.record.state = 'rejected';
    });
    await assert.rejects(f.read());
    assert.ok((f.counts.get('/res/data/orders') ?? 0) <= 2);
  }
});

test('SDK and Agent share the trusted plan ledger; actual agree and reject double terminal readbacks can pass', async () => {
  for (const outcome of ['agree', 'reject'] as const) {
    const f = fixture(),
      valueInput = input();
    if (outcome === 'reject') {
      valueInput.expected.approvalResult = 'reject';
      valueInput.expected.business.terminalState = 'rejected';
      f.state.instance.instState = 'F';
      f.state.nodes[0]!.nodeOptTag = 'reject';
      f.state.record.state = 'rejected';
    }
    const batch = await batchFor(f);
    const sdk = await f.service.readApprovalWithAcceptance(valueInput, batch);
    assert.equal(sdk.acceptance.evidence?.state, 'passed', JSON.stringify(sdk));
    const runtime = await runRuntime(f, batch, valueInput);
    assert.equal(runtime.result.isError, undefined, JSON.stringify(runtime.result));
    assert.equal(
      runtime.appState.get().batchProgress!.businessEvidence?.[0]?.state,
      'passed',
      JSON.stringify(runtime.result),
    );
    assert.equal(runtime.appState.get().batchProgress!.businessEvidence?.[0]?.target, flowPath);
    assert.ok(
      f.requests.every(
        (request) => request.method === 'GET' || request.path.endsWith('/contents:batch'),
      ),
    );
  }
});

test('absent ledger, stale requirement/target/dependency, denied record and missing terminal state stay unverified', async () => {
  const unbound = fixture();
  assert.equal(
    (await unbound.service.readApprovalWithAcceptance(input())).acceptance.acceptance.state,
    'unverified',
  );
  for (const kind of ['requirement', 'target', 'dependency', 'permission', 'pending'] as const) {
    const f = fixture(),
      batch = await batchFor(f, true);
    if (kind === 'requirement') f.state.source += '\nChanged requirement';
    if (kind === 'target') f.state.draft.flowName = 'Changed definition';
    if (kind === 'dependency') f.state.dependency += '\nChanged policy';
    if (kind === 'permission') f.deny('/res/data/orders');
    if (kind === 'pending') f.state.nodes[0]!.nodeState = 'N';
    const sdk = await f.service.readApprovalWithAcceptance(input(), batch);
    assert.equal(sdk.acceptance.acceptance.state, 'unverified', `${kind}: ${JSON.stringify(sdk)}`);
    assert.equal(sdk.acceptance.evidence, undefined);
    const runtime = await runRuntime(f, batch);
    assert.equal(runtime.appState.get().batchProgress!.businessEvidence, undefined);
  }
});

test('registered versions changed while observing terminal data cannot attach proof; terminal business disagreement is failed evidence', async () => {
  for (const kind of ['target', 'requirement', 'dependency'] as const) {
    const f = fixture(),
      batch = await batchFor(f, true);
    f.intercept((path, count) => {
      if (path === '/res/data/orders' && count === 1) {
        if (kind === 'target') {
          f.state.draft.flowName = 'Concurrent workflow edit';
          f.state.revision = '2';
        }
        if (kind === 'requirement') {
          f.state.source += '\nNew criterion';
          f.state.requirementRevision = '2';
        }
        if (kind === 'dependency') {
          f.state.dependency += '\nNew policy';
          f.state.dependencyRevision = '2';
        }
      }
    });
    const sdk = await f.service.readApprovalWithAcceptance(input(), batch);
    assert.equal(sdk.acceptance.acceptance.state, 'unverified', JSON.stringify(sdk));
    assert.equal(sdk.acceptance.evidence, undefined);
  }
  const f = fixture(),
    batch = await batchFor(f);
  f.state.record.state = 'pending';
  const sdk = await f.service.readApprovalWithAcceptance(input(), batch);
  assert.equal(sdk.acceptance.evidence?.state, 'failed', JSON.stringify(sdk));
});

test('reject routing/return policies remain unverified instead of treating legitimate continuation as failed terminal evidence', async () => {
  for (const strategy of ['route', 'toStart', 'toPrev', '']) {
    const f = fixture(),
      valueInput = input(),
      batch = await batchFor(f);
    f.state.published.nodeList[0]!.optParam.approve.reject = strategy;
    f.state.nodes[0]!.nodeOptTag = 'reject';
    f.state.record.state = 'rejected';
    valueInput.expected.approvalResult = 'reject';
    valueInput.expected.business.terminalState = 'rejected';
    const result = await f.service.readApprovalWithAcceptance(valueInput, batch);
    assert.equal(result.acceptance.acceptance.state, 'unverified');
    assert.match(result.acceptance.acceptance.reason!, /reject:end/);
    assert.equal(result.acceptance.evidence, undefined);
    assert.equal(f.counts.get('/res/data/orders'), undefined);
  }
});

test('public MCP explicit native plan binding stages genuine evidence for review without automatically committing it', async () => {
  const f = fixture(),
    batch = await batchFor(f);
  f.state.plan = renderBusinessPlan(
    '# Development plan\n',
    projectBusinessProgress(batch, {
      identity: {
        applicationId: 'app1',
        planDocId: 'plan1',
        generation: '7',
        nodeRevision: '1',
        contentRevision: '1',
      },
    }),
  );
  const read = await f.service.readBusinessProgress({ planDocId: 'plan1' });
  const acceptancePlan = {
    planDocId: 'plan1',
    expectedGeneration: '7',
    expectedNodeRevision: '1',
    expectedContentRevision: '1',
    expectedDigest: read.digest!,
  };
  const before = f.state.plan;
  const result = (await executeLocodeArtifactTool(f.service, name, {
    ...input(),
    acceptancePlan,
  })) as Record<string, any>;
  assert.equal(result.acceptancePlan.state, 'staged', JSON.stringify(result));
  assert.equal(result.acceptance.evidence.state, 'passed');
  assert.equal(result.progressStage.persisted, false);
  assert.equal(f.state.plan, before);
  const stage = await f.repository.get(result.progressStage.stageId);
  assert.equal(stage?.state, 'pending');
  f.state.plan += '\nExternal plan edit';
  f.state.planRevision = '2';
  const stale = (await executeLocodeArtifactTool(f.service, name, {
    ...input(),
    acceptancePlan,
  })) as Record<string, any>;
  assert.equal(stale.acceptancePlan.state, 'unverified');
  assert.equal(stale.acceptance.evidence, undefined);
  assert.equal(stale.progressStage, undefined);
});

test('canonical SDK, Agent and stdio registration expose the same strict expectation schema and read-only native effects', () => {
  assert.equal(resolveLocodeToolWireName(name), name);
  const definition = LOCODE_ARTIFACT_TOOLS.find((tool) => tool.name === name)!;
  assert.equal(definition.inputSchema.additionalProperties, false);
  assert.equal(definition.inputSchema.properties?.readback, undefined);
  assert.equal(definition.inputSchema.properties?.proof, undefined);
  const metadata = getLocodeCapabilityMetadata(name)!;
  assert.equal(metadata.scope, 'application');
  assert.equal(metadata.effects.external, 'read');
  assert.equal(metadata.effects.workspace, 'none');
});

test('actual MCP SDK transport enforces the same native plan proof and rejects caller-fabricated evidence before read', async () => {
  const f = fixture(),
    batch = await batchFor(f);
  f.state.plan = renderBusinessPlan(
    '# Development plan\n',
    projectBusinessProgress(batch, {
      identity: {
        applicationId: 'app1',
        planDocId: 'plan1',
        generation: '7',
        nodeRevision: '1',
        contentRevision: '1',
      },
    }),
  );
  const read = await f.service.readBusinessProgress({ planDocId: 'plan1' });
  f.service.recordMcpHeartbeat = async () => undefined;
  const server = createLocodeMcpServer(f.service);
  const client = new Client({ name: 'approval-contract', version: '1.0.0' }, { capabilities: {} });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(st), client.connect(ct)]);
  try {
    const catalog = await client.listTools();
    assert.ok(catalog.tools.find((tool) => tool.name === name));
    const proof = await client.callTool({
      name,
      arguments: {
        ...input(),
        acceptancePlan: {
          planDocId: 'plan1',
          expectedGeneration: '7',
          expectedNodeRevision: '1',
          expectedContentRevision: '1',
          expectedDigest: read.digest!,
        },
      },
    });
    const result = proof.structuredContent?.result as Record<string, any>;
    assert.equal(result.acceptance.evidence.state, 'passed');
    assert.equal(result.acceptancePlan.state, 'staged');
    const count = f.requests.length;
    const fabricated = await client.callTool({
      name,
      arguments: { ...input(), readback: { state: 'passed' } },
    });
    assert.equal(fabricated.isError, true);
    assert.equal(f.requests.length, count);
  } finally {
    await client.close();
    await server.close();
  }
});
