import { expect, test } from '@playwright/test';

for (const theme of ['light', 'dark']) {
  test(`switches before loading, ignores late responses and keeps context rename (${theme})`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const releases = new Map<string, () => void>();
    const requests: string[] = [];
    await page.route('**/__file_open__/*', async (route) => {
      const id = route.request().url().split('/').pop()!;
      requests.push(id);
      await new Promise<void>((resolve) => releases.set(id, resolve));
      await route.fulfill({ json: { id, name: `正文 ${id}`, body: [] } });
    });
    await page.goto(`/file-open-e2e.html?theme=${theme}`);
    for (const method of ['GET', 'POST', 'PUT', 'DELETE'])
      await expect(page.getByRole('img', { name: method, exact: true })).toBeVisible();
    expect(requests).toEqual([]);
    const row = (id: string) => page.locator(`[data-node-id="${id}"]`);
    await row('page').click();
    await expect(page.getByTestId('file-load-state')).toContainText('订单列表');
    await expect(page.getByRole('button', { name: '保存草稿', exact: true })).toBeDisabled();
    await expect.poll(() => releases.has('page')).toBe(true);
    await row('other').click();
    await expect(page.getByTestId('file-load-state')).toContainText('订单详情');
    await expect.poll(() => releases.has('other')).toBe(true);
    await page.screenshot({ path: `test-results/file-open-${theme}-loading.png` });
    releases.get('other')!();
    await expect(page.getByTestId('loaded-document')).toContainText('正文 other');
    releases.get('page')!();
    await expect(page.getByTestId('loaded-document')).toContainText('订单详情');
    await row('page').click();
    await expect(page.getByTestId('loaded-document')).toContainText('正文 page');
    expect(requests).toEqual(['page', 'other']);
    await row('page').dblclick();
    await expect(row('page').locator('input')).toHaveCount(0);
    await row('page').click({ button: 'right' });
    await page.getByText('重命名', { exact: true }).click();
    await row('page').locator('input').fill('订单列表改名');
    await row('page').locator('input').press('Enter');
    await expect(row('page')).toContainText('订单列表改名');
    await page.setViewportSize({ width: 820, height: 480 });
    await page.screenshot({ path: `test-results/file-open-${theme}-compact.png` });
    expect(errors).toEqual([]);
  });
}

test('shows retry in the failed target tab and recovers without reopening the previous file', async ({
  page,
}) => {
  let calls = 0;
  await page.route('**/__file_open__/G', async (route) => {
    calls++;
    await route.fulfill(
      calls === 1
        ? { status: 503, body: 'offline' }
        : { json: { name: '查询成功', nodes: [], edges: [] } },
    );
  });
  await page.goto('/file-open-e2e.html');
  await page.locator('[data-node-id="G"]').click();
  await expect(page.getByTestId('file-load-state')).toContainText('网络不可用');
  await page.getByRole('button', { name: '重试', exact: true }).click();
  await expect(page.getByTestId('loaded-document')).toContainText('查询成功');
  expect(calls).toBe(2);
});
