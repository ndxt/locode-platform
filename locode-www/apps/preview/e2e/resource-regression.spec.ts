import { expect, test } from '@playwright/test';

test.setTimeout(120_000);
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => console.error(error.message));
});

test('real browser: creating and unlinking carry the original project generation', async ({
  page,
}) => {
  const writes: Array<{ method: string; generation: string | undefined }> = [];
  let created = false;
  let unlinked = false;
  await page.route('**/__resource_test_api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/__resource_test_api', '');
    const resource = (id: string) => ({
      serviceId: id,
      serviceName: id,
      serviceType: 'D',
      serviceUrl: `jdbc:h2:mem:${id}`,
    });
    let data: unknown = [];
    if (request.method() !== 'GET')
      writes.push({
        method: request.method(),
        generation: request.headers()['x-project-generation'],
      });
    if (path === '/app/info/resources/services/app')
      data = [
        ...(unlinked ? [] : [resource('external')]),
        ...(created ? [resource('app:H2')] : []),
      ];
    if (path === '/res/service/createH2/app') {
      created = true;
      data = 'app:H2';
    }
    if (request.method() === 'DELETE') unlinked = true;
    await route.fulfill({ json: { code: 0, data } });
  });
  await page.goto('/resource-regression.html', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('external', { exact: true })).toBeVisible({ timeout: 60_000 });
  await page.getByLabel('添加本地文件数据库', { exact: true }).click();
  await page.getByRole('button', { name: '确认创建', exact: true }).click();
  await expect(page.getByText('app:H2', { exact: true })).toBeVisible();
  await page.getByLabel('解除资源关联', { exact: true }).click();
  await page.getByRole('button', { name: /^解\s*除$/ }).click();
  await expect(page.getByText('external', { exact: true })).toHaveCount(0);
  expect(writes).toEqual([
    { method: 'POST', generation: '9007199254740993' },
    { method: 'DELETE', generation: '9007199254740993' },
  ]);
  await page.screenshot({ path: '../../output/resource-regression-project.png', fullPage: true });
});

test('real browser: one unavailable project cannot empty the database list', async ({ page }) => {
  let failList = false;
  await page.route('**/__resource_test_api/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/__resource_test_api', '');
    const error = {
      code: 611,
      message: 'The project is deleted or unavailable.',
      data: { object: { status: 'rejected', code: 'PROJECT_WRITE_APPLICATION_UNAVAILABLE' } },
    };
    if (
      path === '/res/service/deleted-project-db/write-state' ||
      (path === '/res/service' && failList)
    ) {
      await route.fulfill({ status: 200, json: error });
      return;
    }
    let data: unknown = [];
    if (path === '/res/service')
      data = {
        objList: ['normal-db', 'deleted-project-db'].map((id) => ({
          serviceId: id,
          serviceName: id,
          serviceType: 'D',
        })),
        pageDesc: { totalRows: 2 },
      };
    if (path.endsWith('/write-state'))
      data = { serviceId: path.split('/')[3], expectedGenerations: {} };
    await route.fulfill({ json: { code: 0, data } });
  });
  await page.goto('/resource-regression.html?view=global', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('deleted-project-db', { exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await page.getByText('deleted-project-db', { exact: true }).click();
  await expect(
    page.getByText('The project is deleted or unavailable.', { exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByText('normal-db', { exact: true })).toBeVisible();
  failList = true;
  await page.getByRole('button', { name: '搜索', exact: true }).first().click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'The project is deleted or unavailable.' }).first(),
  ).toBeVisible();
  await expect(page.getByText('deleted-project-db', { exact: true })).toBeVisible();
  await expect(page.getByText('normal-db', { exact: true })).toBeVisible();
  await page.screenshot({ path: '../../output/resource-regression-global.png', fullPage: true });
});

test('real browser: a successful creation remains successful when refreshing fails', async ({
  page,
}) => {
  let created = false;
  let posts = 0;
  await page.route('**/__resource_test_api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/__resource_test_api', '');
    if (path === '/res/service' && request.method() === 'POST') {
      posts++;
      created = true;
      await route.fulfill({
        json: { code: 0, data: { ...request.postDataJSON(), serviceId: 'created-db' } },
      });
      return;
    }
    if (path === '/res/service' && created) {
      await route.fulfill({
        status: 200,
        json: { code: 611, message: 'Refresh failed after creation', data: {} },
      });
      return;
    }
    let data: unknown = [];
    if (path === '/res/service')
      data = {
        objList: [{ serviceId: 'old-db', serviceName: 'old-db', serviceType: 'H' }],
        pageDesc: { totalRows: 1 },
      };
    if (path.endsWith('/write-state'))
      data = { serviceId: path.split('/')[3], expectedGenerations: {} };
    await route.fulfill({ json: { code: 0, data } });
  });
  await page.goto('/resource-regression.html?view=global', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('old-db', { exact: true })).toBeVisible({ timeout: 60_000 });
  await page.locator('.admin-catalog-list .admin-menu-tools button').click();
  await page.getByLabel('名称', { exact: true }).fill('new-database');
  await page.getByLabel('URL', { exact: true }).fill('jdbc:h2:mem:new');
  await page.getByRole('button', { name: /^确\s*定$/ }).click();
  await expect(page.getByText('创建成功', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Refresh failed after creation' }).first(),
  ).toBeVisible();
  await expect(page.getByText('old-db', { exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(posts).toBe(1);
});
