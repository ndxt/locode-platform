import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
test.describe.configure({ timeout: 90_000 });
async function open(page: Page, validation = false) {
  await page.goto(`/ontology-e2e.html${validation ? '?validation=1' : ''}`);
  await expect(page.locator('.react-flow__node-businessObject')).toHaveCount(2);
  await expect(page.getByText('模型概况', { exact: true })).toBeVisible();
}
async function validationTransport(page: Page) {
  const state = {
    fail: false,
    moduleWarning: false,
    requests: [] as Array<{ fileId: string; content: string }>,
  };
  await page.route('**/__ontology-fixture__/app/ontology/draft/validate/**', async (route) => {
    const input = route.request().postDataJSON() as { fileId: string; content: string };
    state.requests.push(input);
    if (state.fail) {
      await route.abort('failed');
      return;
    }
    let definition: Record<string, unknown> = {};
    const diagnostics: Array<Record<string, unknown>> = [];
    try {
      definition = typeof input.content === 'string' ? JSON.parse(input.content) : input.content;
    } catch {
      diagnostics.push({
        severity: 'error',
        code: 'ONT-SCH-101',
        path: '$',
        localPath: '$',
        fileId: input.fileId,
        message: '统一服务：JSON 无法解析',
      });
    }
    const firstLink = Array.isArray(definition.links)
      ? (definition.links[0] as { to?: unknown } | undefined)
      : undefined;
    if (firstLink?.to === 'missingObject')
      diagnostics.push({
        severity: 'error',
        code: 'ONT-REF-202',
        path: '$.links[0].to',
        localPath: '$.links[0].to',
        fileId: input.fileId,
        message: '统一服务：关联目标不存在',
      });
    if (state.moduleWarning)
      diagnostics.push({
        severity: 'warning',
        code: 'ONT-BIND-120',
        path: 'objects.external',
        localPath: '$.objects[0]',
        fileId: 'external',
        message: '其他分组的需求内容已变化',
      });
    await route.fulfill({
      json: {
        rulesVersion: 'tracking-1',
        inputHash: JSON.stringify(input),
        generation: '7',
        draftRevisions: { '': 1 },
        definition,
        diagnostics,
        sources: [
          {
            fileId: input.fileId,
            name: input.fileId === 'ontology' ? '库存本体论' : '第二个模型',
            group: '',
            definition,
          },
          {
            fileId: 'external',
            name: '其他分组',
            group: 'shared',
            definition: { objects: [{ id: 'external' }] },
          },
        ],
      },
    });
  });
  return state;
}
const viewportTransform = (page: Page) =>
  page.locator('.ontology-flow .react-flow__viewport').getAttribute('style');

