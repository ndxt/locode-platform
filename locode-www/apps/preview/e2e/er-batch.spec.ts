import { expect, test, type Page } from '@playwright/test';
import { erBatchFixture, erMultiBatchFixture, updateFixtureDrift } from './fixtures/er-batch-data';

async function backend(page: Page, multi = false) {
  await page.route('**/apis/**', (route) => route.abort());
  const { bundle } = multi ? erMultiBatchFixture() : erBatchFixture();
  const state = {
    calls: [] as {
      command: string;
      payload: { tableName?: string; tableId?: string; resourceId?: string };
    }[],
    failOutside: true,
  };
  await page.route('**/__er_fixture__/command', async (route) => {
    const { command, payload } = route.request().postDataJSON();
    state.calls.push({ command, payload });
    if (command === 'locode.database.enqueueDiffScan')
      return route.fulfill({ json: { status: 'success', message: 'ok' } });
    if (command === 'locode.database.readCachedSchemaBundle')
      return route.fulfill({ json: bundle });
    if (command === 'locode.database.previewPublishTableSql')
      return route.fulfill({
        json: {
          fingerprint: `review-${payload.tableId}`,
          sql: payload.tableName === 'orders' ? ['CREATE TABLE orders (id INT PRIMARY KEY)'] : [],
          metadataBefore: {},
          metadataAfter: { objectTitle: 'title' },
        },
      });
    if (command === 'locode.database.publishTable') {
      if (multi) return route.fulfill({ json: bundle });
      if (payload.tableName === 'outside' && state.failOutside)
        return route.fulfill({
          status: 400,
          json: { message: '字段校验失败；请修复后重试。'.repeat(30) },
        });
      const draft = bundle.draft.tables.find((t) => t.id === payload.tableId)!;
      draft.publishStatus = 'S';
      if (!bundle.metadata.tables.some((t) => t.tableName === draft.tableName))
        bundle.metadata.tables.push({ ...draft, id: `meta-${draft.tableName}` });
      if (!bundle.physical.tables.some((t) => t.tableName === draft.tableName))
        bundle.physical.tables.push({ ...draft, id: `physical-${draft.tableName}` });
      updateFixtureDrift(bundle);
      return route.fulfill({ json: bundle });
    }
    if (command === 'locode.database.syncSingleTableMetadata') {
      const physical = bundle.physical.tables.find((t) => t.tableName === payload.tableName)!;
      if (!bundle.metadata.tables.some((t) => t.tableName === physical.tableName))
        bundle.metadata.tables.push({ ...physical, id: `meta-${physical.tableName}` });
      updateFixtureDrift(bundle);
      return route.fulfill({ json: bundle });
    }
    return route.fulfill({ json: null });
  });
  return state;
}

test('toolbar publishes across groups, keeps search selection, and retries only the failed table', async ({
  page,
}) => {
  const state = await backend(page);
  await page.goto('/er-batch-e2e.html');
  await page.getByRole('textbox', { name: '搜索表', exact: true }).fill('orders');
  await page.getByRole('button', { name: '发布 (2)', exact: true }).click();
  const panel = page.getByRole('dialog', { name: '批量发布表' });
  await expect(panel.getByRole('checkbox', { name: '选择表 outside', exact: true })).toHaveCount(0);
  await panel.getByRole('combobox', { name: '操作范围' }).selectOption('database');
  await expect(panel.getByRole('checkbox', { name: '选择表 outside', exact: true })).toBeChecked();
  await expect(panel.getByRole('checkbox', { name: '选择表 already', exact: true })).toBeDisabled();
  await panel.getByRole('textbox', { name: '搜索批量操作表' }).fill('orders');
  await panel.getByRole('button', { name: '预览变更（2）' }).click();
  await expect(panel.getByLabel('发布 SQL 预览')).toContainText('outside');
  await panel.getByRole('button', { name: '确认发布（2）' }).click();
  await expect(panel).toContainText('成功 1 · 跳过 0 · 失败 1 · 待核实 0');
  state.failOutside = false;
  await panel.getByRole('textbox', { name: '搜索批量操作表' }).clear();
  await panel.screenshot({ path: 'test-results/er-batch-partial.png' });
  const errorRow = panel
    .getByRole('row')
    .filter({ has: page.getByRole('checkbox', { name: '选择表 outside', exact: true }) });
  expect((await errorRow.boundingBox())!.height).toBeLessThan(100);
  await panel.getByRole('button', { name: '仅重试失败项（1）' }).click();
  await panel.getByRole('button', { name: '确认发布（1）' }).click();
  await expect(panel).toContainText('成功 2 · 跳过 0 · 失败 0 · 待核实 0');
  expect(
    state.calls
      .filter((c) => c.command === 'locode.database.publishTable')
      .map((c) => c.payload.tableId),
  ).toEqual(['remote-orders', 'remote-outside', 'remote-outside']);
  await panel.getByRole('button', { name: '关闭批量操作', exact: true }).click();
  await expect(page.getByRole('textbox', { name: '搜索表', exact: true })).toHaveValue('orders');
});

