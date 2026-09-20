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

for (const fill of [false, true]) {
  test(`chat continuously shrinks with its container (fill=${fill})`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 1000, height: 1100 });
    await page.goto(`/e2e/fixtures/agent-chat.html?timestamps&container=600${fill ? '&fill' : ''}`);
    const panel = page.locator('[data-agent-bubble-panel]');
    await expect(panel.locator('time')).toHaveCount(2);
    await page.getByLabel('选择聊天附件').setInputFiles({
      name: 'very-long-attachment-name.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('test'),
    });
    for (const width of [600, 375, 280, 240, 180]) {
      await page.locator('main').evaluate((element, width) => {
        element.style.width = `${width + 32}px`;
      }, width);
      await expect.poll(async () => (await panel.boundingBox())!.width).toBeLessThanOrEqual(width);
      const box = (await panel.boundingBox())!;
      const sender = (await panel.locator('.ant-sender').first().boundingBox())!;
      expect(sender.x + sender.width).toBeLessThanOrEqual(box.x + box.width + 1);
      const send = panel.locator('.ant-sender-actions-btn').last();
      const sendBox = (await send.boundingBox())!;
      expect(sendBox.x + sendBox.width).toBeLessThanOrEqual(box.x + box.width + 1);
      expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      await panel.locator('.ant-bubble-list').evaluate((el) => {
        el.scrollTop = 0;
      });
      await panel.screenshot({ path: testInfo.outputPath(`chat-${width}.png`) });
    }
  });
}

test('editor timestamps appear above bubbles and grouped operations', async ({
  page,
}, testInfo) => {
  await page.goto('/e2e/fixtures/editor-chat-time.html');
  await expect(page.locator('.user-bubble-row > .message-meta time')).toHaveCount(1);
  await expect(page.locator('.assistant-message > .message-meta time')).toHaveCount(2);
  for (const row of await page.locator('.assistant-message, .user-bubble-row').all()) {
    const timeBox = (await row.locator('.message-meta').boundingBox())!;
    const bubbleBox = (await row.locator('.assistant-bubble, .user-message').boundingBox())!;
    expect(timeBox.y + timeBox.height).toBeLessThanOrEqual(bubbleBox.y);
  }
  const groupTime = page.locator('.tool-group-timed > .message-meta time');
  await expect(groupTime).toHaveCount(1);
  const time = await groupTime.getAttribute('datetime');
  await page.locator('.tool-group-card summary').click();
  await expect(groupTime).toHaveAttribute('datetime', time!);
  await page.locator('.tool-group-card summary').click();
  await page
    .locator('.locode-agent-panel')
    .screenshot({ path: testInfo.outputPath('editor-chat-time.png') });
});

test('page chat timestamp alignment', async ({ page }, testInfo) => {
  await page.goto('/e2e/fixtures/agent-chat.html?timestamps&short&container=375');
  const panel = page.locator('[data-agent-bubble-panel]');
  await expect(panel.locator('time')).toHaveCount(2);
  for (const bubble of await panel.locator('.ant-bubble').all()) {
    if (await bubble.locator('time').count()) {
      const time = (await bubble.locator('time').boundingBox())!;
      const content = (await bubble.locator('.ant-bubble-content').boundingBox())!;
      expect(time.y + time.height).toBeLessThanOrEqual(content.y);
    }
  }
  await panel.screenshot({ path: testInfo.outputPath('page-chat-time.png') });
});
