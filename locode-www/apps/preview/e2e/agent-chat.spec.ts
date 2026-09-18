import { expect, test } from '@playwright/test';

test.setTimeout(120_000);

for (const scenario of [
  {
    name: 'wide-inline',
    viewport: { width: 1100, height: 800 },
    query: 'width=900',
    sidebar: true,
  },
  {
    name: 'floating-420',
    viewport: { width: 1100, height: 800 },
    query: 'mode=floating&width=420',
    sidebar: false,
  },
  {
    name: 'narrow-inline',
    viewport: { width: 375, height: 700 },
    query: 'width=900',
    sidebar: false,
  },
]) {
  test(`${scenario.name}: composer stays visible and attachments stay compact`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(scenario.viewport);
    await page.goto(`/e2e/fixtures/agent-chat.html?${scenario.query}`);
    const panel = page.locator('[data-agent-bubble-panel]');
    await expect(panel).toBeVisible();
    await expect(page.getByRole('button', { name: '上传文件' })).toBeVisible();
    await expect(page.getByText('支持文档、PDF 和文本文件')).toHaveCount(0);
    await expect(page.getByRole('complementary')).toHaveCount(scenario.sidebar ? 1 : 0);
    const input = page.getByRole('textbox');
    await expect(input).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    const panelBox = await panel.boundingBox();
    const inputBox = await input.boundingBox();
    expect(inputBox!.y + inputBox!.height).toBeLessThanOrEqual(panelBox!.y + panelBox!.height);
    await page.screenshot({ path: testInfo.outputPath(`${scenario.name}.png`) });
    await page.getByLabel('选择聊天附件').setInputFiles({
      name: '库存说明.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('库存数据'),
    });
    await expect(page.getByText('库存说明.txt')).toBeVisible();
    await expect(input).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath(`${scenario.name}-attachment.png`) });
    await page.locator('.ant-file-card-list-remove').click();
    await expect(page.getByText('库存说明.txt')).toHaveCount(0);
    if (!scenario.sidebar) {
      await page.getByRole('button', { name: '展开会话侧栏' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect
        .poll(async () => (await page.getByRole('dialog').boundingBox())!.x)
        .toBeGreaterThanOrEqual(panelBox!.x);
      const drawer = await page.getByRole('dialog').boundingBox();
      expect(drawer!.x + drawer!.width).toBeLessThanOrEqual(panelBox!.x + panelBox!.width);
    }
  });
}

test('dropzone is optional and compact', async ({ page }) => {
  await page.goto('/e2e/fixtures/agent-chat.html?upload=dropzone');
  const zone = page.getByRole('button', { name: /上传文件 支持文档/ });
  await expect(zone).toBeVisible();
  expect((await zone.boundingBox())!.height).toBeLessThanOrEqual(90);
});

test('fillContainer follows parent dimensions and resize without viewport clipping', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto('/e2e/fixtures/agent-chat.html?fill');
  const panel = page.locator('[data-agent-bubble-panel]');
  await expect(panel).toBeVisible();
  await expect
    .poll(async () => {
      const box = await panel.boundingBox();
      return { width: Math.round(box!.width), height: Math.round(box!.height) };
    })
    .toEqual({ width: 748, height: 868 });
  await page.locator('main').evaluate((element) => {
    element.style.width = '500px';
    element.style.height = '480px';
  });
  await expect
    .poll(async () => {
      const box = await panel.boundingBox();
      return { width: Math.round(box!.width), height: Math.round(box!.height) };
    })
    .toEqual({ width: 468, height: 448 });
  await expect(page.getByRole('complementary')).toHaveCount(0);
  await expect(page.getByRole('textbox')).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath('fill-container.png') });
});
