import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseNavigationReferences, resolveRuntimeNavigation } from '../src/runtimeNavigation.ts';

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
