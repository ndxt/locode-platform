import { expect, test, type Locator, type Page } from '@playwright/test';
import { erBatchFixture, erMultiBatchFixture, updateFixtureDrift } from './fixtures/er-batch-data';

test.setTimeout(60_000);

type FixtureBundle = ReturnType<typeof erBatchFixture>['bundle'];
interface CommandPayload {
  tableName?: string;
  tableId?: string;
  resourceId?: string;
  resourceIds?: string[];
  force?: boolean;
  targets?: Array<{ resourceId: string; tableName: string }>;
}

async function backend(page: Page, multi = false, configure?: (bundle: FixtureBundle) => void) {
  await page.route('**/apis/**', (route) => route.abort());
  const { bundle, document } = multi ? erMultiBatchFixture() : erBatchFixture();
  bundle.draft.source = 'shared';
  for (const part of Object.values(bundle.byResource ?? {})) part.draft.source = 'shared';
  configure?.(bundle);
  const state = {
    calls: [] as {
      command: string;
      payload: CommandPayload;
    }[],
    failOutside: true,
    failOrders: false,
    publicationStatus: 'failed' as 'failed' | 'unknown',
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
    if (
      command === 'locode.database.refreshTables' ||
      command === 'locode.database.readCachedSchemaBundle'
    )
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
      if (
        (payload.tableName === 'OUTSIDE' && state.failOutside) ||
        (payload.tableName === 'ORDERS' && state.failOrders)
      )
        return route.fulfill({
          status: 400,
          json: {
            message: '发布失败！',
            publicationReceipt: {
              status: state.publicationStatus,
              resourceId: payload.resourceId,
              draftTableId: payload.tableId,
              attemptId: `attempt-${payload.tableId}`,
              errors: [
                `Column "SYSDATE" not found; SQL statement:\nALTER TABLE ${payload.tableName} ADD CREATED_AT TIMESTAMP DEFAULT sysdate`,
              ],
              executed: [`CREATE TABLE ${payload.tableName} (ID INT PRIMARY KEY)`],
              remaining: [
                `ALTER TABLE ${payload.tableName} ADD CREATED_AT TIMESTAMP DEFAULT sysdate`,
              ],
            },
          },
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

async function expectDialogInsideViewport(page: Page, panel: Locator, button: Locator) {
  await expect(button).toBeInViewport();
  const viewport = page.viewportSize()!;
  const bounds = await panel.boundingBox();
  const buttonBounds = await button.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width);
  expect(buttonBounds!.y + buttonBounds!.height).toBeLessThanOrEqual(viewport.height);
  // The table may scroll horizontally, but it must not expand the modal or its body.
  const bodyOverflow = await panel
    .locator('.ant-modal-body')
    .evaluate((body) => Math.max(0, body.scrollWidth - body.clientWidth));
  expect(bodyOverflow).toBeLessThanOrEqual(1);
}

test('panning and moving a hydrated design survives host echo without rereading structures', async ({
  page,
}) => {
  const state = await backend(page, true, (bundle) => {
    for (const table of bundle.draft.tables) {
      table.columns = table.columns.map((column) => ({
        ...column,
        comment: '真实来源字段顺序',
        label: '',
        notNull: false,
        autoIncrement: false,
      }));
    }
  });
  await page.goto('/er-batch-e2e.html?multi=1&echo=1');
  await expect(page.locator('.er-table-node')).toHaveCount(2);
  await expect(page.locator('.er-canvas-load-status')).toHaveCount(0);
  await page.getByRole('button', { name: '抓手工具（H）', exact: true }).click();
  const readCalls = () =>
    state.calls.filter((call) =>
      [
        'locode.database.openResourceDraft',
        'locode.database.refreshTables',
        'locode.database.readCachedSchemaBundle',
      ].includes(call.command),
    );
  const beforeReads = structuredClone(readCalls());
  const viewport = page.locator('.react-flow__viewport');
  const beforeStyle = await viewport.getAttribute('style');
  const pane = await page.locator('.react-flow__pane').boundingBox();
  expect(pane).not.toBeNull();
  const start = { x: pane!.x + pane!.width * 0.7, y: pane!.y + pane!.height * 0.3 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 70, start.y + 24, { steps: 10 });
  await expect(viewport).not.toHaveAttribute('style', beforeStyle!);
  const pannedStyle = await viewport.getAttribute('style');
  await page.mouse.up();
  await page.waitForTimeout(650);
  await expect(viewport).toHaveAttribute('style', pannedStyle!);
  await expect(page.locator('.er-canvas-load-status')).toHaveCount(0);
  expect(readCalls()).toEqual(beforeReads);

  await page.getByRole('button', { name: '选择工具（V）', exact: true }).click();
  const beforePositions = await canvasPositions(page);
  const header = await page
    .locator('.react-flow__node[data-id="node-db-a"] .er-table-node__header')
    .boundingBox();
  expect(header).not.toBeNull();
  await page.mouse.move(header!.x + 60, header!.y + 12);
  await page.mouse.down();
  await page.mouse.move(header!.x + 124, header!.y + 44, { steps: 10 });
  await page.mouse.up();
  const movedPositions = await canvasPositions(page);
  expect(movedPositions).not.toEqual(beforePositions);
  await page.waitForTimeout(650);
  expect(await canvasPositions(page)).toEqual(movedPositions);
  expect(readCalls()).toEqual(beforeReads);
});

test('Problems groups current members and locates a hidden table without a structure read', async ({
  page,
}) => {
  const state = await backend(page, false, (bundle) => {
    bundle.metadata.tables = bundle.metadata.tables.filter(
      (table) => table.tableName !== 'OUTSIDE',
    );
    updateFixtureDrift(bundle);
    const drift = bundle.physicalDrift.tables.find((table) => table.tableName === 'ALREADY')!;
    drift.status = 'different';
    bundle.draft.tables.find((table) => table.tableName === 'ORDERS')!.columns = [];
  });
  await page.goto('/er-batch-e2e.html');
  const console = page.getByTestId('host-bottom-panel');
  await expect(console.getByRole('tab', { name: '问题 3', exact: true })).toBeVisible();
  const problems = console.getByRole('region', { name: '问题', exact: true });
  await expect(problems).toContainText('3 张表，3 项问题');
  await expect(problems.getByRole('row')).toHaveCount(4);
  await expect(problems).toContainText('元数据缺失');
  await expect(problems).toContainText('库与元数据不一致');
  await expect(problems).toContainText('草稿没有字段');
  await expect(problems).not.toContainText('PHYSICAL_ONLY');
  await expect(page.locator('.er-table-node[aria-label="OUTSIDE"]')).toHaveCount(0);
  const reads = () =>
    state.calls.filter((call) =>
      [
        'locode.database.openResourceDraft',
        'locode.database.refreshTables',
        'locode.database.readCachedSchemaBundle',
        'locode.database.listPhysicalTables',
      ].includes(call.command),
    );
  const before = structuredClone(reads());
  await problems
    .getByRole('button', { name: '定位 测试数据库 中的表 OUTSIDE', exact: true })
    .click();
  await expect(console.getByRole('tab', { name: '设计', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(
    page.locator('.react-flow__node.selected .er-table-node[aria-label="OUTSIDE"]'),
  ).toBeVisible();
  await console.getByRole('tab', { name: /^问题/ }).click();
  await page.waitForTimeout(650);
  expect(reads()).toEqual(before);
});

test('Problems observes a committed empty field input and clears after local repair', async ({
  page,
}) => {
  const state = await backend(page);
  await page.goto('/er-batch-e2e.html');
  await page.locator('.react-flow__node').filter({ hasText: 'ORDERS' }).click();
  const console = page.getByTestId('host-bottom-panel');
  const before = state.calls.length;
  await page.getByRole('button', { name: '新增字段', exact: true }).click();
  const input = page.locator('.er-table-drawer__rdg input:not([type="checkbox"])');
  await input.fill('');
  await console.getByRole('tab', { name: /^问题/ }).click();
  await expect(console).toContainText('第 2 个字段缺少名称');
  await expect(console).toContainText('包含未保存修改');
  await console.getByRole('tab', { name: '设计', exact: true }).click();
  const emptyCell = page
    .getByRole('row')
    .filter({ has: page.getByRole('gridcell', { name: 'string', exact: true }) })
    .getByRole('gridcell')
    .nth(1);
  await emptyCell.dblclick();
  await input.fill('FIXED_NAME');
  await console.getByRole('tab', { name: /^问题/ }).click();
  await expect(console).toContainText('0 张表，0 项问题');
  expect(
    state.calls.slice(before).filter((call) => call.command.startsWith('locode.database.')),
  ).toEqual([]);
});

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
  await expect(node).toHaveAttribute('aria-description', /^未核验\n/);
  const positions = await canvasPositions(page);
  const readCalls = () =>
    state.calls.filter((call) =>
      [
        'locode.database.openResourceDraft',
        'locode.database.refreshTables',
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
  await expect(node).toHaveAttribute('aria-description', /^已一致\n/);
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
  await expect(node).toHaveAttribute('aria-description', /^已一致\n/);
  const openCount = () =>
    state.calls.filter((call) => call.command === 'locode.database.openResourceDraft').length;
  const opensBeforeDiff = openCount();
  state.onCommand = (command, _payload, bundle) => {
    if (command === 'locode.database.refreshTables')
      markPhysicalReadIncomplete(bundle, 'ORDERS', 'db-b');
  };
  await page.getByRole('button', { name: 'Diff', exact: true }).click();
  const alert = page.locator('.er-canvas-load-status').getByRole('alert');
  await expect(alert).toContainText('表结构读取失败或信息不完整');
  await expect(alert).toContainText('数据库 B');
  await expect(alert).toContainText('ORDERS');
  await expect(node).toHaveAttribute('aria-description', /^未核验\n/);
  const positions = await canvasPositions(page);
  const scans = () =>
    state.calls.filter((call) => call.command === 'locode.database.refreshTables');
  expect(scans()).toHaveLength(1);
  expect(scans()[0]!.payload).toMatchObject({
    targets: [{ resourceId: 'db-b', tableName: 'ORDERS' }],
  });
  await page.waitForTimeout(600);
  expect(scans()).toHaveLength(1);
  expect(openCount()).toBe(opensBeforeDiff);
  state.onCommand = (command, _payload, bundle) => {
    if (command === 'locode.database.refreshTables')
      Object.assign(bundle, structuredClone(cleanBundle));
  };
  await alert.getByRole('button', { name: '重试', exact: true }).click();
  await expect(alert).toHaveCount(0);
  await expect(node).toHaveAttribute('aria-description', /^已一致\n/);
  expect(scans()).toHaveLength(2);
  expect(scans()[1]!.payload).toEqual(scans()[0]!.payload);
  expect(openCount()).toBe(opensBeforeDiff);
  expect(await canvasPositions(page)).toEqual(positions);
});

test('physical drift keeps canvas and operation status consistent without a repeated details summary', async ({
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
  await expect(node).toHaveAttribute('aria-description', /^库与元数据不一致\n/);
  await expect(node).toHaveClass(/er-table-node--structure-db_meta_different/);
  const scanCount = () =>
    state.calls.filter((call) => call.command === 'locode.database.refreshTables').length;
  const scansBeforeInspecting = scanCount();
  await expect(node).toHaveAttribute('aria-description', /草稿.*元数据.*一致/);
  await node.locator('.er-table-node__title-main').click();
  await expect(page.getByRole('region', { name: '表详情' })).toBeVisible();
  expect(scanCount()).toBe(scansBeforeInspecting);
  await page.getByRole('button', { name: '反向工程 (2)', exact: true }).click();
  const panel = page.getByRole('dialog', { name: '批量反向工程表' });
  const row = panel
    .getByRole('row')
    .filter({ has: page.getByRole('checkbox', { name: '选择表 ALREADY', exact: true }) });
  await expect(row).toContainText('库与元数据不一致');
  await expect(row).toContainText('已发布');
  expect(scanCount()).toBe(scansBeforeInspecting);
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
  expect((await errorRow.boundingBox())!.height).toBeLessThan(160);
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

for (const viewport of [
  { width: 1024, height: 768 },
  { width: 560, height: 720 },
]) {
  test(`SQL failure details and partial receipts remain usable at ${viewport.width}x${viewport.height}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    const state = await backend(page);
    state.failOrders = true;
    state.failOutside = false;
    await page.goto('/er-batch-e2e.html');
    await page.getByRole('button', { name: '发布 (2)', exact: true }).click();
    const panel = page.getByRole('dialog', { name: '发布', exact: true });
    await panel.getByRole('combobox', { name: '操作范围' }).selectOption('database');
    await panel.getByRole('button', { name: '预览变更（2）' }).click();
    const confirm = panel.getByRole('button', { name: '确认发布（2）' });
    await expectDialogInsideViewport(page, panel, confirm);
    await confirm.click();
    await expect(panel).toContainText('成功 1 · 跳过 0 · 失败 1 · 待核实 0');
    expect(
      state.calls
        .filter((call) => call.command === 'locode.database.publishTable')
        .map((call) => call.payload.tableId),
    ).toEqual(['remote-orders', 'remote-outside']);
    await page.screenshot({ path: testInfo.outputPath(`sql-results-${viewport.width}.png`) });
    const failedRow = panel
      .getByRole('row')
      .filter({ has: page.getByRole('checkbox', { name: '选择表 ORDERS', exact: true }) });
    await expect(failedRow).toContainText('Column "SYSDATE" not found; SQL statement:');
    await failedRow.getByText('查看执行详情', { exact: true }).click();
    const details = failedRow.locator('.er-table-operations__receipt');
    await expect(details).toContainText('fixture-db');
    await expect(details).toContainText('remote-orders');
    await expect(details).toContainText('attempt-remote-orders');
    await expect(details.getByLabel('数据库错误详情')).toContainText(
      'ALTER TABLE ORDERS ADD CREATED_AT TIMESTAMP DEFAULT sysdate',
    );
    await details.getByText('已执行 SQL（1）', { exact: true }).click();
    await expect(
      details.getByText('CREATE TABLE ORDERS (ID INT PRIMARY KEY)', { exact: true }),
    ).toBeVisible();
    await details.getByText('未完成 SQL（1）', { exact: true }).click();
    await expect(details.locator('details').filter({ hasText: '未完成 SQL（1）' })).toContainText(
      'ALTER TABLE ORDERS ADD CREATED_AT TIMESTAMP DEFAULT sysdate',
    );
    await expectDialogInsideViewport(
      page,
      panel,
      panel.getByRole('button', { name: '关闭批量操作', exact: true }),
    );
    await panel.locator('.ant-table-body').evaluate((body) => {
      body.scrollTop = 0;
    });
    await details.evaluate((receipt) => {
      receipt.scrollTop = 0;
    });
    await page.screenshot({ path: testInfo.outputPath(`sql-receipt-${viewport.width}.png`) });
  });
}

test('an unknown publication allows later tables to finish but is excluded from another selection', async ({
  page,
}) => {
  const state = await backend(page);
  state.failOrders = true;
  state.failOutside = false;
  state.publicationStatus = 'unknown';
  await page.goto('/er-batch-e2e.html');
  await page.getByRole('button', { name: '发布 (2)', exact: true }).click();
  const panel = page.getByRole('dialog', { name: '发布', exact: true });
  await panel.getByRole('combobox', { name: '操作范围' }).selectOption('database');
  await panel.getByRole('button', { name: '预览变更（2）' }).click();
  await panel.getByRole('button', { name: '确认发布（2）' }).click();
  await expect(panel).toContainText('成功 1 · 跳过 0 · 失败 0 · 待核实 1');
  await expect(panel.getByRole('checkbox', { name: '选择表 ORDERS', exact: true })).toBeDisabled();
  await panel.getByRole('button', { name: '刷新状态', exact: true }).click();
  await expect(panel.getByRole('checkbox', { name: '选择表 ORDERS', exact: true })).toBeDisabled();
  await panel.getByRole('button', { name: '选择全部待发布表', exact: true }).click();
  await expect(panel.getByRole('button', { name: '预览变更（0）' })).toBeDisabled();
  expect(
    state.calls
      .filter((call) => call.command === 'locode.database.publishTable')
      .map((call) => call.payload.tableId),
  ).toEqual(['remote-orders', 'remote-outside']);
});

test('database-only members are excluded from group repairs and remain selectable for database import', async ({
  page,
}) => {
  const state = await backend(page, false, (bundle) => {
    bundle.draft.tables = bundle.draft.tables.filter((table) => table.tableName !== 'ALREADY');
    bundle.metadata.tables = bundle.metadata.tables.filter(
      (table) => table.tableName !== 'ALREADY',
    );
    updateFixtureDrift(bundle);
  });
  await page.goto('/er-batch-e2e.html');
  const member = page.locator('.er-table-node[aria-label="ALREADY"]');
  await expect(member).toHaveAttribute('aria-description', /^仅数据库存在\n/);
  await member.locator('.er-table-node__title-main').click();
  await expect(
    page.getByRole('region', { name: '表详情' }).getByRole('button', { name: /同\s*步/ }),
  ).toHaveCount(0);
  const before = state.calls.length;
  await page.getByRole('button', { name: '反向工程 (1)', exact: true }).click();
  const panel = page.getByRole('dialog', { name: '批量反向工程表' });
  await expect(panel.getByRole('combobox', { name: '操作范围' })).toHaveValue('view');
  await expect(panel.getByRole('checkbox', { name: '选择表 ALREADY', exact: true })).toHaveCount(0);
  await panel.getByRole('combobox', { name: '操作范围' }).selectOption('selected');
  await expect(panel.getByRole('checkbox', { name: '选择表 ALREADY', exact: true })).toHaveCount(0);
  expect(
    state.calls.slice(before).some((call) => call.command === 'locode.database.refreshTables'),
  ).toBe(false);
  await panel.getByRole('combobox', { name: '操作范围' }).selectOption('database');
  const candidate = panel.getByRole('checkbox', { name: '选择表 ALREADY', exact: true });
  await expect(candidate).toBeEnabled();
  await expect(candidate).not.toBeChecked();
  await candidate.check();
  await expect(candidate).toBeChecked();
  await expect(panel.getByRole('button', { name: '确认反向工程（1）' })).toBeDisabled();
  expect(
    state.calls.filter((call) => call.command === 'locode.database.listPhysicalTables').at(-1)
      ?.payload.resourceId,
  ).toBe('fixture-db');
});

test('reverse engineering includes physical-only tables without overwriting drafts', async ({
  page,
}) => {
  const state = await backend(page);
  await page.goto('/er-batch-e2e.html');
  await page.getByRole('button', { name: '反向工程 (2)', exact: true }).click();
  const panel = page.getByRole('dialog', { name: '批量反向工程表' });
  await expect(
    panel.getByRole('checkbox', { name: '选择表 PHYSICAL_ONLY', exact: true }),
  ).toHaveCount(0);
  await panel.getByRole('combobox', { name: '操作范围' }).selectOption('database');
  await expect(
    panel.getByRole('checkbox', { name: '选择表 PHYSICAL_ONLY', exact: true }),
  ).not.toBeChecked();
  await expect(panel.getByRole('button', { name: '确认反向工程（0）' })).toBeDisabled();
  await panel.getByRole('button', { name: '选择全部待反向工程表', exact: true }).click();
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
  expect(state.calls.slice(before).some((c) => c.command === 'locode.database.refreshTables')).toBe(
    false,
  );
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
