import { expect, test, type Page, type Locator } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 960 } });
test.setTimeout(60_000);

async function openData(page: Page, query = '') {
  await page.goto('/er-data-e2e.html?delay=0' + query);
  await page.locator('.react-flow__node').filter({ hasText: 'CUSTOMER_ACCOUNT' }).click();
  await page.getByRole('tab', { name: '表数据' }).click();
  const panel = page.locator('.er-table-data');
  await expect(panel.locator('[data-field="customerName"]').first()).toContainText(
    '南京星河有限公司',
  );
  return panel;
}
async function change(panel: Locator, field: string, value: string, index = 0) {
  await panel
    .locator('[data-data-cell][data-field="' + field + '"]')
    .nth(index)
    .dblclick();
  await panel.getByLabel(field + ' 值', { exact: true }).fill(value);
  await panel.getByLabel(field + ' 值', { exact: true }).press('Enter');
}
async function assertViewport(panel: Locator) {
  await expect
    .poll(async () =>
      panel.evaluate((element) => {
        const body = element.querySelector('.ant-table-body')!;
        const grid = element.querySelector('.er-table-data__grid')!;
        const footer = element.querySelector('.er-table-data__savebar')!;
        const rect = body.getBoundingClientRect();
        return (
          rect.height > 60 &&
          rect.bottom <= grid.getBoundingClientRect().bottom + 1 &&
          rect.bottom <= footer.getBoundingClientRect().top &&
          body.scrollHeight > body.clientHeight
        );
      }),
    )
    .toBe(true);
  const pagination = await panel.locator('.er-table-data__pagination').boundingBox();
  const rect = await panel.boundingBox();
  expect(pagination!.y + pagination!.height).toBeLessThanOrEqual(rect!.y + rect!.height + 1);
}

test('bounded grid keeps scrollbars/footer visible and three colored actions equally spaced', async ({
  page,
}) => {
  const panel = await openData(page);
  await assertViewport(panel);
  const actions = panel.locator('.er-table-data__row-actions').first();
  const styles = await actions.locator('button').evaluateAll((buttons) =>
    buttons.map((button) => ({
      width: button.getBoundingClientRect().width,
      color: getComputedStyle(button).color,
    })),
  );
  expect(new Set(styles.map((button) => button.color)).size).toBe(3);
  expect(
    Math.max(...styles.map((b) => b.width)) - Math.min(...styles.map((b) => b.width)),
  ).toBeLessThan(1);
  await expect
    .poll(() =>
      panel.locator('.ant-table-body').evaluate((body) => body.scrollWidth > body.clientWidth),
    )
    .toBe(true);
  const footerY = (await panel.locator('.er-table-data__savebar').boundingBox())!.y;
  await panel.locator('.ant-table-body').evaluate((body) => {
    body.scrollTop = body.scrollHeight;
    body.scrollLeft = body.scrollWidth;
  });
  expect((await panel.locator('.er-table-data__savebar').boundingBox())!.y).toBe(footerY);
  await expect(actions.getByRole('button', { name: '编辑记录' })).toBeVisible();
  const console = page.getByTestId('host-bottom-panel');
  await expect(console.getByRole('tab').first()).toHaveText(/问题/);
  await expect(console.getByRole('tab').nth(1)).toHaveText('设计');
  await expect(console.getByRole('region', { name: '表详情' })).toBeVisible();
  await expect(page.locator('.editor-drawer, .editor-drawer__resize-handle')).toHaveCount(0);
  await expect(page.locator('.er-design-details__header')).toHaveCount(0);
  await expect(console.getByRole('button', { name: '关闭底部面板', exact: true })).toBeVisible();
  await assertViewport(panel);
  await page.screenshot({ path: 'test-results/er-data-grid-light.png' });
  await page.getByRole('tab', { name: '表结构', exact: true }).click();
  await page.screenshot({ path: 'test-results/er-design-console.png' });
});

test('inline multi-row edits persist across ER tabs and save directly once', async ({ page }) => {
  const panel = await openData(page);
  await change(panel, 'customerName', '行内编辑客户');
  await change(panel, 'balance', '1234567890.25', 1);
  await expect(panel.getByRole('status')).toContainText('修改 2');
  await page.getByTestId('host-bottom-panel').getByRole('tab', { name: /^问题/ }).click();
  await expect(panel).toHaveCount(0);
  await page
    .getByTestId('host-bottom-panel')
    .getByRole('tab', { name: '设计', exact: true })
    .click();
  await expect(panel.getByRole('status')).toContainText('修改 2');
  await page.getByRole('tab', { name: 'DDL', exact: true }).click();
  await page.getByRole('tab', { name: '表数据' }).click();
  await expect(panel.locator('[data-field="customerName"]').first()).toContainText('行内编辑客户');
  await assertViewport(panel);
  await panel.getByRole('button', { name: '保存修改' }).click();
  await expect(panel.getByRole('status')).toContainText('已保存 2 条修改');
  await panel.getByRole('button', { name: '刷新数据' }).click();
  await expect(panel.locator('[data-field="customerName"]').first()).toContainText('行内编辑客户');
  await expect.poll(() => page.getByTestId('mutation-log').textContent()).toContain('customerName');
  const writes = JSON.parse((await page.getByTestId('mutation-log').textContent())!);
  expect(writes).toHaveLength(2);
  expect(writes[0].payload.primaryKey).toEqual({ tenantCode: '江苏', customerId: 'C001' });
  expect(writes[1].payload.values).toEqual({ balance: '1234567890.25' });
});

