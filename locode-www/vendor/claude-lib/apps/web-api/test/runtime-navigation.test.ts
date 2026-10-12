import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createLocodePersonalTaskQueryService,
  parseNavigationReferences,
  resolveRuntimeNavigation,
} from '../src/runtimeNavigation.ts';
import { parseRuntimePolicy } from '../src/runtimePolicy.ts';

function fixture() {
  const scope = { applicationId: 'app', topUnit: 'tenant' };
  const state = {
    menu: true,
    own: true,
    published: true,
    tenant: 'tenant' as string | undefined,
    revision: 1,
    taskPage: 1,
    description: 'Purpose and alternative business names',
    flowApplicationId: 'app',
    binding: { pageId: 'instance-v1', params: [{ name: 'mode', from: 'const', expr: 'review' }] },
  };
  const paths: string[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    const path = String(url);
    paths.push(path);
    assert.equal(init?.cache, 'no-store');
    assert.equal(new Headers(init?.headers).get('X-Locode-Application-Id'), 'app');
    let data: unknown;
    if (path.includes('/sys/auth/modules/'))
      data = state.menu
        ? [
            {
              children: [
                {
                  moduleId: 'menu1',
                  moduleType: 'O',
                  isInToolbar: 'T',
                  pageCode: 'node-id',
                  moduleName: 'Apply',
                  moduleDesc: state.description,
                },
              ],
            },
          ]
        : [];
    else if (path.includes('/flow/task/userTasks?')) {
      assert.equal(new URL(path).searchParams.get('userCode'), 'A');
      const pageNo = Number(new URL(path).searchParams.get('pageNo'));
      data = {
        objList: state.own
          ? [
              {
                nodeInstId: 'task1',
                flowInstId: 'flow1',
                userCode: 'A',
                applicationId: 'app',
                nodeType: 'C',
                optApiId: 'fallback-v1',
                nodeName: 'Review',
              },
            ]
          : [],
      };
      if (pageNo < state.taskPage) {
        data = {
          objList: Array.from({ length: 50 }, (_, index) => ({
            nodeInstId: `other-${pageNo}-${index}`,
            userCode: 'A',
            applicationId: 'app',
            nodeType: 'C',
          })),
        };
      }
    } else if (path.endsWith('/nodeList'))
      data = [{ nodeInstId: 'task1', optParamsJson: state.binding }];
    else if (path.includes('/page/info/definition/'))
      data = state.published
        ? {
            applicationId: 'app',
            topUnit: state.tenant,
            pageId: 'runtime-id',
            page: { name: 'Page', revision: state.revision },
          }
        : null;
    else if (path.endsWith('/flow/manager/instance/flow1'))
      data = {
        flowInst: {
          flowInstId: 'flow1',
          applicationId: state.flowApplicationId,
          flowOptId: 'business-object',
        },
      };
    else throw new Error(`Unexpected request ${path}`);
    return Response.json({ code: 0, data });
  };
  const resolve = (source: 'menu' | 'task', expectedDigest?: string) =>
    resolveRuntimeNavigation(
      {
        reference: { source, id: source === 'menu' ? 'menu1' : 'task1' },
        scope,
        userId: 'A',
        headers: new Headers(),
        expectedDigest,
      },
      { baseUrl: 'https://locode.invalid/apis', fetch: fetcher },
    );
  return { state, paths, resolve };
}

test('navigation references never accept client URLs, page bindings or identity overrides', () => {
  assert.deepEqual(parseNavigationReferences([{ source: 'menu', id: 'menu1' }]), [
    { source: 'menu', id: 'menu1' },
  ]);
  for (const input of [
    [{ source: 'menu', id: 'menu1', pageId: 'other' }],
    [{ source: 'task', id: '../x' }],
    [{ source: 'url', id: 'x' }],
    [
      { source: 'menu', id: 'x' },
      { source: 'menu', id: 'x' },
    ],
  ]) {
    assert.throws(() => parseNavigationReferences(input));
  }
});

