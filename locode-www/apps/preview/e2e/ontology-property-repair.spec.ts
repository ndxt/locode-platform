import { expect, test, type Page } from '@playwright/test';

test.describe.configure({ timeout: 90_000 });
const preservedTracking = {
  kind: 'gateway-node',
  gatewayFileId: 'c7020e0a7729f2133ad54f7b11342b3c',
  nodeId: 'node_record',
  'x-requirement': { source: 'REQ-006', original: '记录审批留痕' },
};

async function seed(page: Page) {
  await page.goto('/ontology-e2e.html?validation=1');
  await expect(page.locator('.react-flow__node-businessObject')).toHaveCount(2, {
    timeout: 30_000,
  });
  await page.getByRole('button', { name: '高级规则 · JSON', exact: true }).click();
  const json = page.getByRole('textbox', { name: '文档 JSON' });
  const model = JSON.parse(await json.inputValue());
  model.actions[0].implementation = preservedTracking;
  model.actions[0]['x-business'] = { keep: '保留业务原文' };
  model.actions.push({
    id: 'notify',
    target: 'outboundRequest',
    displayName: '发送通知',
    implementation: { kind: 'function', functionRef: 'notify' },
  });
  await json.fill(JSON.stringify(model, null, 2));
  await page.getByRole('button', { name: '返回模型画布', exact: true }).click();
  await page.getByRole('button', { name: '验收保存', exact: true }).click();
  await expect(page.getByText('已保存隔离模型')).toBeVisible();
  return model;
}