test('side viewer edits JSON without a modal and supports resizing, dark theme and narrow layout', async ({
  page,
}) => {
  const panel = await openData(page);
  await panel.getByRole('button', { name: '查看记录' }).first().click();
  const details = panel.getByRole('complementary', { name: '记录详情' });
  await expect(details).toContainText('9007199254740993');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await details.getByRole('button', { name: /客户配置/ }).click();
  await details.getByRole('button', { name: '编辑值' }).click();
  await details
    .getByLabel('profile 值', { exact: true })
    .fill('{"externalId":9007199254740995,"region":"江苏"}');
  await details.getByRole('button', { name: '应用到表格' }).click();
  await expect(panel.getByRole('status')).toContainText('修改 1');
  const width = (await details.boundingBox())!.width;
  await panel.getByRole('separator', { name: '调整详情宽度' }).press('ArrowLeft');
  expect((await details.boundingBox())!.width).toBeGreaterThan(width);
  await page.getByRole('button', { name: '切换深色' }).click();
  // Wait for the theme's color transition before checking contrast/capturing the result.
  await expect(panel.locator('.ant-table-row .ant-table-cell').first()).toHaveCSS(
    'background-color',
    'rgb(31, 36, 48)',
  );
  await expect(panel.locator('.ant-table-thead th').first()).toHaveCSS(
    'background-color',
    'rgb(38, 44, 57)',
  );
  await assertViewport(panel);
  await page.screenshot({ path: 'test-results/er-data-detail-dark.png', animations: 'disabled' });
  await page.setViewportSize({ width: 640, height: 1000 });
  await expect(panel.locator('.er-table-data__body')).toHaveClass(/is-narrow/);
  await assertViewport(panel);
  await expect(details).toBeVisible();
  await details.getByRole('button', { name: '关闭详情' }).click();
  await panel.getByRole('button', { name: '保存修改' }).click();
  await expect(panel.getByRole('status')).toContainText('已保存 1 条修改');
  const writes = JSON.parse((await page.getByTestId('mutation-log').textContent())!);
  expect(writes[0].payload.values.profile).toBe('{"externalId":9007199254740995,"region":"江苏"}');
});

test('table switch and clearing canvas selection offer stay/discard/save before leaving', async ({
  page,
}) => {
  const panel = await openData(page);
  await change(panel, 'customerName', '离开保护');
  await page.locator('.react-flow__node').filter({ hasText: 'BIZ_ORDERS' }).click();
  const confirm = page.getByRole('dialog', { name: '还有未保存的数据修改' });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: '继续编辑' }).click();
  await expect(panel.locator('[data-field="customerName"]').first()).toContainText('离开保护');
  await page.locator('.react-flow__node').filter({ hasText: 'BIZ_ORDERS' }).click();
  await confirm.getByRole('button', { name: '放弃修改' }).click();
  await expect(page.locator('.react-flow__node.selected')).toContainText('BIZ_ORDERS');
  await page.locator('.react-flow__node').filter({ hasText: 'CUSTOMER_ACCOUNT' }).click();
  await page.getByRole('tab', { name: '表数据' }).click();
  await expect(panel.locator('[data-field="customerName"]').first()).toContainText(
    '南京星河有限公司',
  );
  await change(panel, 'customerName', '关闭前保存');
  await page.locator('.react-flow__pane').click({ position: { x: 10, y: 100 } });
  await confirm.getByRole('button', { name: '保存后离开' }).click();
  await expect(page.getByRole('region', { name: '表详情' })).toHaveCount(0);
  await expect
    .poll(async () => JSON.parse((await page.getByTestId('mutation-log').textContent())!).length)
    .toBe(1);
});

test('partial failure retries remaining rows and staged delete is undoable', async ({ page }) => {
  const panel = await openData(page, '&mutationFailure=2');
  await change(panel, 'customerName', '先保存', 0);
  await change(panel, 'customerName', '后重试', 1);
  await panel.getByRole('button', { name: '删除记录' }).nth(2).click();
  await panel.getByRole('button', { name: '撤销删除' }).click();
  await expect(panel.getByRole('status')).toContainText('删除 0');
  await panel.getByRole('button', { name: '保存修改' }).click();
  await expect(panel.getByRole('alert')).toContainText('模拟字段校验失败');
  await panel.getByRole('button', { name: '保存修改' }).click();
  await expect(panel.getByRole('status')).toContainText('已保存 1 条修改');
  const writes = JSON.parse((await page.getByTestId('mutation-log').textContent())!);
  expect(
    writes.map(
      (write: { payload: { primaryKey: { customerId: string } } }) =>
        write.payload.primaryKey.customerId,
    ),
  ).toEqual(['C001', 'C002', 'C002']);
});