test('menu resolution uses current authorized menu and canonical published page, then rechecks at click', async () => {
  const { state, resolve } = fixture();
  const target = await resolve('menu');
  assert.equal(target.pageId, 'runtime-id');
  assert.deepEqual(target.params, {});
  assert.equal(
    (await resolve('menu', target.definitionDigest)).definitionDigest,
    target.definitionDigest,
  );
  state.revision++;
  await assert.rejects(resolve('menu', target.definitionDigest), { status: 409 });
  state.menu = false;
  await assert.rejects(resolve('menu'), { status: 403 });
});

test('unpublished or cross-tenant pages cannot become assistant navigation targets', async () => {
  const { state, resolve } = fixture();
  state.tenant = 'other';
  await assert.rejects(resolve('menu'), { status: 403 });
  state.tenant = 'tenant';
  state.published = false;
  await assert.rejects(resolve('menu'), { status: 403 });
});

test('legacy published pages use the verified application scope when tenant is omitted', async () => {
  const { state, resolve } = fixture();
  state.tenant = undefined;
  assert.equal((await resolve('menu')).applicationId, 'app');
  state.tenant = 'other';
  await assert.rejects(resolve('menu'), { status: 403 });
});

test('own task uses actual instance binding and becomes unusable after the task disappears', async () => {
  const { state, resolve, paths } = fixture();
  const target = await resolve('task');
  assert.deepEqual(target.params, { nodeInstId: 'task1', flowInstId: 'flow1', mode: 'review' });
  assert.ok(paths.some((path) => path.endsWith('/page/info/definition/instance-v1')));
  state.own = false;
  await assert.rejects(resolve('task', target.definitionDigest), { status: 403 });
});

test('task mappings cannot overwrite identity or execute expressions', async () => {
  const { state, resolve } = fixture();
  state.binding.params = [{ name: 'userCode', from: 'const', expr: 'other' }];
  await assert.rejects(resolve('task'), { status: 403 });
  state.binding.params = [{ name: 'value', from: 'var', expr: 'runCode()' }];
  await assert.rejects(resolve('task'), { status: 403 });
});

test('flow parameter mapping reads the authorized instance envelope', async () => {
  const { state, resolve } = fixture();
  state.binding.params = [{ name: 'requestId', from: 'flow', expr: 'flowOptId' }];
  assert.equal((await resolve('task')).params.requestId, 'business-object');
  state.flowApplicationId = 'different-app';
  await assert.rejects(resolve('task'), { status: 403 });
});

test('navigation purpose is reread from authorized metadata and bound to the issued target', async () => {
  const { state, resolve } = fixture();
  const target = await resolve('menu');
  assert.equal(target.description, state.description);
  state.description = 'Changed purpose';
  await assert.rejects(resolve('menu', target.definitionDigest), { status: 409 });
  assert.equal((await resolve('menu')).description, state.description);
});

test('task navigation follows pagination and reports incomplete discovery separately from denial', async () => {
  const { state, resolve, paths } = fixture();
  state.taskPage = 2;
  assert.equal((await resolve('task')).params.nodeInstId, 'task1');
  assert.equal(paths.filter((path) => path.includes('/userTasks?')).length, 2);
  paths.length = 0;
  state.taskPage = 21;
  await assert.rejects(resolve('task'), { status: 503 });
  assert.equal(paths.length, 20);
  assert.ok(paths.every((path) => path.includes('/userTasks?')));
});

