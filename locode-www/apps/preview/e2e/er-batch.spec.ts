import { expect, test, type Page } from '@playwright/test';
import { erBatchFixture, erMultiBatchFixture, updateFixtureDrift } from './fixtures/er-batch-data';

test.setTimeout(60_000);

type FixtureBundle = ReturnType<typeof erBatchFixture>['bundle'];
interface CommandPayload {
  tableName?: string;
  tableId?: string;
  resourceId?: string;
  resourceIds?: string[];
  force?: boolean;
}

async function backend(page: Page, multi = false, configure?: (bundle: FixtureBundle) => void) {
  await page.route('**/apis/**', (route) => route.abort());
  const { bundle, document } = multi ? erMultiBatchFixture() : erBatchFixture();
  configure?.(bundle);
  const state = {
    calls: [] as {
      command: string;
      payload: CommandPayload;
    }[],
    failOutside: true,
    bundle,
    scanError: undefined as string | undefined,
    onCommand: undefined as
      | ((command: string, payload: CommandPayload, bundle: FixtureBundle) => void)
      | undefined,
  };
  await page.route('**/__er_fixture__/command', async (route) => {
    const { command, payload } = route.request().postDataJSON();
    state.calls.push({ command, payload });
    state.onCommand?.(command, payload, bundle);
    if (command === 'locode.database.openResourceDraft')
      return route.fulfill({
        json: {
          resource: { serviceId: 'fixture-db', serviceName: '测试数据库' },
          fileId: 'local-db-file',
          document,
          schemaBundle: bundle,
          schemaBundleSource: 'module',
          ...(state.scanError ? { scanError: state.scanError } : {}),
        },
      });
    if (command === 'locode.database.listResources')
      return route.fulfill({
        json: {
          resources: multi
            ? [
                { serviceId: 'db-a', serviceName: '数据库 A' },
                { serviceId: 'db-b', serviceName: '数据库 B' },
              ]
            : [{ serviceId: 'fixture-db', serviceName: '测试数据库' }],
        },
      });
    if (command === 'locode.database.listPhysicalTables')
      return route.fulfill({
        json: bundle.physical.tables.map((table) => ({
          tableName: table.tableName,
          label: table.tableLabelName,
        })),
      });
    if (command === 'locode.database.enqueueDiffScan')
      return route.fulfill({ json: { status: 'success', message: 'ok' } });
    if (command === 'locode.database.readCachedSchemaBundle')
      return route.fulfill({ json: bundle });
    if (command === 'locode.database.previewPublishTableSql')
      return route.fulfill({
        json: {
          fingerprint: `review-${payload.tableId}`,
          sql: payload.tableName === 'ORDERS' ? ['CREATE TABLE ORDERS (ID INT PRIMARY KEY)'] : [],
          metadataBefore: {},
          metadataAfter: { objectTitle: 'title' },
        },
      });
    if (command === 'locode.database.publishTable') {
      if (multi) return route.fulfill({ json: bundle });
      if (payload.tableName === 'OUTSIDE' && state.failOutside)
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

function markPhysicalReadIncomplete(bundle: FixtureBundle, tableName: string, resourceId?: string) {
  const part = resourceId ? bundle.byResource![resourceId]! : bundle;
  const physical = part.physical.tables.find((table) => table.tableName === tableName)!;
  physical.readStatus = 'incomplete';
  const drift = part.physicalDrift.tables.find((table) => table.tableName === tableName)!;
  drift.status = 'unknown';
  drift.physicalTable = physical;
}

async function canvasPositions(page: Page) {
  return page.locator('.react-flow__node').evaluateAll((nodes) =>
    nodes
      .map((node) => ({
        id: node.getAttribute('data-id'),
        position: (node as HTMLElement).style.transform,
      }))
      .sort((a, b) => String(a.id).localeCompare(String(b.id))),
  );
}

test('partial opening reports its concrete read error and retries once without an automatic scan', async ({
  page,
}) => {
  const state = await backend(page);
  const cleanBundle = structuredClone(state.bundle);
  markPhysicalReadIncomplete(state.bundle, 'ALREADY');
  state.scanError = '测试数据库 / ALREADY：读取物理表结构失败（模拟连接超时）\n'.repeat(30);
  await page.goto('/er-batch-e2e.html');
  const alert = page.locator('.er-canvas-load-status').getByRole('alert');
  await expect(alert).toContainText('测试数据库 / ALREADY');
  await expect(alert).toContainText('模拟连接超时');
  await expect(alert.getByRole('button', { name: '重试', exact: true })).toBeInViewport();
  const node = page.locator('.er-table-node[aria-label="ALREADY"]');
  await expect(node.locator('.er-table-node__structure-label')).toHaveText('未核验');
  const positions = await canvasPositions(page);
  const readCalls = () =>
    state.calls.filter((call) =>
      [
        'locode.database.openResourceDraft',
        'locode.database.enqueueDiffScan',
        'locode.database.readCachedSchemaBundle',
      ].includes(call.command),
    );
  // Observe a quiet period to catch retries accidentally scheduled by rendering effects.
  await page.waitForTimeout(600);
  expect(readCalls().map((call) => call.command)).toEqual(['locode.database.openResourceDraft']);
  state.onCommand = (command, _payload, bundle) => {
    if (command === 'locode.database.openResourceDraft') {
      Object.assign(bundle, structuredClone(cleanBundle));
      state.scanError = undefined;
    }
  };
  await alert.getByRole('button', { name: '重试', exact: true }).click();
  await expect(alert).toHaveCount(0);
  await expect(node.locator('.er-table-node__structure-label')).toHaveText('已一致');
  expect(readCalls().map((call) => call.command)).toEqual([
    'locode.database.openResourceDraft',
    'locode.database.openResourceDraft',
  ]);
  expect(await canvasPositions(page)).toEqual(positions);
});

test('partial Diff retry preserves its resource scope and does not reopen or retry automatically', async ({
  page,
}) => {
  const state = await backend(page, true);
  const cleanBundle = structuredClone(state.bundle);
  await page.goto('/er-batch-e2e.html?multi=1');
  await page.getByRole('button', { name: '数据库筛选', exact: true }).click();
  await page.getByRole('menuitem', { name: '数据库 B', exact: true }).click();
  const node = page.locator('.er-table-node[aria-label="ORDERS"]');
  await expect(node.locator('.er-table-node__structure-label')).toHaveText('已一致');
  const openCount = () =>
    state.calls.filter((call) => call.command === 'locode.database.openResourceDraft').length;
  const opensBeforeDiff = openCount();
  state.onCommand = (command, _payload, bundle) => {
    if (command === 'locode.database.enqueueDiffScan')
      markPhysicalReadIncomplete(bundle, 'ORDERS', 'db-b');
  };
  await page.getByRole('button', { name: 'Diff', exact: true }).click();
  const alert = page.locator('.er-canvas-load-status').getByRole('alert');
  await expect(alert).toContainText('表结构读取失败或信息不完整');
  await expect(alert).toContainText('数据库 B');
  await expect(alert).toContainText('ORDERS');
  await expect(node.locator('.er-table-node__structure-label')).toHaveText('未核验');
  const positions = await canvasPositions(page);
  const scans = () =>
    state.calls.filter((call) => call.command === 'locode.database.enqueueDiffScan');
  expect(scans()).toHaveLength(1);
  expect(scans()[0]!.payload).toMatchObject({ resourceIds: ['db-a', 'db-b'], force: true });
  await page.waitForTimeout(600);
  expect(scans()).toHaveLength(1);
  expect(openCount()).toBe(opensBeforeDiff);
  state.onCommand = (command, _payload, bundle) => {
    if (command === 'locode.database.enqueueDiffScan')
      Object.assign(bundle, structuredClone(cleanBundle));
  };
  await alert.getByRole('button', { name: '重试', exact: true }).click();
  await expect(alert).toHaveCount(0);
  await expect(node.locator('.er-table-node__structure-label')).toHaveText('已一致');
  expect(scans()).toHaveLength(2);
  expect(scans()[1]!.payload).toEqual(scans()[0]!.payload);
  expect(openCount()).toBe(opensBeforeDiff);
  expect(await canvasPositions(page)).toEqual(positions);
});

test('physical drift has one status across the canvas, details and operation panel', async ({
  page,
}) => {
  const state = await backend(page, false, (bundle) => {
    const physical = bundle.physical.tables.find((table) => table.tableName === 'ALREADY')!;
    const addedColumn = { name: 'DB_EXTRA', type: 'INT' };
    physical.columns = [...physical.columns, addedColumn];
    const drift = bundle.physicalDrift.tables.find((table) => table.tableName === 'ALREADY')!;
    drift.status = 'different';
    drift.columns = [
      { columnName: addedColumn.name, status: 'physical_only', physicalColumn: addedColumn },
    ];
    drift.columnDriftCount = 1;
    bundle.physicalDrift.matchedCount -= 1;
    bundle.physicalDrift.driftedTableCount += 1;
    bundle.physicalDrift.driftedColumnCount += 1;
  });
  await page.goto('/er-batch-e2e.html');
  await page.getByRole('textbox', { name: '搜索表', exact: true }).fill('already');
  const node = page.locator('.er-table-node[aria-label="ALREADY"]');
  await expect(node.locator('.er-table-node__structure-label')).toHaveText('库与元数据不一致');
  await expect(node).toHaveClass(/er-table-node--structure-db_meta_different/);
  const scanCount = () =>
    state.calls.filter((call) => call.command === 'locode.database.enqueueDiffScan').length;
  const scansBeforeInspecting = scanCount();
  await expect(node.locator('.er-table-node__structure-label')).toHaveAttribute(
    'title',
    /草稿.*元数据.*一致/,
  );
  await node.locator('.er-table-node__title-main').click();
  const summary = page.getByRole('region', { name: '表详情' }).getByLabel('表结构状态');
  await expect(summary).toContainText('库与元数据不一致');
  await expect(summary).toContainText('已发布');
  expect(scanCount()).toBe(scansBeforeInspecting);
  await page.getByRole('button', { name: '反向工程 (3)', exact: true }).click();
  const panel = page.getByRole('dialog', { name: '批量反向工程表' });
  const row = panel
    .getByRole('row')
    .filter({ has: page.getByRole('checkbox', { name: '选择表 ALREADY', exact: true }) });
  await expect(row).toContainText('库与元数据不一致');
  await expect(row).toContainText('已发布');
  await page.screenshot({ path: 'test-results/er-state-consistency.png' });
});

test('toolbar publishes across groups, keeps search selection, and retries only the failed table', async ({
  page,
}) => {
  const state = await backend(page);
  await page.goto('/er-batch-e2e.html');
  await page.getByRole('textbox', { name: '搜索表', exact: true }).fill('orders');
  await page.getByRole('button', { name: '发布 (2)', exact: true }).click();
  const panel = page.getByRole('dialog', { name: '发布', exact: true });
  await expect(panel.getByRole('checkbox', { name: '选择表 OUTSIDE', exact: true })).toHaveCount(0);
  await panel.getByRole('combobox', { name: '操作范围' }).selectOption('database');
  await expect(panel.getByRole('checkbox', { name: '选择表 OUTSIDE', exact: true })).toBeChecked();
  await expect(panel.getByRole('checkbox', { name: '选择表 ALREADY', exact: true })).toBeDisabled();
  await panel.getByRole('textbox', { name: '搜索批量操作表' }).fill('orders');
  await panel.getByRole('button', { name: '预览变更（2）' }).click();
  await expect(panel.getByLabel('发布 SQL 预览')).toContainText('OUTSIDE');
  await panel.getByRole('button', { name: '确认发布（2）' }).click();
  await expect(panel).toContainText('成功 1 · 跳过 0 · 失败 1 · 待核实 0');
  state.failOutside = false;
  await panel.getByRole('textbox', { name: '搜索批量操作表' }).clear();
  await panel.screenshot({ path: 'test-results/er-batch-partial.png' });
  const errorRow = panel
    .getByRole('row')
    .filter({ has: page.getByRole('checkbox', { name: '选择表 OUTSIDE', exact: true }) });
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
    panel.getByRole('checkbox', { name: '选择表 PHYSICAL_ONLY', exact: true }),
  ).toBeChecked();
  await expect(panel.getByRole('button', { name: '确认反向工程（3）' })).toBeDisabled();
  await panel.getByRole('checkbox', { name: '已了解：按物理结构更新元数据，保留草稿正文' }).check();
  await panel.getByRole('button', { name: '确认反向工程（3）' }).click();
  await expect(panel).toContainText('成功 3 · 跳过 0 · 失败 0 · 待核实 0');
  expect(
    state.calls
      .filter((c) => c.command === 'locode.database.syncSingleTableMetadata')
      .map((c) => c.payload.tableName),
  ).toEqual(['OUTSIDE', 'ALREADY', 'PHYSICAL_ONLY']);
});

test('active field edits block toolbar refresh and remain intact', async ({ page }) => {
  const state = await backend(page);
  await page.goto('/er-batch-e2e.html');
  await page.locator('.react-flow__node').filter({ hasText: 'ORDERS' }).click();
  const add = page.getByRole('button', { name: '新增字段', exact: true });
  await add.click();
  const input = page.locator('.er-table-drawer__rdg input:not([type="checkbox"])');
  await input.fill('unsaved_field');
  const console = page.getByTestId('host-bottom-panel');
  await console.getByRole('tab', { name: /^问题/ }).click();
  await expect(page.locator('.er-design-details')).toHaveCount(0);
  await console.getByRole('tab', { name: '设计', exact: true }).click();
  await expect(page.getByRole('gridcell', { name: 'UNSAVED_FIELD', exact: true })).toBeVisible();
  const before = state.calls.length;
  await page.getByRole('button', { name: '发布 (2)', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('请先在下方保存草稿');
  await expect(page.getByRole('dialog', { name: '发布', exact: true })).toHaveCount(0);
  expect(
    state.calls.slice(before).some((c) => c.command === 'locode.database.enqueueDiffScan'),
  ).toBe(false);
  await expect(page.getByRole('gridcell', { name: 'UNSAVED_FIELD', exact: true })).toBeVisible();
});

test('the design publication entry selects only its own table', async ({ page }) => {
  const state = await backend(page);
  await page.goto('/er-batch-e2e.html');
  await page.locator('.react-flow__node').filter({ hasText: 'ORDERS' }).click();
  await page
    .getByRole('region', { name: '表详情' })
    .getByRole('button', { name: '发布', exact: true })
    .click();
  const panel = page.getByRole('dialog', { name: '发布', exact: true });
  await expect(panel.getByRole('checkbox', { name: '选择表 ORDERS', exact: true })).toBeChecked();
  await expect(panel.getByRole('checkbox', { name: '选择表 OUTSIDE', exact: true })).toHaveCount(0);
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
  await page.getByRole('button', { name: '数据库筛选', exact: true }).click();
  await page.getByRole('menuitem', { name: '数据库 B', exact: true }).click();
  await page.getByRole('button', { name: '发布 (2)', exact: true }).click();
  const panel = page.getByRole('dialog', { name: '发布', exact: true });
  await expect(panel.getByRole('checkbox', { name: '选择表 ORDERS', exact: true })).toHaveCount(1);
  await panel.getByRole('button', { name: '预览变更（1）' }).click();
  await panel.getByRole('button', { name: '确认发布（1）' }).click();
  await expect
    .poll(() => state.calls.filter((c) => c.command === 'locode.database.publishTable').length)
    .toBe(1);
  expect(
    state.calls.filter((c) => c.command === 'locode.database.publishTable').map((c) => c.payload),
  ).toEqual([
    expect.objectContaining({ resourceId: 'db-b', tableId: 'draft-db-b', tableName: 'ORDERS' }),
  ]);
  expect(
    state.calls
      .filter((c) => c.command === 'locode.database.previewPublishTableSql')
      .map((c) => c.payload.resourceId),
  ).toEqual(['db-b', 'db-b']);
});
