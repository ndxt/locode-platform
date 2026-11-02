import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOCODE_APPLICATION_LIST_TOOL_NAME,
  LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_CONTEXT_GET_TOOL_NAME,
  LOCODE_SKILL_READ_TOOL_NAME,
  LocodeMultiApplicationRuntime,
  createLocodeMultiApplicationRuntimeFromEnv,
} from '../src/index.js';

test('multi-application runtime discovers participating applications across tenants with partial issues', async () => {
  let tenantOneCalls = 0;
  const runtime = new LocodeMultiApplicationRuntime({
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    authToken: 'token-1',
    fetchImpl: async (url) => {
      const parsed = new URL(String(url));
      if (parsed.pathname.endsWith('/sys/auth/userTenants')) {
        return jsonResponse([
          { topUnit: 'tenant-1', tenantName: '租户一' },
          { topUnit: 'tenant-2', tenantName: '租户二' },
          { topUnit: 'system', tenantName: '系统' },
        ]);
      }
      if (
        parsed.pathname.endsWith('/app/info') &&
        parsed.searchParams.get('topUnit') === 'tenant-1'
      ) {
        tenantOneCalls += 1;
        return jsonResponse({
          objList: [
            { applicationId: 'app-b', appName: '应用 B' },
            { applicationId: 'app-a', appName: '应用 A' },
          ],
          pageDesc: { totalRows: 2 },
        });
      }
      if (
        parsed.pathname.endsWith('/app/info') &&
        parsed.searchParams.get('topUnit') === 'tenant-2'
      ) {
        return errorResponse(500, 'tenant unavailable');
      }
      return jsonResponse({});
    },
  });

  const first = await runtime.executeTool(LOCODE_APPLICATION_LIST_TOOL_NAME, {});
  assert.deepEqual(first, {
    applications: [
      { applicationId: 'app-a', appName: '应用 A', topUnit: 'tenant-1', tenantName: '租户一' },
      { applicationId: 'app-b', appName: '应用 B', topUnit: 'tenant-1', tenantName: '租户一' },
    ],
    total: 2,
    issues: [{ topUnit: 'tenant-2', message: 'tenant unavailable' }],
  });
  await runtime.executeTool(LOCODE_APPLICATION_LIST_TOOL_NAME, {});
  assert.equal(tenantOneCalls, 1);
  await runtime.executeTool(LOCODE_APPLICATION_LIST_TOOL_NAME, { refresh: true });
  assert.equal(tenantOneCalls, 2);
});

test('multi-application runtime safely routes concurrent tool calls and annotates results', async () => {
  const requestedPaths: string[] = [];
  const runtime = createTwoApplicationRuntime((path) => requestedPaths.push(path));

  const [appA, appB] = await Promise.all([
    runtime.executeTool(LOCODE_CONTEXT_GET_TOOL_NAME, { applicationId: 'app-a' }),
    runtime.executeTool(LOCODE_CONTEXT_GET_TOOL_NAME, { applicationId: 'app-b' }),
  ]);

  assert.equal((appA as { applicationId?: string }).applicationId, 'app-a');
  assert.equal((appB as { applicationId?: string }).applicationId, 'app-b');
  assert.equal(
    requestedPaths.some((path) => path.endsWith('/app/info/app-a')),
    true,
  );
  assert.equal(
    requestedPaths.some((path) => path.endsWith('/app/info/app-b')),
    true,
  );
  assert.equal(
    requestedPaths.some((path) => path.endsWith('/app/module/list/app-a')),
    true,
  );
  assert.equal(
    requestedPaths.some((path) => path.endsWith('/app/module/list/app-b')),
    true,
  );
});