test('personal task query is scoped to the authenticated application and sanitizes task data', async () => {
  const policy = { schemaVersion: 2, enabled: true };
  const expectedPolicy = parseRuntimePolicy(policy);
  const calls: Array<{ path: string; user?: string; app?: string }> = [];
  const service = createLocodePersonalTaskQueryService({
    baseUrl: 'https://locode.invalid/apis',
    fetch: async (url, init) => {
      const parsed = new URL(String(url));
      assert.equal(new Headers(init?.headers).get('x-user-id'), null);
      calls.push({
        path: parsed.pathname,
        user: parsed.searchParams.get('userCode') ?? undefined,
        app: parsed.searchParams.get('applicationId') ?? undefined,
      });
      if (parsed.pathname.endsWith('/app/info/app'))
        return Response.json({
          code: 0,
          data: { applicationId: 'app', topUnit: 'tenant', appSetUp: { optAgent: policy } },
        });
      if (parsed.pathname.endsWith('/dde/meta/mcp-tools'))
        return Response.json({ code: 0, data: { tools: [{ name: 'authorized' }] } });
      if (parsed.pathname.endsWith('/flow/task/userTasks')) {
        assert.equal(new Headers(init?.headers).get('x-auth-token'), 'session-token');
        assert.equal(parsed.searchParams.get('pageNo'), '1');
        assert.equal(parsed.searchParams.get('pageSize'), '50');
        assert.equal(parsed.searchParams.get('orderBy'), 'createTime desc,nodeInstId asc');
        return Response.json({
          code: 0,
          data: {
            objList: [
              {
                nodeInstId: 'private-task-id',
                userCode: 'UserD',
                applicationId: 'app',
                nodeType: 'C',
                flowOptName: '采购审批',
                nodeName: '部门负责人审批',
              },
              {
                nodeInstId: 'private-task-id',
                userCode: 'UserD',
                applicationId: 'app',
                nodeType: 'C',
                flowOptName: '采购审批',
                nodeName: '部门负责人审批',
              },
              {
                nodeInstId: 'foreign-user-task',
                userCode: 'UserB',
                applicationId: 'app',
                nodeType: 'C',
                flowOptName: '不可见流程',
              },
              {
                nodeInstId: 'foreign-app-task',
                userCode: 'UserD',
                applicationId: 'other-app',
                nodeType: 'C',
                flowOptName: '其他应用流程',
              },
              {
                nodeInstId: 'completed-task',
                userCode: 'UserD',
                applicationId: 'app',
                nodeType: 'E',
                flowOptName: '已完成流程',
              },
              {
                nodeInstId: '../invalid',
                userCode: 'UserB',
                applicationId: 'app',
                nodeType: 'C',
                flowOptName: '无效标识流程',
              },
              {
                nodeInstId: '../completed',
                userCode: 'UserD',
                applicationId: 'app',
                nodeType: 'C',
                instState: 'C',
                flowOptName: '已结束交互节点',
              },
            ],
            pageDesc: { totalRows: 7 },
          },
        });
      }
      throw new Error(`Unexpected request ${String(url)}`);
    },
  });

  const summary = await service.list({
    applicationId: 'app',
    topUnit: 'tenant',
    userId: 'UserD',
    headers: new Headers({ 'x-auth-token': 'session-token', 'x-user-id': 'attacker' }),
    policyDigest: expectedPolicy.digest,
  });
  assert.equal(summary.totalTasks, 1);
  assert.equal(summary.observedTasks, 1);
  assert.equal(summary.summaryComplete, true);
  assert.equal(summary.typeSummaryTruncated, false);
  assert.deepEqual(summary.byType, [{ type: '采购审批', count: 1 }]);
  assert.deepEqual(summary.tasks, [{ type: '采购审批', node: '部门负责人审批' }]);
  assert.doesNotMatch(JSON.stringify(summary), /private-task-id|UserD|UserB|foreign-app-task/);
  const taskCall = calls.find((call) => call.path.endsWith('/flow/task/userTasks'));
  assert.deepEqual(taskCall, {
    path: '/apis/flow/task/userTasks',
    user: 'UserD',
    app: 'app',
  });
});