test('reverse engineering includes physical-only tables without overwriting drafts', async ({
  page,
}) => {
  const state = await backend(page);
  await page.goto('/er-batch-e2e.html');
  await page.getByRole('button', { name: '反向工程 (3)', exact: true }).click();
  const panel = page.getByRole('dialog', { name: '批量反向工程表' });
  await panel.getByRole('combobox', { name: '操作范围' }).selectOption('database');
  await expect(
    panel.getByRole('checkbox', { name: '选择表 physical_only', exact: true }),
  ).toBeChecked();
  await expect(panel.getByRole('button', { name: '确认反向工程（3）' })).toBeDisabled();
  await panel
    .getByRole('checkbox', { name: '已了解：按物理结构更新元数据及正式基线，保留草稿正文' })
    .check();
  await panel.getByRole('button', { name: '确认反向工程（3）' }).click();
  await expect(panel).toContainText('成功 3 · 跳过 0 · 失败 0 · 待核实 0');
  expect(
    state.calls
      .filter((c) => c.command === 'locode.database.syncSingleTableMetadata')
      .map((c) => c.payload.tableName),
  ).toEqual(['outside', 'already', 'physical_only']);
});

test('active field edits block toolbar refresh and remain intact', async ({ page }) => {
  const state = await backend(page);
  await page.goto('/er-batch-e2e.html');
  await page.locator('.react-flow__node').filter({ hasText: 'orders' }).click();
  const add = page.getByRole('button', { name: '新增字段', exact: true });
  await add.click();
  const input = page.locator('.er-table-drawer__rdg input:not([type="checkbox"])');
  await input.fill('unsaved_field');
  const before = state.calls.length;
  await page.getByRole('button', { name: '发布 (2)', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('请先在下方保存草稿');
  await expect(page.getByRole('dialog', { name: '批量发布表' })).toHaveCount(0);
  expect(
    state.calls.slice(before).some((c) => c.command === 'locode.database.enqueueDiffScan'),
  ).toBe(false);
  await expect(page.getByRole('gridcell', { name: 'unsaved_field', exact: true })).toBeVisible();
});

test('the drawer publication entry selects only its own table', async ({ page }) => {
  const state = await backend(page);
  await page.goto('/er-batch-e2e.html');
  await page.locator('.react-flow__node').filter({ hasText: 'orders' }).click();
  await page
    .getByRole('region', { name: '字段详情抽屉' })
    .getByRole('button', { name: '发布', exact: true })
    .click();
  const panel = page.getByRole('dialog', { name: '批量发布表' });
  await expect(panel.getByRole('checkbox', { name: '选择表 orders', exact: true })).toBeChecked();
  await expect(panel.getByRole('checkbox', { name: '选择表 outside', exact: true })).toHaveCount(0);
  await panel.getByRole('button', { name: '预览变更（1）' }).click();
  await panel.getByRole('button', { name: '确认发布（1）' }).click();
  await expect(panel).toContainText('成功 1 · 跳过 0 · 失败 0 · 待核实 0');
  expect(
    state.calls
      .filter((c) => c.command === 'locode.database.publishTable')
      .map((c) => c.payload.tableId),
  ).toEqual(['remote-orders']);
});

test('multi-database same-name tables keep separate identities and current-view scope', async ({
  page,
}) => {
  const state = await backend(page, true);
  await page.goto('/er-batch-e2e.html?multi=1');
  await page.getByRole('combobox', { name: '数据库筛选' }).selectOption('db-b');
  await page.getByRole('button', { name: '发布 (2)', exact: true }).click();
  const panel = page.getByRole('dialog', { name: '批量发布表' });
  await expect(panel.getByRole('checkbox', { name: '选择表 orders', exact: true })).toHaveCount(1);
  await panel.getByRole('button', { name: '预览变更（1）' }).click();
  await panel.getByRole('button', { name: '确认发布（1）' }).click();
  await expect
    .poll(() => state.calls.filter((c) => c.command === 'locode.database.publishTable').length)
    .toBe(1);
  expect(
    state.calls.filter((c) => c.command === 'locode.database.publishTable').map((c) => c.payload),
  ).toEqual([
    expect.objectContaining({ resourceId: 'db-b', tableId: 'draft-db-b', tableName: 'orders' }),
  ]);
  expect(
    state.calls
      .filter((c) => c.command === 'locode.database.previewPublishTableSql')
      .map((c) => c.payload.resourceId),
  ).toEqual(['db-b', 'db-b']);
});
