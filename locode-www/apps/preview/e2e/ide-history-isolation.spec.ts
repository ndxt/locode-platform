import { expect as playwrightExpect, test, type BrowserContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const expect = playwrightExpect.configure({ timeout: 35_000 });

const applications = [
  { applicationId: 'app-a', appName: 'Atlas', topUnit: 'tenant-east', tenantName: 'East' },
  { applicationId: 'app-b', appName: 'Boreal', topUnit: 'tenant-west', tenantName: 'West' },
  { applicationId: 'app-c', appName: 'Cedar', topUnit: 'tenant-east', tenantName: 'East' },
];
const fileId = 'same-gateway';
const appAProjectIdentity = '0123456789ABCDEFGHIJKL';
const minimalFlow = JSON.parse(
  readFileSync(
    new URL(
      '../../../../locode-platform-core/src/test/resources/flows/tc001_minimal.json',
      import.meta.url,
    ),
    'utf8',
  ),
);

async function mockBackend(context: BrowserContext) {
  let account = 'user-u';
  let accessible = applications;
  await context.route('**/api/agent/**', (route) => route.abort());
  await context.routeWebSocket('**/api/agent/**', (socket) => socket.close());
  await context.route('**/apis/locode/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.split('/apis/locode')[1];
    const respond = (data: unknown) => route.fulfill({ json: { code: 0, data } });
    if (path === '/sys/auth/currentUser') return respond({ userCode: account, userName: account });
    if (path === '/sys/auth/loginInfo') return respond({ accessToken: 'fixture-' + account });
    if (path === '/sys/auth/userTenants') {
      return respond([
        { topUnit: 'tenant-east', tenantName: 'East' },
        { topUnit: 'tenant-west', tenantName: 'West' },
      ]);
    }
    if (path === '/sys/person/appSet/locode') return respond({ topUnit: 'tenant-east' });
    if (path === '/app/info') {
      return respond({
        objList: accessible.filter((app) => app.topUnit === url.searchParams.get('topUnit')),
      });
    }
    if (path.startsWith('/app/info/')) {
      const app = accessible.find((item) => item.applicationId === path.split('/').pop());
      if (app?.applicationId === 'app-a')
        return respond({ ...app, projectIdentity: appAProjectIdentity });
      return app ? respond(app) : route.fulfill({ status: 403, json: { code: 403 } });
    }
    if (path === '/app/git/app-a/object-history')
      return respond({ kind: 'api', sourceId: fileId, commits: [] });
    const workspace = path.match(/^\/app\/workspace\/([^/]+)\/(.+)$/);
    if (workspace) {
      const applicationId = workspace[1];
      const node = {
        id: fileId,
        remoteId: fileId,
        type: 'file',
        docType: 'api',
        apiTaskType: 'P',
        name: 'History probe',
        parentId: null,
        createdAt: 1,
        updatedAt: 1,
        nodeRevision: '1',
        contentRevision: '1',
      };
      const version = {
        applicationId,
        mode: 'v2',
        revision: '1',
        generation: '1',
        projectRevision: '1',
        minRetainedRevision: '1',
      };
      if (workspace[2] === 'snapshot')
        return respond({
          ...version,
          fileTree: { applicationId, version: 1, nodes: [node], tombstones: [] },
          workspaceSync: { protocolVersion: 2, ...version },
        });
      if (workspace[2] === 'changes') return respond({ ...version, changes: [] });
      if (workspace[2] === 'contents:batch')
        return respond({
          ...version,
          items: [
            {
              ...node,
              nodeId: fileId,
              status: 'ok',
              draft: {
                optApiId: fileId,
                optName: 'History probe',
                taskType: 'P',
                routeUrl: '/probe',
                requestBodyType: 'obj',
                dataOptDescJson: minimalFlow,
              },
            },
          ],
        });
    }
    return respond([]);
  });
  return {
    revoke(appId: string) {
      accessible = accessible.filter((app) => app.applicationId !== appId);
    },
    async switchAccount(page: Page, next: string) {
      account = next;
      // A second tab completes a synthetic login. The other pages receive a native storage event.
      await page.evaluate((userCode) => {
        localStorage.setItem(
          'locode2_store',
          JSON.stringify({ user: { userCode }, accessToken: 'fixture-' + userCode }),
        );
      }, next);
      await page.reload({ waitUntil: 'domcontentloaded' });
    },
  };
}

test.setTimeout(240_000);