function personalTaskQueryFixture(pageData: (pageNo: number) => unknown) {
  const policy = { schemaVersion: 2, enabled: true };
  const requestedPages: number[] = [];
  const service = createLocodePersonalTaskQueryService({
    baseUrl: 'https://locode.invalid',
    fetch: async (url) => {
      const parsed = new URL(String(url));
      if (parsed.pathname === '/app/info/app')
        return Response.json({
          code: 0,
          data: { applicationId: 'app', topUnit: 'tenant', appSetUp: { optAgent: policy } },
        });
      if (parsed.pathname === '/dde/meta/mcp-tools')
        return Response.json({ code: 0, data: { tools: [{}] } });
      assert.equal(parsed.pathname, '/flow/task/userTasks');
      assert.equal(parsed.searchParams.get('userCode'), 'UserD');
      assert.equal(parsed.searchParams.get('applicationId'), 'app');
      assert.equal(parsed.searchParams.get('orderBy'), 'createTime desc,nodeInstId asc');
      const pageNo = Number(parsed.searchParams.get('pageNo'));
      requestedPages.push(pageNo);
      return Response.json({ code: 0, data: pageData(pageNo) });
    },
  });
  return {
    service,
    requestedPages,
    input: {
      applicationId: 'app',
      topUnit: 'tenant',
      userId: 'UserD',
      headers: new Headers(),
      policyDigest: parseRuntimePolicy(policy).digest,
    },
  };
}

const personalTaskRow = (nodeInstId: unknown) => ({
  nodeInstId,
  userCode: 'UserD',
  applicationId: 'app',
  nodeType: 'C',
  flowOptName: 'Review',
});

test('personal task query rejects malformed own active task identifiers instead of reporting a precise count', async () => {
  for (const nodeInstId of [undefined, null, '', '../invalid', 123, 'x'.repeat(129)]) {
    const { service, input } = personalTaskQueryFixture(() => ({
      objList: [personalTaskRow('valid'), personalTaskRow(nodeInstId)],
      pageDesc: { totalRows: 2 },
    }));
    await assert.rejects(service.list(input), { status: 503 });
  }
});

test('personal task query rejects changed or newly missing pagination totals', async () => {
  for (const totals of [
    [100, 101],
    [101, 100],
    [100, undefined],
    [undefined, 100],
  ]) {
    const { service, input, requestedPages } = personalTaskQueryFixture((pageNo) => ({
      objList: Array.from({ length: 50 }, (_, index) => personalTaskRow(`task-${pageNo}-${index}`)),
      pageDesc: { totalRows: totals[pageNo - 1] },
    }));
    await assert.rejects(service.list(input), { status: 503 });
    assert.deepEqual(requestedPages, [1, 2]);
  }
});

test('personal task query counts distinct tasks across coherent declared or undeclared pages', async () => {
  for (const totalRows of [51, undefined]) {
    const { service, input, requestedPages } = personalTaskQueryFixture((pageNo) => ({
      objList:
        pageNo === 1
          ? Array.from({ length: 50 }, (_, index) => personalTaskRow(`task-${index}`))
          : [personalTaskRow('task-0')],
      pageDesc: { totalRows },
    }));
    const summary = await service.list(input);
    assert.deepEqual(requestedPages, [1, 2]);
    assert.equal(summary.summaryComplete, true);
    assert.equal(summary.totalTasks, 50);
    assert.equal(summary.observedTasks, 50);
    assert.deepEqual(summary.byType, [{ type: 'Review', count: 50 }]);
  }
});

test('personal task query stops an already cancelled request before any authorization read', async () => {
  let calls = 0;
  const service = createLocodePersonalTaskQueryService({
    baseUrl: 'https://locode.invalid',
    fetch: async () => {
      calls++;
      throw new Error('Cancelled query must not perform any request');
    },
  });
  const cancellation = new AbortController();
  cancellation.abort();
  await assert.rejects(
    service.list({
      applicationId: 'app',
      topUnit: 'tenant',
      userId: 'UserD',
      headers: new Headers(),
      policyDigest: parseRuntimePolicy(undefined).digest,
      signal: cancellation.signal,
    }),
    { name: 'AbortError' },
  );
  assert.equal(calls, 0);
});