test('narrow console keeps labels on one line and scrolls tabs without hiding window controls', async ({
  page,
}) => {
  await open(page);
  await page.getByTitle('申请数量 · quantity · 点击编辑').click();
  const panel = page.getByTestId('host-bottom-panel');
  await panel.evaluate((element) => {
    element.style.width = '320px';
  });
  const tablist = panel.getByRole('tablist');
  await expect(panel.getByRole('tab', { name: '设计', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  const metrics = await tablist.evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
    labels: Array.from(element.querySelectorAll<HTMLElement>('[role=tab]')).map((tab) => ({
      whiteSpace: getComputedStyle(tab).whiteSpace,
      flexShrink: getComputedStyle(tab).flexShrink,
      top: tab.getBoundingClientRect().top,
      height: tab.getBoundingClientRect().height,
    })),
  }));
  expect(metrics.scrollWidth).toBeGreaterThan(metrics.clientWidth);
  expect(new Set(metrics.labels.map((label) => label.top)).size).toBe(1);
  for (const label of metrics.labels) {
    expect(label.whiteSpace).toBe('nowrap');
    expect(label.flexShrink).toBe('0');
    expect(label.height).toBeLessThanOrEqual(36);
  }
  await panel.getByRole('tab', { name: '版本管理', exact: true }).click();
  const panelBounds = (await panel.boundingBox())!;
  for (const name of ['最大化控制台', '关闭底部面板']) {
    const button = panel.getByRole('button', { name, exact: true });
    await expect(button).toBeVisible();
    const bounds = (await button.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(panelBounds.x);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(panelBounds.x + panelBounds.width);
  }
});

test('model issues follow unsaved content in the console and leave the canvas clear', async ({
  page,
}, testInfo) => {
  const backend = await validationTransport(page);
  await open(page, true);
  await page.getByTitle('申请数量 · quantity · 点击编辑').click();
  const panel = page.getByTestId('host-bottom-panel');
  await expect(panel.getByRole('tab', { name: /^校验与发布/ })).toBeVisible();
  await panel.getByRole('tab', { name: /^校验与发布/ }).click();
  await expect(page.locator('.ontology-graph-issues')).toHaveCount(0);
  const original = await source(page);
  const current = structuredClone(original);
  current.links[0].to = 'missingObject';
  const json = page.getByRole('textbox', { name: '文档 JSON' });
  await json.fill(JSON.stringify(current, null, 2));
  await expect(panel.getByText('统一服务：关联目标不存在', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: '返回模型画布' }).click();
  await expect(page.locator('.ontology-graph-issues')).toHaveCount(0);
  await expect(page.getByText(/^模型问题/)).toHaveCount(0);
  expect(
    (await panel.getByRole('tab').allTextContents()).map((label) =>
      label.replace(/\s*\d+$/, '').trim(),
    ),
  ).toEqual(['设计', '校验与发布', '文件资源', '版本管理']);
  await expect(panel.getByRole('tab', { name: /^问题/ })).toHaveCount(0);
  await expect(panel.getByText('统一服务：关联目标不存在', { exact: false })).toBeVisible();
  await expect(panel.getByText('ONT-REF-202', { exact: false })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('ontology-console-validation.png') });
  await page.getByText('第二个模型', { exact: true }).click();
  await expect(panel.getByText('统一服务：关联目标不存在', { exact: false })).toHaveCount(0);
  await page.getByText('库存本体论', { exact: true }).click();
  await expect(panel.getByText('统一服务：关联目标不存在', { exact: false })).toBeVisible();
  await source(page);
  await json.fill(JSON.stringify(original, null, 2));
  await expect(panel.getByText('统一服务：关联目标不存在', { exact: false })).toHaveCount(0);
  expect(
    backend.requests.some(
      (request) => JSON.parse(request.content).links?.[0]?.to === 'missingObject',
    ),
  ).toBe(true);
  expect(backend.requests.length).toBeLessThan(15);
});

test('validation report retains module filtering, raw parse errors and stale failure state', async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const backend = await validationTransport(page);
  backend.moduleWarning = true;
  await open(page, true);
  await page.getByTitle('申请数量 · quantity · 点击编辑').click();
  const panel = page.getByTestId('host-bottom-panel');
  await panel.getByRole('tab', { name: /^校验与发布/ }).click();
  await expect(panel.getByText('当前文件 0 条 / 模块 1 条')).toBeVisible();
  await panel.getByLabel('检查范围').selectOption('module');
  await expect(panel.getByText('其他分组的需求内容已变化', { exact: false })).toBeVisible();
  await panel.getByRole('tab', { name: '设计', exact: true }).click();
  await panel.getByRole('tab', { name: /^校验与发布/ }).click();
  await expect(panel.getByLabel('检查范围')).toHaveValue('module');
  await expect(panel.getByText('其他分组的需求内容已变化', { exact: false })).toBeVisible();
  backend.fail = true;
  await panel.getByRole('button', { name: '技术检查', exact: true }).click();
  await expect(panel.getByText('检查失败，旧结果已过期')).toBeVisible();
  await panel.getByRole('tab', { name: '设计', exact: true }).click();
  await panel.getByRole('tab', { name: /^校验与发布/ }).click();
  await expect(panel.getByText('检查失败，旧结果已过期')).toBeVisible();
  await expect(panel.getByText('其他分组的需求内容已变化', { exact: false })).toBeVisible();
  await expect(panel.getByText(/此修订没有诊断/)).toHaveCount(0);
  backend.fail = false;
  await source(page);
  const json = page.getByRole('textbox', { name: '文档 JSON' });
  await json.fill('{ invalid raw');
  await expect(panel.getByText('统一服务：JSON 无法解析', { exact: false })).toBeVisible();
  expect(backend.requests.at(-1)?.content).toBe('{ invalid raw');
  await expect(panel.getByText('当前文件 1 条 / 模块 2 条')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('ontology-unified-report.png') });
  expect(errors).toEqual([]);
});