test('locate, repair, apply, undo, redo, save, reopen and recheck preserve implementation evidence', async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  const checked: Array<{ actions: Array<{ implementation: unknown }> }> = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1600, height: 1100 });
  await page.route('**/__ontology-fixture__/app/ontology/draft/validate/**', async (route) => {
    const input = route.request().postDataJSON();
    const definition = JSON.parse(input.content);
    checked.push(definition);
    // Explicit service evidence: retained extension metadata remains a review warning
    // even after the canonical API identity has been supplied.
    const tracking = definition.actions[0].implementation;
    const diagnostics =
      tracking?.gatewayFileId !== undefined
        ? [
            {
              severity: 'warning',
              code: 'ONT-IMPL-407',
              path: '$.actions[0].implementation',
              localPath: '$.actions[0].implementation',
              fileId: input.fileId,
              message:
                tracking.kind === 'gateway-node'
                  ? '实现关联待核实：不代表动作尚未实现，已保留原有关联'
                  : '实现关联待核实：保留的扩展信息尚待核实，不阻断需求确认',
              source: {
                details:
                  tracking.kind === 'gateway-node'
                    ? ['kind: gateway-node 尚待核对；gatewayFileId 与 nodeId 原值已保留']
                    : ['gatewayFileId 与 x-requirement 原值仍保留，作为非阻断跟踪信息待核对'],
              },
            },
          ]
        : [];
    await route.fulfill({
      json: {
        rulesVersion: 'tracking-property-repair-1',
        inputHash: JSON.stringify(input),
        generation: '7',
        draftRevisions: { '': 1 },
        definition,
        diagnostics,
        sources: [{ fileId: input.fileId, name: '库存本体论', group: '', definition }],
      },
    });
  });
  const original = await seed(page);
  await page.getByTitle('申请数量 · quantity · 点击编辑').click();
  const panel = page.getByTestId('host-bottom-panel');
  await panel.getByRole('tab', { name: /^校验与发布/ }).click();
  await panel.getByRole('button', { name: '技术检查', exact: true }).click();
  await panel.getByRole('button', { name: '定位', exact: true }).click();
  const inspector = page.locator('.ontology-inspector');
  const tracking = inspector.getByRole('region', { name: '实现追踪（可选）', exact: true });
  const input = tracking.getByRole('textbox', { name: 'implementation 属性 JSON' });
  await expect(inspector.locator('.ontology-diagnostic-target')).toHaveAttribute(
    'data-ontology-field',
    'implementation',
  );
  expect(JSON.parse(await input.inputValue())).toEqual(preservedTracking);
  await inspector
    .locator('.ontology-diagnostic-message')
    .getByText('详细原因', { exact: true })
    .click();
  await expect(inspector.locator('.ontology-diagnostic-message')).toContainText(
    'gatewayFileId 与 nodeId 原值已保留',
  );
  await input.fill('{ "kind": ');
  await tracking.getByRole('button', { name: '应用修改', exact: true }).click();
  await expect(tracking.getByRole('alert')).toContainText('JSON 格式无效');
  await expect(tracking.getByRole('button', { name: '保存当前文件' })).toBeDisabled();
  await tracking.getByRole('button', { name: '取消', exact: true }).click();
  expect(JSON.parse(await input.inputValue())).toEqual(preservedTracking);
  const updated = { ...preservedTracking, kind: 'dde-api', optApiId: 'verified-interface-id' };
  await input.fill(JSON.stringify(updated, null, 2));
  await expect(input).toHaveValue(JSON.stringify(updated, null, 2));
  await expect(tracking.getByRole('status')).toContainText('尚未写入文件');
  await tracking.getByRole('button', { name: '应用修改', exact: true }).click();
  await expect(inspector.locator('.ontology-diagnostic-target')).toHaveCount(0);
  await page.getByRole('button', { name: '验收撤销', exact: true }).click();
  await expect.poll(async () => JSON.parse(await input.inputValue())).toEqual(preservedTracking);
  await page.getByRole('button', { name: '验收重做', exact: true }).click();
  await expect.poll(async () => JSON.parse(await input.inputValue())).toEqual(updated);
  await tracking.getByRole('button', { name: '保存当前文件', exact: true }).click();
  await expect(page.getByText('库存本体论', { exact: true })).not.toHaveClass(/italic/);
  await page.screenshot({ path: testInfo.outputPath('implementation-local-repair.png') });
  await page.getByText('库存本体论', { exact: true }).locator('..').locator('.lucide-x').click();
  await expect(page.getByText('库存本体论', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '验收重开已保存模型', exact: true }).click();
  await page.getByRole('button', { name: '高级规则 · JSON', exact: true }).click();
  const restored = JSON.parse(await page.getByRole('textbox', { name: '文档 JSON' }).inputValue());
  expect(restored).toEqual({
    ...original,
    actions: [{ ...original.actions[0], implementation: updated }, original.actions[1]],
  });
  await page.getByRole('button', { name: '返回模型画布', exact: true }).click();
  await page.getByTitle('申请数量 · quantity · 点击编辑').click();
  await panel.getByRole('tab', { name: /^校验与发布/ }).click();
  const checksBeforeRecheck = checked.length;
  await panel.getByRole('button', { name: '技术检查', exact: true }).click();
  await expect.poll(() => checked.length).toBeGreaterThan(checksBeforeRecheck);
  expect(checked.at(-1)!.actions[0].implementation).toEqual(updated);
  await expect(panel.getByRole('button', { name: '定位', exact: true })).toHaveCount(1);
  const warning = panel.locator('li').filter({ hasText: '保留的扩展信息尚待核实，不阻断需求确认' });
  await expect(warning).toContainText('warning · ONT-IMPL-407');
  await expect(panel.locator('li > strong').filter({ hasText: /^error ·/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('switching selections retains unapplied text and cannot apply it to another action', async ({
  page,
}) => {
  await seed(page);
  await page.locator('.react-flow__node-semantic').filter({ hasText: '提交审批' }).click();
  const inspector = page.locator('.ontology-inspector');
  const input = inspector.getByRole('textbox', { name: 'implementation 属性 JSON' });
  const pending = JSON.stringify({ ...preservedTracking, note: '尚未应用的需求说明' }, null, 2);
  await input.fill(pending);
  await expect(inspector.getByRole('button', { name: '保存当前文件' })).toBeDisabled();
  await expect(page.getByText('库存本体论', { exact: true })).not.toHaveClass(/italic/);
  await page.locator('.react-flow__node-semantic').filter({ hasText: '发送通知' }).click();
  expect(JSON.parse(await input.inputValue())).toEqual({ kind: 'function', functionRef: 'notify' });
  await expect(inspector.getByRole('button', { name: '应用修改' })).toBeDisabled();
  await page.locator('.react-flow__node-semantic').filter({ hasText: '提交审批' }).click();
  await expect(input).toHaveValue(pending);
  await inspector.getByRole('button', { name: '取消', exact: true }).click();
  expect(JSON.parse(await input.inputValue())).toEqual(preservedTracking);
  await expect(page.getByText('库存本体论', { exact: true })).not.toHaveClass(/italic/);
});