test('personal task cancellation aborts authorization and task reads without dispatching further requests', async () => {
  for (const abortPath of [
    '/app/info/app',
    '/dde/meta/mcp-tools',
    '/sys/auth/modules/app',
    '/flow/task/userTasks',
  ]) {
    const policy = { schemaVersion: 2, enabled: true };
    const cancellation = new AbortController();
    const requests: string[] = [];
    let entered!: () => void;
    const pendingRead = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const service = createLocodePersonalTaskQueryService({
      baseUrl: 'https://locode.invalid',
      fetch: async (url, init) => {
        const path = new URL(String(url)).pathname;
        requests.push(path);
        assert.ok(init?.signal);
        assert.equal(init.signal.aborted, false);
        if (path === abortPath) {
          entered();
          await new Promise<void>((_resolve, reject) => {
            init.signal!.addEventListener('abort', () => reject(init.signal!.reason), {
              once: true,
            });
          });
          throw new Error('Cancelled read must reject');
        }
        if (path === '/app/info/app')
          return Response.json({
            code: 0,
            data: { applicationId: 'app', topUnit: 'tenant', appSetUp: { optAgent: policy } },
          });
        if (path === '/dde/meta/mcp-tools')
          return Response.json({
            code: 0,
            data: { tools: abortPath === '/sys/auth/modules/app' ? [] : [{}] },
          });
        throw new Error(`Unexpected request ${path}`);
      },
    });
    const query = service.list({
      applicationId: 'app',
      topUnit: 'tenant',
      userId: 'UserD',
      headers: new Headers(),
      policyDigest: parseRuntimePolicy(policy).digest,
      signal: cancellation.signal,
    });
    await pendingRead;
    cancellation.abort();
    await assert.rejects(query, { name: 'AbortError' });
    assert.equal(requests.at(-1), abortPath);
    assert.ok(requests.length <= 3);
  }
});

test('personal task query rejects stale policy and reports capped pagination as partial', async () => {
  const initialPolicy = { schemaVersion: 2, enabled: true };
  const staleDigest = parseRuntimePolicy(initialPolicy).digest;
  let currentPolicy = initialPolicy;
  let taskCalls = 0;
  const service = createLocodePersonalTaskQueryService({
    baseUrl: 'https://locode.invalid/apis',
    fetch: async (url) => {
      const parsed = new URL(String(url));
      if (parsed.pathname.endsWith('/app/info/app'))
        return Response.json({
          code: 0,
          data: { applicationId: 'app', topUnit: 'tenant', appSetUp: { optAgent: currentPolicy } },
        });
      if (parsed.pathname.endsWith('/dde/meta/mcp-tools'))
        return Response.json({ code: 0, data: { tools: [{ name: 'authorized' }] } });
      if (parsed.pathname.endsWith('/flow/task/userTasks')) {
        taskCalls++;
        const page = Number(parsed.searchParams.get('pageNo'));
        return Response.json({
          code: 0,
          data: {
            objList: Array.from({ length: 50 }, (_, index) => ({
              nodeInstId: `task-${page}-${index}`,
              userCode: 'UserD',
              applicationId: 'app',
              nodeType: 'C',
              flowName: `流程-${page}-${index}`,
            })),
            pageDesc: { totalRows: 1001 },
          },
        });
      }
      throw new Error(`Unexpected request ${String(url)}`);
    },
  });
  const input = {
    applicationId: 'app',
    topUnit: 'tenant',
    userId: 'UserD',
    headers: new Headers(),
    policyDigest: staleDigest,
  };

  currentPolicy = { schemaVersion: 2, enabled: true, attachments: true };
  await assert.rejects(service.list(input), { status: 409 });
  assert.equal(taskCalls, 0);

  currentPolicy = initialPolicy;
  const summary = await service.list(input);
  assert.equal(taskCalls, 20);
  assert.equal(summary.totalTasks, null);
  assert.equal(summary.observedTasks, 1000);
  assert.equal(summary.summaryComplete, false);
  assert.equal(summary.itemsTruncated, true);
  assert.equal(summary.typeSummaryTruncated, true);
  assert.equal(summary.byType.length, 50);
  assert.equal(summary.tasks.length, 50);
});
