import { expect, test } from '@playwright/test';

test('validation locate marks the exact inspector field and expands nested controls', async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  const browserErrors: string[] = [];
  page.on('pageerror', (error) => browserErrors.push(error.message));
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.route('**/__ontology-fixture__/app/ontology/draft/validate/**', async (route) => {
    const input = route.request().postDataJSON() as { fileId: string; content: string };
    const definition = JSON.parse(input.content);
    const diagnostics = [
      ['security.risk', '风险等级不是允许的值'],
      ['parameters[0].type', '参数类型不是允许的值'],
      ['implementation.kind', '执行实现类型不是允许的值'],
    ].map(([field, message]) => ({
      severity: 'error',
      code: 'ONT-SCH-101',
      path: `$.actions[0].${field}`,
      localPath: `$.actions[0].${field}`,
      fileId: input.fileId,
      message,
    }));
    await route.fulfill({
      json: {
        rulesVersion: 'diagnostic-focus-1',
        inputHash: JSON.stringify(input),
        generation: '7',
        draftRevisions: { '': 1 },
        definition,
        diagnostics,
        sources: [{ fileId: input.fileId, name: '库存本体论', group: '', definition }],
      },
    });
  });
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
  const locate = (message: string) =>
    panel.locator('li').filter({ hasText: message }).getByRole('button', { name: '定位' });

  await locate('风险等级不是允许的值').click();
  await expect(target).toHaveCount(1);
  await expect(target).toHaveAttribute('data-ontology-field', 'security.risk');
  await expect(target.getByRole('alert')).toContainText('风险等级不是允许的值');
  await expect(target).toBeInViewport({ ratio: 1 });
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

  await locate('参数类型不是允许的值').click();
  await expect(target).toHaveCount(1);
  await expect(target).toHaveAttribute('data-ontology-field', 'parameters[0].type');
  await expect(target.getByRole('combobox', { name: '参数 1 类型' })).toBeVisible();
  const parameters = inspector.locator('.ant-collapse-header').filter({ hasText: '参数 · 1' });
  await expect(parameters).toHaveAttribute('aria-expanded', 'true');
  await parameters.click();
  await expect(parameters).toHaveAttribute('aria-expanded', 'false');
  await locate('参数类型不是允许的值').click();
  await expect(parameters).toHaveAttribute('aria-expanded', 'true');
  await expect(inspector.locator('.ant-motion-collapse')).toHaveCount(0);
  await expect(target).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath('ontology-parameter-diagnostic.png') });

  await locate('执行实现类型不是允许的值').click();
  await expect(target).toHaveCount(1);
  await expect(target).toHaveAttribute('data-ontology-field', 'implementation');
  await expect(target.getByRole('textbox', { name: 'implementation 属性 JSON' })).toBeVisible();
  await expect(target.getByRole('alert')).toContainText('$.actions[0].implementation.kind');
  await expect(target).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath('ontology-json-diagnostic.png') });
  expect(browserErrors).toEqual([]);
});
