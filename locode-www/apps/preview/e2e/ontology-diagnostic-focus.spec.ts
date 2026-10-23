import { expect, test } from '@playwright/test';
import { watchOntologyRequests, workspaceObservations } from './ontology-workspace';

test('validation locate marks the exact inspector field and expands nested controls', async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  const browserErrors: string[] = [];
  page.on('pageerror', (error) => browserErrors.push(error.message));
  await page.setViewportSize({ width: 1600, height: 1000 });
  const requests = watchOntologyRequests(page);
  await page.goto('/ontology-e2e.html?validation=1');
  await expect(page.locator('.react-flow__node-businessObject')).toHaveCount(2, {
    timeout: 30_000,
  });
  await page.getByRole('button', { name: '高级规则 · JSON', exact: true }).click();
  const json = page.getByRole('textbox', { name: '文档 JSON' });
  const definition = JSON.parse(await json.inputValue());
  Object.assign(definition.actions[0], {
    kind: 'command',
    parameters: [{ id: 'amount', type: 'invalid', description: '出库数量' }],
    security: { policy: 'owner', risk: 'invalid' },
    implementation: { kind: 'invalid', gatewayFileId: 'obsolete-field' },
  });
  await json.fill(JSON.stringify(definition, null, 2));
  await page.getByRole('button', { name: '返回模型画布', exact: true }).click();
  await page.getByTitle('申请数量 · quantity · 点击编辑').click();
  const panel = page.getByTestId('host-bottom-panel');
  await panel.getByRole('tab', { name: /^校验与发布/ }).click();
  await panel.getByRole('button', { name: '技术检查', exact: true }).click();
  const inspector = page.locator('.ontology-inspector');
  const target = inspector.locator('.ontology-diagnostic-target');
  const locate = (path: string) =>
    panel.locator('li').filter({ hasText: path }).getByRole('button', { name: '定位' });

  await locate('$.actions[0].security').click();
  await expect(target).toHaveCount(1);
  await expect(target).toHaveAttribute('data-ontology-field', 'security');
  await expect(target.getByRole('textbox', { name: 'security 属性 JSON' })).toBeVisible();
  await expect(target).toBeInViewport({ ratio: 1 });
  await target.getByText('详细原因', { exact: true }).click();
  await expect(target.getByRole('alert')).toContainText('$.actions[0].security.risk');
  await expect(target.getByRole('textbox', { name: 'security 属性 JSON' })).toBeInViewport({
    ratio: 1,
  });
  const highlight = await target.evaluate((element) => {
    const style = getComputedStyle(element);
    return { width: style.outlineWidth, style: style.outlineStyle, color: style.outlineColor };
  });
  expect(highlight.width).toBe('1px');
  expect(highlight.style).toBe('solid');
  expect(highlight.color).toBe(
    await target.getByRole('alert').evaluate((element) => getComputedStyle(element).color),
  );
  await page.screenshot({ path: testInfo.outputPath('ontology-risk-diagnostic.png') });

  await locate('$.actions[0].parameters[0].type').click();
  await expect(target).toHaveCount(1);
  await expect(target).toHaveAttribute('data-ontology-field', 'parameters[0].type');
  await expect(target.getByRole('combobox', { name: '参数 1 类型' })).toBeVisible();
  const parameters = inspector.locator('.ant-collapse-header').filter({ hasText: '参数 · 1' });
  await expect(parameters).toHaveAttribute('aria-expanded', 'true');
  await parameters.click();
  await expect(parameters).toHaveAttribute('aria-expanded', 'false');
  await locate('$.actions[0].parameters[0].type').click();
  await expect(parameters).toHaveAttribute('aria-expanded', 'true');
  await expect(inspector.locator('.ant-motion-collapse')).toHaveCount(0);
  await expect(target).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath('ontology-parameter-diagnostic.png') });

  await locate('$.actions[0].implementation').click();
  await expect(target).toHaveCount(1);
  await expect(target).toHaveAttribute('data-ontology-field', 'implementation');
  await expect(target.getByRole('textbox', { name: 'implementation 属性 JSON' })).toBeVisible();
  await expect(target).toBeInViewport({ ratio: 1 });
  await target.getByText('详细原因', { exact: true }).click();
  await expect(target.getByRole('alert')).toContainText('$.actions[0].implementation.kind');
  await expect(target.getByRole('textbox', { name: 'implementation 属性 JSON' })).toBeInViewport({
    ratio: 1,
  });
  await page.screenshot({ path: testInfo.outputPath('ontology-json-diagnostic.png') });
  expect(requests).toEqual([]);
  expect((await workspaceObservations(page)).backendRequests).toEqual([]);
  expect(browserErrors).toEqual([]);
});
