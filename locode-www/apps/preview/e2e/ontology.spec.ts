import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
test.describe.configure({ timeout: 90_000 });
async function open(page: Page) {
  await page.goto('/ontology-e2e.html');
  await expect(page.locator('.ontology-node')).toHaveCount(2);
  await expect(page.getByText('模型概况', { exact: true })).toBeVisible();
}
const viewportTransform = (page: Page) =>
  page.locator('.ontology-flow .react-flow__viewport').getAttribute('style');

test('field editing, shared history, JSON and file switches retain context', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1366, height: 768 });
  await open(page);
  await page.getByTitle('申请数量 · quantity · 点击编辑').click();
  const grid = page.getByRole('grid', { name: '对象字段' });
  await expect(grid).toBeVisible();
  const input = grid.locator('input:not([type=checkbox])');
  await expect(input).toBeVisible();
  await input.fill('出库数量');
  await input.press('Enter');
  await expect(page.getByTitle('出库数量 · quantity · 点击编辑')).toBeAttached();
  await page.getByRole('button', { name: '验收撤销' }).click();
  await expect(page.getByTitle('申请数量 · quantity · 点击编辑')).toBeAttached();
  await page.getByRole('button', { name: '验收重做' }).click();
  await expect(page.getByTitle('出库数量 · quantity · 点击编辑')).toBeAttached();
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  const before = await viewportTransform(page);
  await page.getByText('高级规则 · JSON', { exact: true }).click();
  const source = page.getByRole('textbox', { name: '文档 JSON' });
  await expect(source).toContainText('');
  expect(JSON.parse(await source.inputValue()).objects[1].properties[4]['x-custom']).toEqual({
    preserved: true,
  });
  await page.getByRole('button', { name: '返回模型画布' }).click();
  await expect.poll(() => viewportTransform(page)).toBe(before);
  await page.getByText('第二个模型', { exact: true }).click();
  await expect(page.getByText('模型概况', { exact: true })).toBeVisible();
  await page.getByText('库存本体论', { exact: true }).click();
  await expect(page.getByText('对象属性', { exact: true })).toBeVisible();
  await expect.poll(() => viewportTransform(page)).toBe(before);
  expect(errors).toEqual([]);
});

test('relationship modal cancellation, Esc, ID validation and read-only feedback', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: '新增关系' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('ID', { exact: true }).fill('newLink');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: '新增关系' })).toBeFocused();
  await page.getByRole('button', { name: '新增对象', exact: true }).click();
  await dialog.getByLabel('ID', { exact: true }).fill('outboundLine');
  await dialog.getByLabel('名称', { exact: true }).fill('重复对象');
  await dialog.getByRole('button', { name: '确认', exact: true }).click();
  await expect(dialog.getByText('ID 已存在')).toBeVisible();
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await page.getByLabel('只读验收').check();
  await expect(page.getByRole('button', { name: '新增对象', exact: true })).toBeDisabled();
  await page.getByTitle('申请数量 · quantity · 点击编辑').click();
  await expect(page.getByRole('grid', { name: '对象字段' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'quantity 必填' })).toBeDisabled();
});