test('multi-application runtime paginates and de-duplicates participating applications', async () => {
  const requestedPages: string[] = [];
  const runtime = new LocodeMultiApplicationRuntime({
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    authToken: 'token-1',
    fetchImpl: async (url) => {
      const parsed = new URL(String(url));
      if (parsed.pathname.endsWith('/sys/auth/userTenants')) {
        return jsonResponse([{ topUnit: 'tenant-1', tenantName: '租户一' }]);
      }
      if (parsed.pathname.endsWith('/app/info')) {
        const pageNo = parsed.searchParams.get('pageNo') ?? '';
        requestedPages.push(pageNo);
        if (pageNo === '1') {
          return jsonResponse({
            objList: Array.from({ length: 100 }, (_, index) => ({
              applicationId: `app-${index}`,
              appName: `应用 ${index}`,
            })),
            pageDesc: { totalRows: 101 },
          });
        }
        return jsonResponse({
          objList: [
            { applicationId: 'app-100', appName: '应用 100' },
            { applicationId: 'app-0', appName: '应用 0' },
          ],
          pageDesc: { totalRows: 101 },
        });
      }
      return jsonResponse({});
    },
  });

  const result = await runtime.listApplications();
  assert.equal(result.total, 101);
  assert.deepEqual(requestedPages, ['1', '2']);
  assert.equal(
    result.applications.filter((application) => application.applicationId === 'app-0').length,
    1,
  );
});

test('multi-application runtime requires an explicit target without a legacy default', async () => {
  const runtime = createTwoApplicationRuntime();
  await assert.rejects(
    () => runtime.executeTool(LOCODE_CONTEXT_GET_TOOL_NAME, {}),
    /applicationId is required.*application_list/,
  );
});

test('multi-application runtime accepts LOCODE_APPLICATION_ID as a legacy default', async () => {
  const runtime = createTwoApplicationRuntime(undefined, 'app-a');
  const result = await runtime.executeTool(LOCODE_CONTEXT_GET_TOOL_NAME, {});
  assert.equal((result as { applicationId?: string }).applicationId, 'app-a');
});

test('multi-application runtime rejects an application outside the participating directory', async () => {
  const runtime = createTwoApplicationRuntime();
  await assert.rejects(
    () => runtime.executeTool(LOCODE_CONTEXT_GET_TOOL_NAME, { applicationId: 'app-c' }),
    /Application app-c is not in the authenticated user's participating application list/,
  );
});

test('a verified application remains usable when a later directory refresh fails', async () => {
  let applicationDirectoryCalls = 0;
  const runtime = new LocodeMultiApplicationRuntime({
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    authToken: 'token-1',
    applicationCacheTtlMs: 0,
    fetchImpl: async (url) => {
      const parsed = new URL(String(url));
      if (parsed.pathname.endsWith('/sys/auth/userTenants')) {
        return jsonResponse([{ topUnit: 'tenant-1', tenantName: '租户一' }]);
      }
      if (parsed.pathname.endsWith('/app/info') && parsed.searchParams.has('topUnit')) {
        applicationDirectoryCalls += 1;
        return applicationDirectoryCalls === 1
          ? jsonResponse({
              objList: [{ applicationId: 'app-a', appName: '应用 A', topUnit: 'tenant-1' }],
              pageDesc: { totalRows: 1 },
            })
          : errorResponse(503, 'directory unavailable');
      }
      if (parsed.pathname.endsWith('/app/info/app-a')) {
        return jsonResponse({
          applicationId: 'app-a',
          appName: '应用 A',
          topUnit: 'tenant-1',
        });
      }
      if (parsed.pathname.endsWith('/app/module/list/app-a')) return jsonResponse([]);
      if (parsed.pathname.endsWith('/app/workspace/app-a/snapshot')) {
        return jsonResponse({
          mode: 'v2',
          generation: '7',
          revision: '0',
          fileTree: {
            version: 1,
            applicationId: 'app-a',
            updatedAt: '',
            nodes: [],
            tombstones: [],
          },
        });
      }
      return jsonResponse({});
    },
  });

  await runtime.executeTool(LOCODE_CONTEXT_GET_TOOL_NAME, { applicationId: 'app-a' });
  const result = await runtime.executeTool(LOCODE_CONTEXT_GET_TOOL_NAME, {
    applicationId: 'app-a',
  });

  assert.equal((result as { applicationId?: string }).applicationId, 'app-a');
  assert.equal(applicationDirectoryCalls, 3);
});