test('field editing, shared history, JSON and file switches retain context', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1366, height: 768 });
  await open(page);
  await page.getByTitle('申请数量 · quantity · 点击编辑').click();
  const content = page.getByRole('region', { name: '字段编辑面板' });
  await expect(content.getByText('出库申请明细', { exact: true })).toHaveCount(0);
  await expect(content.getByRole('button', { name: '新增字段', exact: true })).toHaveCount(0);
  await expect(content.getByRole('button', { name: /关闭/ })).toHaveCount(0);
  await expect(content.getByRole('button', { name: '继续新增字段', exact: true })).toBeVisible();
  const grid = content.getByRole('grid', { name: '对象字段' });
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
  await page.getByRole('button', { name: '关闭底部面板', exact: true }).click();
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

test('Inspector and AI remain independently visible across ontology selection, files and panel modes', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await open(page);
  const conversation = page.getByLabel('AI 会话', { exact: true });
  const inspector = page.locator('.inspector__file-id');
  const inspectorToggle = page.getByRole('button', { name: '切换检查器', exact: true });
  const frame = page.locator('[data-auxiliary-panel-mode]');
  const draft = '检查器与助手独立开关时保留此未发送草稿';
  await expect(conversation).toBeVisible();
  await conversation.fill(draft);
  const originalConversation = await conversation.elementHandle();
  if (!originalConversation) throw new Error('Assistant conversation did not mount');
  const assertConversationRetained = async () => {
    await expect(conversation).toBeVisible();
    await expect(conversation).toHaveValue(draft);
    expect(
      await conversation.evaluate(
        (element, original) => element === original,
        originalConversation,
      ),
    ).toBe(true);
  };
  const toggleInspector = async (visible: boolean) => {
    await inspectorToggle.click();
    if (visible) await expect(inspector).toBeVisible();
    else await expect(inspector).toBeHidden();
    await assertConversationRetained();
  };

  for (const width of [1366, 1100]) {
    await page.setViewportSize({ width, height: 768 });
    if (width === 1100) {
      await page.getByRole('button', { name: '切换侧边栏', exact: true }).click();
    }
    await expect(inspector).toBeVisible();
    await assertConversationRetained();
    await toggleInspector(false);
    await toggleInspector(true);
    await toggleInspector(false);
    await page.getByRole('button', { name: '打开属性栏', exact: true }).click();
    await expect(inspector).toBeVisible();
    await assertConversationRetained();

    await toggleInspector(false);
    await objectHeader(page).click();
    await expect(inspector).toBeVisible();
    await expect(page.getByText('对象属性', { exact: true })).toBeVisible();
    await assertConversationRetained();
    await toggleInspector(false);
    await page.getByTitle('申请数量 · quantity · 点击编辑').click();
    await expect(inspector).toBeVisible();
    await expect(page.getByRole('region', { name: '字段编辑面板' })).toBeVisible();
    await assertConversationRetained();
    await page.getByRole('button', { name: '关闭底部面板', exact: true }).click();

    for (const file of ['出库接口', '库存 ER', '第二个模型', '库存本体论']) {
      await page.getByText(file, { exact: true }).click();
      await assertConversationRetained();
    }
    await expect(inspector).toBeVisible();
    await expect(frame).toHaveAttribute('data-auxiliary-panel-mode', 'docked');
    await page.screenshot({ path: testInfo.outputPath(`ontology-inspector-ai-${width}.png`) });

    await page.getByRole('button', { name: '弹出AI Agents', exact: true }).click();
    await expect(frame).toHaveAttribute('data-auxiliary-panel-mode', 'floating');
    await toggleInspector(false);
    await toggleInspector(true);
    for (const file of ['出库接口', '库存 ER', '库存本体论']) {
      await page.getByText(file, { exact: true }).click();
      await assertConversationRetained();
      await expect(frame).toHaveAttribute('data-auxiliary-panel-mode', 'floating');
    }
    await page.getByRole('button', { name: '将AI Agents恢复停靠', exact: true }).click();
    await expect(frame).toHaveAttribute('data-auxiliary-panel-mode', 'docked');
    await assertConversationRetained();
    const assistantToggle = page.getByRole('button', { name: 'AI Agents', exact: true });
    await assistantToggle.click();
    await expect(conversation).toBeHidden();
    await expect(inspector).toBeVisible();
    await assistantToggle.click();
    await expect(inspector).toBeVisible();
    await assertConversationRetained();
  }
});

