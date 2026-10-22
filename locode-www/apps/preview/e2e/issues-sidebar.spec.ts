import { expect, test } from '@playwright/test';

test('keeps task navigation independent from the file sidebar', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/issues-sidebar-e2e.html');
  const tasks = page.locator('button[aria-label="任务"][aria-pressed]');
  const files = page.locator('button[aria-label="文件"][aria-pressed]');
  await expect(tasks).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.issues-sidebar')).toBeVisible();
  await expect(page.locator('.issues-page')).toBeVisible();

  await files.click();
  await expect(files).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.issues-sidebar')).not.toBeVisible();
  await tasks.click();
  await expect(tasks).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.issues-sidebar')).toBeVisible();
  await page.locator('.issues-sidebar').getByRole('button', { name: '任务列表' }).click();
  await expect(page.locator('.issues-page')).toBeVisible();
  expect(errors).toEqual([]);
});

test('dark narrow task navigation and published badges stay usable', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 520 });
  await page.goto('/issues-sidebar-e2e.html?theme=dark&workspace=compact');
  const tasks = page.locator('button[aria-label="任务"][aria-pressed]');
  const files = page.locator('button[aria-label="文件"][aria-pressed]');
  await expect(tasks).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.issues-sidebar')).toBeVisible();
  await page.locator('.issues-sidebar').getByRole('button', { name: '任务列表' }).click();
  await expect(page.locator('.issues-page')).toBeVisible();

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