test('visual matrix and ER/Gateway comparison', async ({ page }) => {
  test.setTimeout(240_000);
  mkdirSync('/tmp/ontology-visual', { recursive: true });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await open(page);
  for (const width of [1366, 1920])
    for (const theme of ['light', 'dark', 'cursor', 'webstorm-dark']) {
      await page.setViewportSize({ width, height: width === 1366 ? 768 : 1080 });
      await page.getByLabel('验收主题').selectOption(theme);
      const shot = async (state: string) => {
        if (await page.locator('.ontology-dialog').count()) {
          await expect(page.locator('.ontology-dialog')).not.toHaveClass(/zoom-(enter|appear)/);
          await expect(page.locator('.ontology-dialog')).toHaveCSS('opacity', '1');
        }
        await page.screenshot({
          animations: 'disabled',
          path: `/tmp/ontology-visual/${width}-${theme}-${state}.png`,
        });
      };
      await page.getByLabel('本体论画布', { exact: true }).focus();
      await page.keyboard.press('Escape');
      await expect(page.getByText('模型概况', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Fit View (Shift+1)', exact: true }).click();
      await expect
        .poll(() =>
          page
            .locator('.ontology-inspector .ant-input')
            .first()
            .evaluate((el) => getComputedStyle(el).backgroundColor),
        )
        .toBe(
          (
            {
              light: 'rgb(255, 255, 255)',
              dark: 'rgb(9, 9, 11)',
              cursor: 'rgb(30, 30, 36)',
              'webstorm-dark': 'rgb(43, 45, 48)',
            } as Record<string, string>
          )[theme],
        );
      await shot('overview');
      await page.getByTitle('申请数量 · quantity · 点击编辑').click();
      await expect(page.getByRole('grid', { name: '对象字段' })).toBeVisible();
      await shot('fields');
      await page.getByRole('button', { name: '关闭', exact: true }).click();
      await shot('selected');
      await page.getByRole('button', { name: '新增关系' }).click();
      await expect(page.getByRole('dialog').getByLabel('ID', { exact: true })).toBeVisible();
      await shot('relation');
      await page.getByRole('dialog').getByRole('button', { name: '确认', exact: true }).click();
      await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
      await shot('error');
      await page.keyboard.press('Escape');
      await page.getByLabel('只读验收').check();
      await expect(page.getByRole('button', { name: '新增关系' })).toBeDisabled();
      await shot('readonly');
      await page.getByLabel('只读验收').uncheck();
      await page.getByText('库存 ER', { exact: true }).click();
      await expect(page.locator('.react-flow__node').first()).toBeVisible();
      await page.locator('.react-flow__node').first().dblclick();
      await expect(page.getByRole('separator', { name: '调整抽屉高度' })).toBeVisible();
      await shot('er-fields');
      await page.getByText('出库接口', { exact: true }).click();
      await expect(page.locator('.gateway-canvas').first()).toBeVisible();
      await page.locator('.gateway-canvas .react-flow__node').first().click();
      await shot('gateway');
      await page.getByText('库存本体论', { exact: true }).click();
      await expect(page.locator('.ontology-node')).toHaveCount(2);
    }
  expect(errors).toEqual([]);
});

test('Inspector yields docked AI space, honors manual reopening, and preserves the conversation', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await open(page);
  const restore = page.getByRole('button', { name: 'AI 已临时收起 · 恢复' });
  await expect(restore).toBeVisible();
  await expect(restore).toHaveCSS('position', 'absolute');
  expect((await restore.boundingBox())!.y).toBeGreaterThan(650);
  await expect(page.getByLabel('AI 会话')).toBeHidden();
  await restore.click();
  await page.getByLabel('AI 会话').fill('保留我的会话');
  await page.getByRole('button', { name: '打开属性栏' }).click();
  await expect(page.getByLabel('AI 会话')).toBeVisible();
  await page.getByRole('button', { name: '切换检查器' }).click();
  await expect(page.getByLabel('AI 会话')).toHaveValue('保留我的会话');
  await page.getByRole('button', { name: '打开属性栏' }).click();
  await expect(restore).toBeVisible();
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect(page.getByLabel('AI 会话')).toHaveValue('保留我的会话');
  await page.getByRole('button', { name: /浮动.*AI|弹出.*AI/ }).click();
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.getByRole('button', { name: '打开属性栏' }).click();
  await expect(page.getByLabel('AI 会话')).toBeVisible();
  await expect(restore).toBeHidden();
});

test('layers restore selection and existing semantic rules share host history', async ({
  page,
}) => {
  await open(page);
  await page.locator('.ontology-node__header').first().click();
  await expect(page.getByText('对象属性', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: '语义图层' }).click();
  await page.getByText('业务动作', { exact: true }).click();
  await page.locator('.ontology-flow .react-flow__node[data-id="actions:0"]').click();
  await expect(page.getByLabel('动作名称')).toBeVisible();
  await page.getByLabel('动作名称').fill('发起审批');
  await page.getByRole('button', { name: '验收撤销' }).click();
  await expect(page.getByLabel('动作名称')).toHaveValue('提交审批');
  await page.getByRole('combobox', { name: '语义图层' }).click();
  await page.getByText('对象与关系', { exact: true }).click();
  await expect(page.getByText('对象属性', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: '语义图层' }).click();
  await page.getByText('业务动作', { exact: true }).click();
  await expect(page.getByText('动作属性', { exact: true })).toBeVisible();
});

test('multi-selection copy/paste confirms explicit endpoint mapping once', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await page.locator('.ontology-node__header').first().click();
  await page
    .locator('.ontology-node__header')
    .nth(1)
    .click({ modifiers: ['Shift'] });
  await expect(page.locator('.ontology-flow .react-flow__node.selected')).toHaveCount(2);
  await page.getByLabel('本体论画布', { exact: true }).focus();
  await page.keyboard.press('Control+c');
  await expect
    .poll(
      async () =>
        JSON.parse(await page.evaluate(() => navigator.clipboard.readText())).objects.length,
    )
    .toBe(2);
  const copied = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
  expect(copied.links).toHaveLength(1);
  expect(copied.actions).toBeUndefined();
  await page.keyboard.press('Control+v');
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('对象 1 新 ID').fill('requestCopy');
  await dialog.getByLabel('对象 2 新 ID').fill('lineCopy');
  await dialog.getByLabel('已核对新 ID、关系端点和扩展原文').check();
  await dialog.getByRole('button', { name: '确认', exact: true }).click();
  await expect(page.locator('.ontology-node')).toHaveCount(4);
  await page.getByText('高级规则 · JSON', { exact: true }).click();
  const result = JSON.parse(await page.getByLabel('文档 JSON').inputValue());
  expect(result.links[1]).toMatchObject({ from: 'requestCopy', to: 'lineCopy' });
  expect(result.actions).toHaveLength(1);
  await page.getByRole('button', { name: '验收撤销' }).click();
  expect(JSON.parse(await page.getByLabel('文档 JSON').inputValue()).objects).toHaveLength(2);
});

