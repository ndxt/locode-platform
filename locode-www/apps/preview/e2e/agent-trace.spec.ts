import { expect, test, type Page, type Route } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import JSZip from '../../../vendor/claude-lib/packages/web/node_modules/jszip/lib/index.js';

const APPLICATION_ID = 'e2e-agent-trace';
const TOP_UNIT = 'e2e-tenant';
const PARTIAL_ANSWER = '这是模型断流前已经返回的部分回答。';

test('模型断流后本人可以导出 Trace，换账号后只显示各自的记录', async ({ page }) => {
  test.setTimeout(150_000);
  let account = 'developer';
  await installLocodeApiMocks(page, () => account);
  await installAgentApiMocks(page);

  const openIde = () =>
    page.goto(`/ide?id=${APPLICATION_ID}&topUnit=${TOP_UNIT}&token=fixture-${account}`);
  await openIde();

  const agentPanel = page.locator('.locode-agent-panel');
  await expect(agentPanel).toBeVisible({ timeout: 30_000 });

  const composer = agentPanel.getByPlaceholder('消息 ShenBi Max...');
  await expect(composer).toBeEnabled({ timeout: 30_000 });
  await composer.fill('请触发一次缺少协议终止事件的本地模型回答');
  const sendButton = agentPanel.getByRole('button', { name: '发送消息' });
  await expect(sendButton).toBeEnabled();
  await sendButton.click();

  await expect(agentPanel.getByText(PARTIAL_ANSWER, { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  const incompleteCard = agentPanel.locator('.result-card', { hasText: '不完整回答' });
  await expect(incompleteCard).toBeVisible({ timeout: 30_000 });
  await expect(incompleteCard).toContainText('Trace:');
  await expect(agentPanel.getByText('MODEL_STREAM_INCOMPLETE', { exact: true })).toBeVisible();

  const openDebug = page
    .locator('[data-auxiliary-panel-header-actions]')
    .getByRole('button', { name: '打开 Agent 调试', exact: true });
  await openDebug.click();
  const debugDrawer = agentPanel.getByRole('dialog', { name: 'Agent 调试' });
  await expect(debugDrawer).toBeVisible();
  await expect(debugDrawer.getByText(/^追踪：/)).toContainText('trace_');
  await expect(debugDrawer).toContainText('MODEL_STREAM_INCOMPLETE');

  const downloadPromise = page.waitForEvent('download');
  await debugDrawer.getByRole('button', { name: '导出 Trace' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^agent-trace-.+\.zip$/);

  const downloadPath = await download.path();
  expect(downloadPath).toBeTruthy();
  const archive = await readFile(downloadPath!);
  const zip = await JSZip.loadAsync(archive);
  for (const entry of [
    'manifest.json',
    'runs.json',
    'client-events.ndjson',
    'server-events.ndjson',
    'ai-requests.json',
    'session.json',
  ]) {
    expect(zip.file(entry), `${entry} should be present in the exported Trace`).not.toBeNull();
  }
  const manifest = JSON.parse(await zip.file('manifest.json')!.async('string')) as {
    traceId: string;
  };
  const clientEvents = await zip.file('client-events.ndjson')!.async('string');
  expect(manifest.traceId).toMatch(/^trace_/);
  expect(clientEvents).toContain(manifest.traceId);
  expect(clientEvents).toContain('MODEL_STREAM_INCOMPLETE');

  account = 'second-developer';
  await openIde();
  await expect(page.getByText(account, { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect(composer).toBeEnabled();
  await openDebug.click();
  await expect(debugDrawer.getByText(/^追踪：/)).toContainText('尚未开始');
  await expect(debugDrawer.getByRole('button', { name: '导出 Trace' })).toBeDisabled();
  await expect(debugDrawer).not.toContainText(manifest.traceId);

  account = 'developer';
  await openIde();
  await expect(composer).toBeEnabled({ timeout: 30_000 });
  await openDebug.click();
  await expect(debugDrawer.getByText(/^追踪：/)).toContainText(manifest.traceId);
  await expect(debugDrawer.getByRole('button', { name: '导出 Trace' })).toBeEnabled();
  page.once('dialog', (dialog) => dialog.accept());
  await debugDrawer.getByRole('button', { name: '清理', exact: true }).click();
  await expect(debugDrawer.getByText(/^追踪：/)).toContainText('尚未开始');
  await expect(debugDrawer.getByRole('button', { name: '导出 Trace' })).toBeDisabled();
});

test('a second IDE tab recovers only the resumed session after its running tab closes', async ({
  page,
  context,
}) => {
  test.setTimeout(210_000);
  const second = await context.newPage();
  const ide = `/ide?id=${APPLICATION_ID}&topUnit=${TOP_UNIT}`;
  const selectionKey =
    'locode.agent.currentSession:' +
    encodeURIComponent(JSON.stringify(['developer', APPLICATION_ID, 'claude']));
  for (const tab of [page, second]) {
    await installLocodeApiMocks(tab);
    await installAgentApiMocks(tab);
  }
  // Hold a real send in the first tab while the second host starts. No live model is used.
  let modelStarted!: () => void;
  const running = new Promise<void>((resolve) => {
    modelStarted = resolve;
  });
  await page.route('**/api/agent/model/stream', () => {
    modelStarted();
  });
  await page.goto(ide + '&token=fixture-developer', { waitUntil: 'domcontentloaded' });
  const composer = page.getByPlaceholder('消息 ShenBi Max...');
  await expect(composer).toBeEnabled({ timeout: 60_000 });
  await composer.fill('Hold this session open for another browser tab');
  await page.getByRole('button', { name: '发送消息' }).click();
  await running;
  const sessionId = await page.evaluate((key) => sessionStorage.getItem(key), selectionKey);
  expect(sessionId).toBeTruthy();
  const runningSession = () =>
    page.evaluate(
      async (id) =>
        (await navigator.locks.query()).held?.some((lock) => lock.name?.endsWith('-' + id)),
      sessionId,
    );
  expect(await runningSession()).toBe(true);
  const probe = { applicationId: APPLICATION_ID, sessionId: sessionId! };
  await page.evaluate(probeSubagentRuns, { ...probe, seed: true });
  await second.addInitScript(
    ({ key, id }) => {
      sessionStorage.setItem(key, id);
    },
    { key: selectionKey, id: sessionId! },
  );
  await second.goto(ide, { waitUntil: 'domcontentloaded' });
  await expect(second.getByPlaceholder('消息 ShenBi Max...')).toBeEnabled({ timeout: 60_000 });
  expect(await runningSession()).toBe(true);
  const readStates = () => second.evaluate(probeSubagentRuns, { ...probe, seed: false });
  expect(await readStates()).toEqual(['running', 'running']);
  await page.close();
  await second.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(readStates, { timeout: 60_000 }).toEqual(['interrupted', 'running']);
});

async function probeSubagentRuns({
  applicationId,
  sessionId,
  seed,
}: {
  applicationId: string;
  sessionId: string;
  seed: boolean;
}) {
  const result = <T>(request: IDBRequest<T>) =>
    new Promise<T>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  const db = await result(indexedDB.open('claude-code-agent-locode-' + applicationId));
  try {
    const tx = db.transaction('subagentRuns', seed ? 'readwrite' : 'readonly');
    const store = tx.objectStore('subagentRuns');
    const entries = [sessionId, 'separate-session'];
    if (seed) {
      for (const id of entries) {
        store.put({
          id: 'fixture-' + id,
          runId: 'fixture-' + id,
          rootRunId: 'root-' + id,
          projectId: applicationId,
          sessionId: id,
          rootSessionId: id,
          state: 'running',
          engineId: 'claude',
          agentType: 'verify',
          displayName: 'Probe',
          description: 'Session recovery probe',
          createdAt: new Date(0).toISOString(),
          updatedAt: new Date(0).toISOString(),
        });
      }
    }
    return await Promise.all(
      entries.map(async (id) => (await result(store.get('fixture-' + id))).state),
    );
  } finally {
    db.close();
  }
}

async function installLocodeApiMocks(
  page: Page,
  currentAccount = () => 'developer',
): Promise<void> {
  await page.route('**/apis/locode/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/apis/locode', '');
    if (path === '/sys/auth/currentUser') {
      await json(route, { userCode: currentAccount(), userName: currentAccount() });
      return;
    }
    if (path === '/sys/auth/loginInfo') {
      await json(route, { accessToken: 'fixture-' + currentAccount() });
      return;
    }
    if (path === `/app/info/${APPLICATION_ID}`) {
      await json(route, {
        applicationId: APPLICATION_ID,
        appName: 'Agent Trace E2E',
        topUnit: TOP_UNIT,
        tenantName: 'E2E Tenant',
      });
      return;
    }
    if (path === '/sys/person/appSet/locode') {
      await json(route, { topUnit: TOP_UNIT });
      return;
    }
    if (path === '/sys/auth/userTenants') {
      await json(route, [{ topUnit: TOP_UNIT, tenantName: 'E2E Tenant' }]);
      return;
    }
    if (path === `/sys/auth/userPower/${TOP_UNIT}`) {
      await json(route, {
        userGroupRoles: {
          [TOP_UNIT]: { roleCode: 'tenantAdmin', roleName: '租户管理员' },
        },
      });
      return;
    }
    if (path === '/app/info') {
      await json(route, {
        objList: [
          {
            applicationId: APPLICATION_ID,
            appName: 'Agent Trace E2E',
            topUnit: TOP_UNIT,
            tenantName: 'E2E Tenant',
          },
        ],
      });
      return;
    }
    if (path === `/app/module/list/${APPLICATION_ID}`) {
      await json(route, [module('business-common', '通用业务模块')]);
      return;
    }
    if (path === `/app/workspace/${APPLICATION_ID}/snapshot`) {
      await json(route, emptyWorkspaceSnapshot());
      return;
    }

    // Unrelated shell diagnostics are not part of this scenario. Returning an
    // empty payload keeps the test hermetic while still exercising the real VFS,
    // Agent runtime, IndexedDB trace recorder, and UI.
    await json(route, {});
  });
}

async function installAgentApiMocks(page: Page): Promise<void> {
  await page.route('**/api/agent-traces/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/config')) {
      await json(route, {
        enabled: true,
        apiEnabled: true,
        enforceMaxLevel: true,
        level: 'metadata',
        maxLevel: 'detailed',
        ingest: { maxEvents: 100, maxBytes: 1024 * 1024 },
      });
      return;
    }
    if (url.pathname.endsWith('/events')) {
      await json(route, { accepted: true });
      return;
    }
    if (url.pathname.endsWith('/export')) {
      await route.fulfill({ status: 404, body: '' });
      return;
    }
    await json(route, {});
  });

  await page.route('**/api/agent/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/model/options')) {
      await json(route, {
        defaultProvider: 'openai',
        defaultModel: 'local-e2e-model',
        providers: [
          {
            provider: 'openai',
            models: ['local-e2e-model'],
            defaultModel: 'local-e2e-model',
            contextWindowTokens: 200_000,
          },
        ],
      });
      return;
    }
    if (url.pathname.endsWith('/model/stream')) {
      await route.fulfill({
        status: 200,
        headers: {
          'content-type': 'application/x-ndjson; charset=utf-8',
          'x-request-id': 'e2e-provider-request',
        },
        body: `${JSON.stringify({ type: 'text_delta', text: PARTIAL_ANSWER })}\n`,
      });
      return;
    }
    if (url.pathname.endsWith('/skills')) {
      await json(route, { skills: [] });
      return;
    }
    if (url.pathname.endsWith('/mcp/resources')) {
      await json(route, { resources: [] });
      return;
    }
    if (url.pathname.endsWith('/mcp/skills')) {
      await json(route, { skills: [] });
      return;
    }
    if (url.pathname.endsWith('/skill-resources')) {
      await json(route, { resources: [] });
      return;
    }
    if (url.pathname.endsWith('/instructions')) {
      await json(route, { instructions: [] });
      return;
    }
    if (url.pathname.endsWith('/session/title')) {
      await json(route, { title: 'E2E incomplete stream' });
      return;
    }
    if (url.pathname.endsWith('/health')) {
      await route.fulfill({ status: 503, body: '' });
      return;
    }
    await json(route, {});
  });
}

function module(moduleId: string, moduleName: string) {
  return {
    moduleId,
    applicationId: APPLICATION_ID,
    moduleName,
    moduleType: 'C',
    topUnit: TOP_UNIT,
  };
}

function emptyWorkspaceSnapshot() {
  const fileTree = {
    version: 1,
    applicationId: APPLICATION_ID,
    updatedAt: new Date(0).toISOString(),
    nodes: [],
    tombstones: [],
  };
  return {
    applicationId: APPLICATION_ID,
    mode: 'v2',
    revision: '0',
    minRetainedRevision: '0',
    fileTree,
    workspaceSync: {
      protocolVersion: 2,
      mode: 'v2',
      revision: '0',
      minRetainedRevision: '0',
      changes: [],
    },
  };
}

async function json(route: Route, body: unknown): Promise<void> {
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}