test('recent projects follow each tenant catalogue and the active browser account', async ({
  page,
  context,
}) => {
  const server = await mockBackend(context);
  const west = await context.newPage();
  const retainedEditor = await context.newPage();
  await Promise.all([
    page.goto('/ide?id=app-a&token=fixture-user-u', { waitUntil: 'domcontentloaded' }),
    west.goto('/ide?id=app-b&token=fixture-user-u', { waitUntil: 'domcontentloaded' }),
    retainedEditor.goto('/ide?id=app-a&token=fixture-user-u', { waitUntil: 'domcontentloaded' }),
  ]);
  await expect(page.getByText('Atlas', { exact: true }).first()).toBeVisible({ timeout: 60_000 });
  await expect(west.getByText('Boreal', { exact: true }).first()).toBeVisible({ timeout: 60_000 });
  await expect(retainedEditor.getByText('user-u', { exact: true })).toBeVisible();
  await Promise.all([page.goto('/ide'), west.goto('/ide')]);
  const recent = (p: Page) =>
    p.getByText('最近项目', { exact: true }).locator('xpath=following-sibling::*[1]');
  await expect(recent(page)).toContainText('Atlas');
  await expect(recent(page)).not.toContainText('Cedar');
  await west.getByRole('combobox').selectOption('tenant-west');
  await expect(recent(west)).toContainText('Boreal');
  await expect(recent(west)).not.toContainText('Atlas');
  await expect(recent(page)).not.toContainText('Boreal');
  await server.switchAccount(west, 'user-v');
  // A's open editor revalidates by itself. That revalidation is not a visit by the next account.
  await expect(retainedEditor.getByText('user-v', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Atlas|Boreal/ }).first()).toBeVisible({
    timeout: 35_000,
  });
  await expect(west.getByRole('button', { name: /Atlas|Boreal/ }).first()).toBeVisible({
    timeout: 35_000,
  });
  await expect(recent(page)).toHaveText('暂无最近项目');
  await expect(recent(west)).toHaveText('暂无最近项目');
  await server.switchAccount(west, 'user-u');
  await page.getByRole('combobox').selectOption('tenant-east');
  await expect(recent(page)).toContainText('Atlas');
  server.revoke('app-a');
  await page.reload();
  await expect(page.getByRole('button', { name: /Cedar/ })).toBeVisible();
  await expect(recent(page)).toHaveText('暂无最近项目');
});

const openDebug = async (page: Page, applicationId: string, initialLogin = false) => {
  const params = new URLSearchParams({ id: applicationId });
  if (initialLogin) params.set('token', 'fixture-user-u');
  await page.goto('/ide?' + params, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-node-id="' + fileId + '"]').dblclick({ timeout: 65_000 });
  if (!(await page.getByTestId('host-bottom-panel').isVisible())) {
    await page.getByRole('button', { name: '切换控制台', exact: true }).click();
  }
  await page.getByRole('tab', { name: /^调试/ }).click();
  await expect(page.getByLabel('调试历史').first()).toBeVisible();
};

test('an unsaved Gateway edit returns only when its owner reopens the application', async ({
  page,
  context,
}) => {
  const server = await mockBackend(context);
  await page.goto('/ide?id=app-a&token=fixture-user-u', { waitUntil: 'domcontentloaded' });
  const openFile = () =>
    page.locator('[data-node-id="' + fileId + '"]').dblclick({ timeout: 65_000 });
  await openFile();
  const routeInput = page.getByRole('textbox', { name: 'routeUrl', exact: true });
  await expect(routeInput).toHaveValue('/probe');
  await routeInput.fill('/draft-from-user-u');
  await routeInput.press('Tab');
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('shenbi-workspace-persistence');
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        try {
          const records = await new Promise<unknown[]>((resolve, reject) => {
            const request = db.transaction('records').objectStore('records').getAll();
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          });
          return records.some((item) => JSON.stringify(item).includes('/draft-from-user-u'));
        } finally {
          db.close();
        }
      }),
    )
    .toBe(true);
  await server.switchAccount(page, 'user-v');
  await openFile();
  await expect(routeInput).toHaveValue('/probe');
  await server.switchAccount(page, 'user-u');
  await expect(routeInput).toHaveValue('/draft-from-user-u');
});