test('multi-application environment factory no longer requires LOCODE_APPLICATION_ID', () => {
  assert.doesNotThrow(() =>
    createLocodeMultiApplicationRuntimeFromEnv({
      LOCODE_BASE_URL: 'https://locode.example',
      LOCODE_API_PREFIX: '/apis/locode',
      LOCODE_AUTH_TOKEN: 'token-1',
    }),
  );
});

test('multi-application environment factory accepts bearer mode and rejects invalid mode', () => {
  assert.doesNotThrow(() =>
    createLocodeMultiApplicationRuntimeFromEnv({
      LOCODE_BASE_URL: 'https://locode.example',
      LOCODE_AUTH_MODE: 'bearer',
      LOCODE_AUTH_TOKEN: 'loc_pat_secret',
    }),
  );
  assert.throws(
    () =>
      createLocodeMultiApplicationRuntimeFromEnv({
        LOCODE_AUTH_MODE: 'automatic',
        LOCODE_AUTH_TOKEN: 'token-1',
      }),
    /LOCODE_AUTH_MODE/,
  );
});

test('stage ownership rejects a commit routed to another application', async () => {
  const runtime = createTwoApplicationRuntime();
  for (const name of ['locode', 'locode-page', 'locode-page-theme']) {
    await runtime.executeTool(LOCODE_SKILL_READ_TOOL_NAME, { name });
  }
  const staged = (await runtime.executeTool(LOCODE_ARTIFACT_STAGE_TOOL_NAME, {
    applicationId: 'app-a',
    artifacts: [
      {
        docType: 'page',
        fileId: 'page-1',
        name: '页面一',
        content: { body: { id: 'root', component: 'Container', children: [] } },
      },
    ],
  })) as { applicationId?: string; stageId?: string };

  assert.equal(staged.applicationId, 'app-a');
  assert.ok(staged.stageId);
  const stagedForAppB = (await runtime.executeTool(LOCODE_ARTIFACT_STAGE_TOOL_NAME, {
    applicationId: 'app-b',
    artifacts: [
      {
        docType: 'page',
        fileId: 'page-2',
        name: '页面二',
        content: { body: { id: 'root', component: 'Container', children: [] } },
      },
    ],
  })) as { applicationId?: string; stageId?: string };
  assert.equal(stagedForAppB.applicationId, 'app-b');
  assert.ok(stagedForAppB.stageId);
  assert.notEqual(stagedForAppB.stageId, staged.stageId);
  await assert.rejects(
    () =>
      runtime.executeTool(LOCODE_ARTIFACT_COMMIT_TOOL_NAME, {
        applicationId: 'app-b',
        stageId: staged.stageId,
      }),
    /belongs to application app-a, not app-b/,
  );
});

test('connection heartbeat reports all applications in one batch and activity remains targeted', async () => {
  const statusBodies: Array<Record<string, unknown>> = [];
  const statusHeaders: Headers[] = [];
  const runtime = createTwoApplicationRuntime(undefined, undefined, statusBodies, statusHeaders);

  await runtime.executeTool(LOCODE_APPLICATION_LIST_TOOL_NAME, { refresh: true });
  await runtime.recordConnectionHeartbeat();
  await runtime.executeTool(LOCODE_CONTEXT_GET_TOOL_NAME, { applicationId: 'app-b' });

  assert.deepEqual(statusBodies[0]?.applicationIds, ['app-a', 'app-b']);
  assert.equal(statusBodies[0]?.active, false);
  assert.deepEqual(statusBodies[1]?.applicationIds, ['app-a', 'app-b']);
  const activity = statusBodies.find(
    (body) => body.applicationId === 'app-b' && body.active === true,
  );
  assert.equal(activity?.lastToolName, 'context_get');
  assert.ok(statusHeaders.length > 0);
  assert.equal(
    statusHeaders.every((headers) => !headers.has('Authorization')),
    true,
  );
  assert.equal(
    statusHeaders.every((headers) => !headers.has('x-auth-token')),
    true,
  );
  assert.equal(
    statusBodies.some((body) => JSON.stringify(body).includes('loc_pat_status.secret')),
    false,
  );
});

