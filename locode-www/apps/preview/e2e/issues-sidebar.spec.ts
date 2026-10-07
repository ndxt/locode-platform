import { expect, test } from '@playwright/test';

test('opens tasks and testing independently and keeps global runs active while switching sidebars', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  let release!: () => void;
  let calls = 0;
  await page.route('**/__sidebar_fixture__/execute', async (route) => {
    calls++;
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    await route.fulfill({ json: { status: 200, data: { code: 0, data: [] } } });
  });
  await page.goto('/issues-sidebar-e2e.html');
  const tasks = page.locator('button[aria-label="任务"][aria-pressed]');
  const testing = page.locator('button[aria-label="测试中心"][aria-pressed]');
  const files = page.locator('button[aria-label="文件"][aria-pressed]');
  const runbar = page.locator('.test-center-global-runbar');
  const testSidebar = page.locator('.test-center-sidebar');
  await expect(testing).toHaveAttribute('aria-pressed', 'true');
  await expect(tasks).toHaveAttribute('aria-pressed', 'false');
  await expect(runbar).toBeVisible();
  await expect(page.locator('.test-center-workbench')).toContainText('查询验收 1');
  await expect(page.locator('.issues-sidebar-sections')).toHaveCount(0);
  await expect(page.getByRole('separator', { name: '调整 Issues 与测试中心高度' })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/test-center-sidebar-default.png' });

  await expect(runbar.locator('.test-center-global-runbar__stats')).toHaveText('0/2');
  await runbar.getByRole('button', { name: '全部执行测试用例' }).click();
  await expect.poll(() => calls).toBe(1);
  await runbar.getByRole('button', { name: '暂停总体执行' }).click();
  release();
  await expect(runbar.locator('.test-center-global-runbar__stats')).toHaveText('1/2');
  await expect(runbar.getByRole('button', { name: '继续总体执行' })).toBeVisible();
  expect(calls).toBe(1);
  await runbar.getByRole('button', { name: '继续总体执行' }).click();
  await expect.poll(() => calls).toBe(2);
  await files.click();
  await expect(files).toHaveAttribute('aria-pressed', 'true');
  await expect(runbar).not.toBeVisible();
  release();
  await expect(runbar.locator('.test-center-global-runbar__stats')).toHaveText('2/2');
  await testing.click();
  await expect(testing).toHaveAttribute('aria-pressed', 'true');
  await expect(runbar).toBeVisible();
  await expect(runbar.locator('.test-center-global-runbar__stats')).toHaveText('2/2');

  await testSidebar.getByText('项目查询', { exact: true }).click();
  await runbar.getByRole('button', { name: '全部执行测试用例' }).click();
  await expect.poll(() => calls).toBe(3);
  await files.click();
  await expect(runbar).not.toBeVisible();
  release();
  await expect.poll(() => calls).toBe(4);
  await expect(page.locator('.test-center-workbench')).toContainText('查询验收 2');
  release();
  await expect(runbar.locator('.test-center-global-runbar__stats')).toHaveText('2/2');
  if ((await testing.getAttribute('aria-pressed')) !== 'true') await testing.click();
  await expect(runbar).toBeVisible();

  await testSidebar.getByText('项目查询', { exact: true }).click();
  await runbar.getByRole('button', { name: '全部执行测试用例' }).click();
  await expect.poll(() => calls).toBe(5);
  await runbar.getByRole('button', { name: '停止总体执行' }).click();
  release();
  await expect(runbar.getByRole('button', { name: '全部执行测试用例' })).toBeVisible();
  expect(calls).toBe(5);

  await tasks.click();
  await expect(tasks).toHaveAttribute('aria-pressed', 'true');
  await expect(testing).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.issues-sidebar')).toBeVisible();
  await expect(page.locator('.issues-page')).toBeVisible();
  await expect(runbar).not.toBeVisible();
  await page.getByText('项目查询 · 用例', { exact: true }).click();
  await expect(testing).toHaveAttribute('aria-pressed', 'true');
  await expect(tasks).toHaveAttribute('aria-pressed', 'false');
  await expect(runbar).toBeVisible();
  await expect(page.locator('.test-center-workbench')).toBeVisible();
  await expect(page.locator('.test-center-workbench')).toContainText('查询验收 1');
  await page.screenshot({ path: 'test-results/test-center-sidebar-light.png' });
  expect(errors).toEqual([]);
});

test('independent dark narrow sidebars and published badges stay usable', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 520 });
  await page.goto('/issues-sidebar-e2e.html?theme=dark&workspace=compact');
  const tasks = page.locator('button[aria-label="任务"][aria-pressed]');
  const testing = page.locator('button[aria-label="测试中心"][aria-pressed]');
  const files = page.locator('button[aria-label="文件"][aria-pressed]');
  const runbar = page.locator('.test-center-global-runbar');
  const testSidebar = page.locator('.test-center-sidebar');
  await expect(testing).toHaveAttribute('aria-pressed', 'true');
  await expect(runbar.getByRole('button', { name: '全部执行测试用例' })).toBeVisible();
  await expect(testSidebar.getByText('项目查询', { exact: true })).toBeVisible();
  expect(await testSidebar.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(
    'rgb(255, 255, 255)',
  );
  expect((await testSidebar.boundingBox())!.width).toBeLessThanOrEqual(256);
  await page.screenshot({ path: 'test-results/test-center-sidebar-dark.png' });

  await tasks.click();
  await expect(page.locator('.issues-sidebar')).toBeVisible();
  await page.locator('.issues-sidebar').getByRole('button', { name: '任务列表' }).click();
  await expect(page.locator('.issues-page')).toBeVisible();
  await expect(runbar).not.toBeVisible();
  await testing.click();
  await testSidebar.getByText('项目查询', { exact: true }).click();
  await expect(page.locator('.test-center-workbench')).toBeVisible();
  await expect(runbar).toBeVisible();
  await page.screenshot({ path: 'test-results/test-center-sidebar-dark-short.png' });

  await files.click();
  await expect(files).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('img', { name: '已发布', exact: true })).toHaveCount(2);
  const badge = page.getByRole('img', { name: '已发布', exact: true }).first();
  await expect(badge).toHaveAttribute('width', '14');
  await badge.hover();
  expect(await badge.locator('xpath=../..').getAttribute('title')).toContain('已发布');
  await expect(page.getByText('正式版已发布', { exact: true })).toBeVisible();
  await expect(page.getByText('· 本地未保存', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/publication-tree-dark.png' });
});