test('canvas shortcuts, drawer resizing and drag-to-connect preserve document boundaries', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await open(page);
  const canvas = page.getByLabel('本体论画布', { exact: true });
  const sourceHandle = page.locator('.ontology-flow .react-flow__handle.source').first();
  const targetHandle = page.locator('.ontology-flow .react-flow__handle.target').nth(1);
  await sourceHandle.dragTo(targetHandle);
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('ID', { exact: true }).fill('confirmedLink');
  await dialog.getByLabel('名称', { exact: true }).fill('确认的关系');
  await dialog.getByRole('button', { name: '确认', exact: true }).click();
  await page.getByText('高级规则 · JSON', { exact: true }).click();
  expect(JSON.parse(await page.getByLabel('文档 JSON').inputValue()).links[1]).toMatchObject({
    id: 'confirmedLink',
    from: 'outboundRequest',
    to: 'outboundLine',
  });
  await page.getByRole('button', { name: '验收撤销' }).click();
  expect(JSON.parse(await page.getByLabel('文档 JSON').inputValue()).links).toHaveLength(1);
  await page.getByRole('button', { name: '返回模型画布' }).click();
  await page.getByTitle('申请数量 · quantity · 点击编辑').click();
  const drawer = page.getByRole('region', { name: '字段详情抽屉' });
  const resize = page.getByRole('separator', { name: '调整抽屉高度' });
  const initialHeight = await resize.getAttribute('aria-valuenow');
  await resize.focus();
  await page.keyboard.press('ArrowUp');
  await expect(resize).toHaveAttribute('aria-valuenow', String(Number(initialHeight) + 24));
  await expect(drawer).toBeVisible();
  const beforeClose = await viewportTransform(page);
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await expect.poll(() => viewportTransform(page)).toBe(beforeClose);
  await canvas.focus();
  await page.keyboard.press('h');
  const pane = page.locator('.ontology-flow .react-flow__pane');
  const bounds = (await pane.boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width - 70, bounds.y + 60);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width - 160, bounds.y + 120, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => viewportTransform(page)).not.toBe(beforeClose);
  const panned = await viewportTransform(page);
  await page.keyboard.press('Shift+Digit1');
  await expect.poll(() => viewportTransform(page)).not.toBe(panned);
  await page.keyboard.press('v');
});