test('gateway input history stays with its application and user across open tabs', async ({
  context,
  page,
}) => {
  const server = await mockBackend(context);
  const west = await context.newPage();
  await Promise.all([openDebug(page, 'app-a', true), openDebug(west, 'app-b', true)]);
  const history = (p: Page) => p.getByLabel('调试历史').first().locator('option');
  const panel = page.getByTestId('host-bottom-panel');
  await page.bringToFront();
  for (const [label, value] of [
    ['请求体 JSON', { customer: 'private-fixture-body' }],
    ['请求头', { Authorization: 'private-fixture-auth' }],
    ['Cookies', { session: 'private-fixture-cookie' }],
    ['查询参数', { pageSize: 37, q: 'private-fixture-query' }],
  ] as const) {
    await panel.getByRole('button', { name: label, exact: true }).click();
    await panel.getByTitle('JSON 输入').click();
    await panel.getByRole('textbox', { name: label, exact: true }).fill(JSON.stringify(value));
  }
  await page.getByRole('button', { name: '保存历史', exact: true }).first().click();
  await expect(history(page)).toHaveCount(2);
  const savedPrivateInput = await page.evaluate(() =>
    Object.values(localStorage).some((value) => value.includes('private-fixture-')),
  );
  expect(savedPrivateInput).toBe(false);
  await west.bringToFront();
  await openDebug(west, 'app-b');
  await expect(history(west)).toHaveCount(1);
  await openDebug(west, 'app-c');
  await expect(history(west)).toHaveCount(1);
  await openDebug(west, 'app-a');
  await expect(history(west)).toHaveCount(2);
  await west.getByLabel('调试历史').first().selectOption({ index: 1 });
  const restored = west.getByTestId('host-bottom-panel');
  await restored.getByRole('button', { name: '查询参数', exact: true }).click();
  await restored.getByTitle('JSON 输入').click();
  await expect(restored.getByRole('textbox', { name: '查询参数' })).toHaveValue(/"pageSize":\s*37/);
  await server.switchAccount(west, 'user-v');
  await openDebug(west, 'app-a');
  await expect(history(west)).toHaveCount(1);
  // The old editor reacts to the other tab's login without a manual refresh.
  await expect(page.getByText('user-v', { exact: true })).toBeVisible();
  await expect(page.getByLabel('调试历史').first().locator('option:not([value=""])')).toHaveCount(
    0,
  );
  await server.switchAccount(west, 'user-u');
  await openDebug(west, 'app-a');
  await expect(history(west)).toHaveCount(2);
});

test('Figma import discards the old shared token and forgets the current input when closed', async ({
  page,
  context,
}) => {
  await mockBackend(context);
  await page.addInitScript(() => {
    localStorage.setItem('shenbi:preview:figma-token', 'previous-fixture-token');
  });
  await page.goto('/ide?id=app-a&token=fixture-user-u', { waitUntil: 'domcontentloaded' });
  await page.locator('[data-node-id="' + fileId + '"]').dblclick({ timeout: 65_000 });
  const open = page.getByRole('button', { name: '导入 Figma' });
  const dialog = page.getByRole('dialog', { name: '导入 Figma' });
  const token = dialog.getByPlaceholder('Figma Personal Access Token');
  await open.click();
  await expect(token).toHaveValue('');
  expect(await page.evaluate(() => localStorage.getItem('shenbi:preview:figma-token'))).toBeNull();
  await token.fill('unsent-fixture-token');
  await dialog.getByRole('button', { name: /取\s*消/ }).click();
  await expect(dialog).toBeHidden();
  await open.click();
  await expect(token).toHaveValue('');
  await expect(dialog.getByRole('checkbox')).toHaveCount(0);
});

test('the file version panel offers a pending retry only to its original account', async ({
  page,
  context,
  baseURL,
}) => {
  const server = await mockBackend(context);
  await page.goto('/ide?id=app-a&token=fixture-user-u', { waitUntil: 'domcontentloaded' });
  const trackingKey =
    'locode:project-version:' +
    JSON.stringify([
      new URL('/apis/locode', baseURL).href,
      'tenant-east',
      'user-u',
      'app-a',
      appAProjectIdentity,
      fileId,
    ]);
  await page.evaluate(
    ({ key, id }) =>
      localStorage.setItem(
        key,
        JSON.stringify({
          trackingKey: key,
          sourceId: id,
          kind: 'api',
          idempotencyKey: 'pending-operation',
          expectedGeneration: '1',
        }),
      ),
    { key: trackingKey, id: fileId },
  );
  const openVersions = async () => {
    await page.locator('[data-node-id="' + fileId + '"]').dblclick({ timeout: 65_000 });
    if (!(await page.getByTestId('host-bottom-panel').isVisible()))
      await page.getByRole('button', { name: '切换控制台', exact: true }).click();
    await page.getByRole('tab', { name: '版本管理' }).click();
  };
  const retry = page.getByRole('button', { name: '核对并重试创建版本' });
  await openVersions();
  await expect(retry).toBeVisible();
  await server.switchAccount(page, 'user-v');
  await openVersions();
  await expect(page.getByRole('button', { name: '创建版本', exact: true })).toBeEnabled();
  await expect(retry).toHaveCount(0);
  await server.switchAccount(page, 'user-u');
  await openVersions();
  await expect(retry).toBeVisible();
});