function createTwoApplicationRuntime(
  onBackendPath?: ((path: string) => void) | undefined,
  defaultApplicationId?: string | undefined,
  statusBodies?: Array<Record<string, unknown>> | undefined,
  statusHeaders?: Headers[] | undefined,
  stallStatus = false,
): LocodeMultiApplicationRuntime {
  return new LocodeMultiApplicationRuntime({
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    ...(statusHeaders
      ? { auth: { kind: 'bearer' as const, token: 'loc_pat_status.secret' } }
      : { authToken: 'token-1' }),
    ...(defaultApplicationId ? { defaultApplicationId } : {}),
    ...(statusBodies ? { mcpStatusUrl: 'https://status.example/api/agent/mcp/status' } : {}),
    mcpStatusScope: 'scope-user',
    fetchImpl: async (url, init) => {
      const parsed = new URL(String(url));
      if (parsed.hostname === 'status.example') {
        if (stallStatus)
          return new Promise<Response>((_resolve, reject) => {
            assert.ok(init?.signal);
            init.signal.addEventListener('abort', () => reject(init.signal?.reason), {
              once: true,
            });
          });
        statusHeaders?.push(new Headers(init?.headers));
        statusBodies?.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      onBackendPath?.(parsed.pathname);
      const workspaceMatch = parsed.pathname.match(/\/app\/workspace\/(app-[ab])\/snapshot$/);
      if (workspaceMatch)
        return jsonResponse({
          mode: 'v2',
          generation: '7',
          revision: '0',
          fileTree: { version: 1, applicationId: workspaceMatch[1], nodes: [], tombstones: [] },
        });
      if (parsed.pathname.endsWith('/sys/auth/userTenants')) {
        return jsonResponse([{ topUnit: 'tenant-1', tenantName: '租户一' }]);
      }
      if (parsed.pathname.endsWith('/app/info') && parsed.searchParams.has('topUnit')) {
        return jsonResponse({
          objList: [
            { applicationId: 'app-a', appName: '应用 A', topUnit: 'tenant-1' },
            { applicationId: 'app-b', appName: '应用 B', topUnit: 'tenant-1' },
          ],
          pageDesc: { totalRows: 2 },
        });
      }
      const applicationMatch = parsed.pathname.match(/\/app\/info\/(app-[ab])$/);
      if (applicationMatch) {
        return jsonResponse({
          applicationId: applicationMatch[1],
          appName: applicationMatch[1] === 'app-a' ? '应用 A' : '应用 B',
          topUnit: 'tenant-1',
        });
      }
      if (/\/app\/module\/list\/app-[ab]$/.test(parsed.pathname)) return jsonResponse([]);
      if (/\/app\/module\/tableDesign\/app-[ab]-documents$/.test(parsed.pathname)) {
        return jsonResponse({});
      }
      return jsonResponse({});
    },
  });
}

function jsonResponse(data: unknown): Response {
  const fixtureEnvelope = data as { data?: Record<string, unknown> };
  const fixtureData = fixtureEnvelope?.data ?? (data as Record<string, unknown>);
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
  return new Response(JSON.stringify({ code: 0, data }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function errorResponse(status: number, message: string): Response {
  return new Response(JSON.stringify({ message }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test(
  'stalled status endpoint cannot block application discovery or context reads',
  { timeout: 8000 },
  async () => {
    const keepAlive = setTimeout(() => {}, 8000);
    try {
      const runtime = createTwoApplicationRuntime(undefined, undefined, [], undefined, true);
      const apps = await runtime.listApplications(true);
      assert.equal(apps.applications.length, 2);
      const context = await runtime.executeTool(LOCODE_CONTEXT_GET_TOOL_NAME, {
        applicationId: 'app-a',
      });
      assert.equal((context as { applicationId: string }).applicationId, 'app-a');
    } finally {
      clearTimeout(keepAlive);
    }
  },
);