async function add(page: Page, name: string) {
  await page.getByRole('button', { name: '新增', exact: true }).click();
  await page.getByRole('option', { name: new RegExp(name) }).click();
}
async function selectOption(page: Page, label: string, text: string) {
  await page.getByRole('combobox', { name: label, exact: true }).click();
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: text })
    .first()
    .click();
}
const objectHeader = (page: Page, index = 0) =>
  page.locator(`.react-flow__node[data-id="objects:${index}"] .ontology-node__header`);
async function source(page: Page) {
  await page.getByRole('button', { name: '高级规则 · JSON', exact: true }).click();
  return JSON.parse(await page.getByLabel('文档 JSON').inputValue());
}

test('discoverable creation, menu cancellation, incomplete draft save and one-step undo', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: '新增', exact: true }).click();
  const picker = page.getByRole('dialog', { name: '新增模型元素' });
  await expect(picker.getByRole('textbox', { name: '搜索新增类型' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(picker).toBeHidden();
  await expect(page.getByRole('button', { name: '新增', exact: true })).toBeFocused();
  await add(page, '新增对象');
  await expect(page.locator('.react-flow__node-businessObject')).toHaveCount(3);
  await expect(
    page.locator('.ontology-inspector').getByLabel('名称', { exact: true }),
  ).toBeFocused();
  await page.getByRole('button', { name: '验收保存' }).click();
  await expect(page.getByText('已保存隔离模型')).toBeVisible();
  await page.getByRole('button', { name: '验收撤销' }).click();
  await expect(page.locator('.react-flow__node-businessObject')).toHaveCount(2);
  await page.getByLabel('只读验收').check();
  await expect(page.getByRole('button', { name: '新增', exact: true })).toBeDisabled();
});

test('creates fields, actions and permissions from an empty object, then binds and renames explicitly', async ({
  page,
}) => {
  await open(page);
  await objectHeader(page, 1).click();
  const inspector = page.locator('.ontology-inspector');
  await expect(inspector.getByRole('button', { name: '为此对象新增动作' })).toBeVisible();
  await expect(inspector.getByRole('button', { name: '为此对象新增权限' })).toBeVisible();
  await inspector.getByRole('button', { name: '新增字段', exact: true }).click();
  const panel = page.getByTestId('host-bottom-panel');
  await expect(panel).toHaveCount(1);
  await expect(panel.getByRole('tab', { name: '设计', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  const input = panel.getByRole('grid').locator('input:not([type=checkbox])');
  await input.fill('仓位');
  await page.getByRole('tab', { name: /^校验与发布/ }).click();
  await page.getByRole('tab', { name: '设计', exact: true }).click();
  await expect(panel.getByRole('gridcell', { name: '仓位', exact: true })).toBeVisible();
  await panel.getByRole('button', { name: '关闭底部面板' }).click();
  await inspector.getByRole('button', { name: '新增动作', exact: true }).click();
  await inspector.getByLabel('动作名称').fill('核对出库');
  await selectOption(page, '动作类型', '查询');
  await selectOption(page, '风险等级', '只读');
  await objectHeader(page, 1).click();
  await inspector.getByRole('button', { name: '新增权限', exact: true }).click();
  await inspector.getByRole('checkbox', { name: '实例可读', exact: true }).check();
  await inspector.getByRole('button', { name: '应用到此对象' }).click();
  await selectOption(page, '绑定到动作', '核对出库');
  await inspector.getByRole('button', { name: '确认绑定策略' }).click();
  await inspector.getByRole('button', { name: '修改 ID' }).click();
  const dialog = page.getByRole('dialog', { name: '修改语义 ID' });
  await dialog.getByLabel('新 ID').fill('warehouseReader');
  await expect(dialog.getByRole('button', { name: '确定', exact: true })).toBeEnabled();
  await dialog.getByRole('button', { name: '确定', exact: true }).click();
  await expect(dialog).toBeHidden();
  const model = await source(page);
  expect(model.objects[1].properties.at(-1)).toMatchObject({ displayName: '仓位', type: 'string' });
  expect(model.actions.at(-1)).toMatchObject({
    displayName: '核对出库',
    kind: 'query',
    security: { risk: 'read', policy: 'warehouseReader' },
  });
  expect(model.policies.at(-1)).toMatchObject({
    id: 'warehouseReader',
    object: 'outboundLine',
    operations: ['read'],
  });
  expect(model.policies.at(-1).displayName).toBeUndefined();
  expect(model.objects[1].policyRefs).toContain('warehouseReader');
});

test('shared bottom panel maximizes, restores and keeps cell edits when switching files', async ({
  page,
}) => {
  await open(page);
  await page.getByTitle('申请数量 · quantity · 点击编辑').click();
  const panel = page.getByTestId('host-bottom-panel');
  const input = panel.getByRole('grid').locator('input:not([type=checkbox])');
  await input.fill('未按回车的名称');
  await page.getByText('第二个模型', { exact: true }).click();
  await expect(panel.getByRole('tab', { name: '设计', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.getByText('库存本体论', { exact: true }).click();
  await expect(panel.getByRole('tab', { name: '设计', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(panel.getByRole('gridcell', { name: '未按回车的名称', exact: true })).toBeVisible();
  await panel.getByRole('button', { name: '最大化控制台' }).click();
  await expect(panel).toHaveAttribute('data-maximized', 'true');
  await panel.getByRole('button', { name: '配置字段 quantity' }).click();
  const dialog = page.getByRole('dialog', { name: '字段配置' });
  await dialog.getByLabel('名称', { exact: true }).fill('最大化配置');
  await dialog.getByRole('button', { name: '确定', exact: true }).click();
  await expect(dialog).toBeHidden();
  await panel.getByRole('button', { name: '还原控制台' }).click();
  const content = panel.getByRole('region', { name: '字段编辑面板' });
  await expect(content.getByRole('button', { name: /关闭/ })).toHaveCount(0);
  await content.getByRole('button', { name: '继续新增字段', exact: true }).click();
  await content.getByRole('grid').locator('input:not([type=checkbox])').fill('控制台新增字段');
  await panel.getByRole('button', { name: '关闭底部面板' }).click();
  await expect(page.getByTitle('最大化配置 · quantity · 点击编辑')).toBeVisible();
  await expect(page.getByTitle(/^控制台新增字段 · field_.* · 点击编辑$/)).toBeVisible();
});

test('drag creates a relationship draft and empty-space continuation creates an atomic related object', async ({
  page,
}) => {
  await open(page);
  const sourceHandle = page.locator(
    '.react-flow__node[data-id="objects:0"] .react-flow__handle.source',
  );
  const targetHandle = page.locator(
    '.react-flow__node[data-id="objects:1"] .react-flow__handle.target',
  );
  await sourceHandle.dragTo(targetHandle);
  await expect(page.getByText('关系属性', { exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await selectOption(page, '关系基数', '一对一');
  let model = await source(page);
  expect(model.links.at(-1)).toMatchObject({
    from: 'outboundRequest',
    to: 'outboundLine',
    cardinality: 'one-to-one',
  });
  await page.getByRole('button', { name: '验收撤销' }).click();
  await page.getByRole('button', { name: '验收撤销' }).click();
  await page.getByRole('button', { name: '返回模型画布' }).click();
  await page.getByRole('button', { name: '适应画布（Shift+1）', exact: true }).click();
  const handle = (await sourceHandle.boundingBox())!;
  const flow = (await page.locator('.ontology-flow').boundingBox())!;
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(flow.x + flow.width - 80, flow.y + flow.height - 100, { steps: 12 });
  await page.mouse.up();
  await page.getByRole('option', { name: '新建对象并关联', exact: true }).click();
  model = await source(page);
  expect(model.objects).toHaveLength(3);
  expect(model.links).toHaveLength(2);
  expect(model.links.at(-1).to).toBe(model.objects.at(-1).id);
  await page.getByRole('button', { name: '验收撤销' }).click();
  model = JSON.parse(await page.getByLabel('文档 JSON').inputValue());
  expect(model.objects).toHaveLength(2);
  expect(model.links).toHaveLength(1);
});

test('multi-selection clipboard maps explicit semantic references and keeps unknown data', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await objectHeader(page).click();
  await objectHeader(page, 1).click({ modifiers: ['Shift'] });
  await page.getByLabel('本体论画布', { exact: true }).focus();
  await page.keyboard.press('Control+c');
  await expect
    .poll(
      async () =>
        JSON.parse(await page.evaluate(() => navigator.clipboard.readText())).objects.length,
    )
    .toBe(2);
  const fragment = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
  expect(fragment.links).toHaveLength(1);
  expect(fragment.actions).toBeUndefined();
  await page.keyboard.press('Control+v');
  const dialog = page.getByRole('dialog', { name: '粘贴定义核对' });
  await dialog.getByLabel('对象 1 新 ID').fill('requestCopy');
  await dialog.getByLabel('对象 2 新 ID').fill('lineCopy');
  await dialog.getByLabel('已核对新 ID、关系端点和扩展原文').check();
  await expect(dialog.getByRole('button', { name: '确定', exact: true })).toBeEnabled();
  await dialog.getByRole('button', { name: '确定', exact: true }).click();
  await expect(dialog).toBeHidden();
  const model = await source(page);
  expect(model.links[1]).toMatchObject({ from: 'requestCopy', to: 'lineCopy' });
  expect(model.actions).toHaveLength(1);
  expect(model.objects[3].properties[4]['x-custom']).toEqual({ preserved: true });
});

test('visual matrix covers shared panel, semantic forms, errors, read-only and ER/Gateway', async ({
  page,
}) => {
  test.setTimeout(240_000);
  mkdirSync('/tmp/ontology-round2-visual', { recursive: true });
  await open(page);
  for (const width of [1366, 1920])
    for (const theme of ['light', 'dark', 'cursor', 'webstorm-dark']) {
      await page.setViewportSize({ width, height: width === 1366 ? 768 : 1080 });
      await page.getByLabel('验收主题').selectOption(theme);
      const shot = (state: string) =>
        page.screenshot({
          animations: 'disabled',
          path: `/tmp/ontology-round2-visual/${width}-${theme}-${state}.png`,
        });
      await page.getByLabel('本体论画布', { exact: true }).focus();
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: '适应画布（Shift+1）', exact: true }).click();
      await shot('overview');
      await page.getByTitle('申请数量 · quantity · 点击编辑').click();
      const fields = page.getByRole('grid', { name: '对象字段' });
      await expect(fields).toBeVisible();
      await fields.evaluate((element) => {
        element.scrollLeft = 0;
      });
      await shot('fields');
      // The settings column is virtualized outside a narrow console viewport.
      await fields.evaluate((element) => {
        element.scrollLeft = element.scrollWidth;
      });
      await page.getByRole('button', { name: '配置字段 quantity' }).click();
      await expect(page.getByRole('dialog', { name: '字段配置' })).toBeVisible();
      await expect(page.locator('.ontology-dialog.ant-modal')).toHaveCSS('opacity', '1');
      await expect(page.locator('.ontology-dialog.ant-modal')).not.toHaveClass(
        /ant-zoom-(enter|appear)/,
      );
      await shot('config');
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: '关闭底部面板' }).click();
      await page.locator('.react-flow__node[data-id="actions:0"]').click();
      await expect(page.getByLabel('动作名称')).toBeVisible();
      await shot('action-pending');
      await page.locator('.react-flow__node[data-id="policies:0"]').click();
      await expect(page.getByLabel('权限条件表达式')).toBeVisible();
      await shot('policy');
      await page.getByLabel('只读验收').check();
      await expect(page.getByRole('button', { name: '新增', exact: true })).toBeDisabled();
      await shot('readonly');
      await page.getByLabel('只读验收').uncheck();
      await page.getByText('库存 ER', { exact: true }).click();
      await page.locator('.react-flow__node').first().dblclick();
      const console = page.getByTestId('host-bottom-panel');
      await expect(console.locator('.er-design-details')).toBeVisible();
      await expect(console.getByRole('tab', { name: '设计', exact: true })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await expect(page.locator('.editor-drawer, .editor-drawer__resize-handle')).toHaveCount(0);
      await expect(page.getByRole('separator', { name: '调整底部面板高度' })).toBeVisible();
      await shot('er-fields');
      await page.getByText('出库接口', { exact: true }).click();
      await page.locator('.gateway-canvas .react-flow__node').first().click();
      await shot('gateway');
      await page.getByText('库存本体论', { exact: true }).click();
    }
});

test('picker supports drag placement and keyboard contextual creation', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: '新增', exact: true }).click();
  const choice = page.getByRole('option', { name: /新增对象/ });
  const flow = page.locator('.ontology-flow');
  const bounds = (await flow.boundingBox())!;
  await choice.dragTo(flow, { targetPosition: { x: bounds.width - 80, y: bounds.height - 110 } });
  await expect(page.getByRole('dialog', { name: '新增模型元素' })).toBeHidden();
  await expect(page.getByLabel('名称', { exact: true })).toBeFocused();
  let model = await source(page);
  expect(model.objects).toHaveLength(3);
  expect(model.objects.at(-1)).not.toHaveProperty('displayName');
  await page.getByRole('button', { name: '验收撤销' }).click();
  await page.getByRole('button', { name: '返回模型画布' }).click();
  await page.getByRole('button', { name: '新增', exact: true }).click();
  const search = page.getByLabel('搜索新增类型');
  await search.fill('动作');
  await search.press('Enter');
  await selectOption(page, '新增所属对象', '出库申请单 (outboundRequest)');
  await page.getByRole('button', { name: '创建并配置' }).click();
  await expect(page.getByLabel('动作名称', { exact: true })).toBeFocused();
  model = await source(page);
  expect(model.actions).toHaveLength(2);
  expect(model.actions.at(-1)).toMatchObject({ target: 'outboundRequest' });
});
