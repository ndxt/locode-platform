import { expect, test } from '@playwright/test';

test('merges testing under Issues, persists split layout, and keeps tests running while collapsed', async ({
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
  const sidebar = page.locator('.issues-sidebar-sections');
  await expect(sidebar).toBeVisible();
  await expect(page.locator('button[aria-label="Issues"][aria-pressed]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('button', { name: '网站地图', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'MCP 活动', exact: true })).toHaveCount(0);
  await expect(page.locator('button[aria-label="测试中心"][aria-pressed]')).toHaveCount(0);
  await expect(page.locator('.test-center-workbench')).toContainText('查询验收 1');
  await expect(page.locator('.issues-page')).toHaveCount(0);
  const separator = page.getByRole('separator', { name: '调整 Issues 与测试中心高度' });
  await expect(separator).toHaveAttribute('aria-valuenow', '40');
  await page.screenshot({ path: 'test-results/issues-sidebar-default.png' });
  const box = (await separator.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 80);
  await page.mouse.up();
  const ratio = Number(await separator.getAttribute('aria-valuenow'));
  expect(ratio).toBeGreaterThan(40);
  await page.reload();
  await expect(separator).toHaveAttribute('aria-valuenow', String(ratio));
  await separator.focus();
  await page.keyboard.press('Home');
  await expect(separator).toHaveAttribute('aria-valuenow', '15');
  await page.keyboard.press('ArrowDown');
  await expect(separator).toHaveAttribute('aria-valuenow', '20');
  await sidebar.getByRole('button', { name: '全部执行测试用例' }).click();
  await expect.poll(() => calls).toBe(1);
  await sidebar.getByRole('button', { name: '暂停总体执行' }).click();
  release();
  await expect(sidebar.locator('.test-center-global-runbar__stats')).toHaveText('1/2');
  await expect(sidebar.getByRole('button', { name: '继续总体执行' })).toBeVisible();
  expect(calls).toBe(1);
  await sidebar.getByRole('button', { name: '继续总体执行' }).click();
  await expect.poll(() => calls).toBe(2);
  await sidebar.getByRole('button', { name: '测试中心', exact: true }).click();
  release();
  await sidebar.getByRole('button', { name: '测试中心', exact: true }).click();
  await expect(sidebar.locator('.test-center-global-runbar__stats')).toHaveText('2/2');
  await sidebar.getByRole('button', { name: '全部执行测试用例' }).click();
  await expect.poll(() => calls).toBe(3);
  await sidebar.getByRole('button', { name: '停止总体执行' }).click();
  release();
  await expect(sidebar.getByRole('button', { name: '全部执行测试用例' })).toBeVisible();
  expect(calls).toBe(3);
  await expect(page.locator('button[aria-label="Issues"][aria-pressed]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await sidebar.getByRole('button', { name: 'Issue 列表', exact: true }).click();
  await expect(page.locator('.issues-page')).toBeVisible();
  await sidebar.getByText('项目查询', { exact: true }).click();
  await expect(page.locator('.test-center-workbench')).toBeVisible();
  await expect(page.locator('.issues-page')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/issues-sidebar-light.png' });
  expect(errors).toEqual([]);
});

test('published badges remain accessible and dark, narrow, short sidebars stay usable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 520 });
  await page.goto('/issues-sidebar-e2e.html?theme=dark&workspace=compact');
  const sidebar = page.locator('.issues-sidebar-sections');
  await expect(sidebar).toBeVisible();
  expect(await sidebar.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(
    'rgb(255, 255, 255)',
  );
  const upper = sidebar.locator('.issues-sidebar-section__body').first();
  expect(await upper.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await page.screenshot({ path: 'test-results/issues-sidebar-dark-expanded.png' });
  await sidebar.getByRole('button', { name: 'Issues', exact: true }).click();
  await expect(sidebar.getByRole('button', { name: '测试中心', exact: true })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  const lowerHeight = (await sidebar.locator('.issues-sidebar-section').last().boundingBox())!
    .height;
  expect(lowerHeight).toBeCloseTo((await sidebar.boundingBox())!.height - 32, 0);
  await page.screenshot({ path: 'test-results/issues-sidebar-dark-short.png' });
  await page.reload();
  await expect(sidebar.getByRole('button', { name: 'Issues', exact: true })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await page.getByRole('button', { name: '文件', exact: true }).click();
  await expect(page.getByRole('img', { name: '已发布', exact: true })).toHaveCount(2);
  const badge = page.getByRole('img', { name: '已发布', exact: true }).first();
  await expect(badge).toHaveAttribute('width', '14');
  await badge.hover();
  expect(await badge.locator('xpath=../..').getAttribute('title')).toContain('已发布');
  await expect(page.getByText('正式版已发布', { exact: true })).toBeVisible();
  await expect(page.getByText('· 本地未保存', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/publication-tree-dark.png' });
});
