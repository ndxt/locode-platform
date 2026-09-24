import { expect, test, type Locator, type Page } from '@playwright/test';

async function bounds(panel: Locator) {
  return (await panel.boundingBox())!;
}

async function movePanel(page: Page, dx: number, dy: number) {
  const handle = page.locator('[data-agent-bubble-header]');
  const box = await bounds(handle);
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await expect(handle).toHaveCSS('cursor', 'grabbing');
  await page.mouse.move(start.x + dx, start.y + dy, { steps: 12 });
  await page.mouse.up();
  await expect(handle).toHaveCSS('cursor', 'move');
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
});

async function moveLauncher(page: Page, dx: number, dy: number) {
  const launcher = page.getByRole('button', { name: '打开 AI 助手' });
  const box = await bounds(launcher);
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + dx, start.y + dy, { steps: 12 });
  await expect(launcher).toHaveCSS('cursor', 'grabbing');
  await page.mouse.up();
  await expect(launcher).toHaveCSS('cursor', 'grab');
}

test('FAB drags independently without toggling chat, keeps its position and resets on reload', async ({
  page,
}, testInfo) => {
  await page.goto('/e2e/fixtures/agent-chat.html?mode=floating&width=420&closed&im');
  const launcher = page.getByRole('button', { name: '打开 AI 助手' });
  const panel = page.locator('[data-agent-bubble-panel]');
  await expect(launcher).toBeVisible();
  const initial = await bounds(launcher);
  const im = await bounds(page.getByRole('button', { name: '即时通讯' }));
  expect(initial.y + initial.height).toBeLessThan(im.y);
  await moveLauncher(page, -500, -150);
  const first = await bounds(launcher);
  expect(Math.round(first.x)).toBe(Math.round(initial.x - 500));
  expect(Math.round(first.y)).toBe(Math.round(initial.y - 150));
  await expect(panel).toHaveCount(0);
  await launcher.click();
  await expect(panel).toBeVisible();
  const panelPosition = await bounds(panel);
  await moveLauncher(page, -90, -80);
  await expect(panel).toBeVisible();
  expect(await bounds(panel)).toEqual(panelPosition);
  const moved = await bounds(launcher);
  expect(Math.round(moved.x)).toBe(Math.round(initial.x - 590));
  expect(Math.round(moved.y)).toBe(Math.round(initial.y - 230));
  await movePanel(page, -100, -30);
  expect(await bounds(launcher)).toEqual(moved);
  await launcher.click();
  await expect(panel).toHaveCount(0);
  expect(await bounds(launcher)).toEqual(moved);
  await launcher.focus();
  await page.keyboard.press('Enter');
  await expect(panel).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('draggable-fab-and-chat.png') });
  await page.reload();
  await expect(launcher).toBeVisible();
  expect(await bounds(launcher)).toEqual(initial);
});

test('FAB treats small pointer movement as a click and keeps keyboard activation', async ({
  page,
}) => {
  await page.goto('/e2e/fixtures/agent-chat.html?mode=floating&width=420&closed');
  const launcher = page.getByRole('button', { name: '打开 AI 助手' });
  await expect(launcher).toBeVisible();
  const initial = await bounds(launcher);
  await page.mouse.move(initial.x + 28, initial.y + 28);
  await page.mouse.down();
  await page.mouse.move(initial.x + 30, initial.y + 29);
  await page.mouse.up();
  await expect(page.locator('[data-agent-bubble-panel]')).toBeVisible();
  expect(await bounds(launcher)).toEqual(initial);
  await launcher.focus();
  await page.keyboard.press('Space');
  await expect(page.locator('[data-agent-bubble-panel]')).toHaveCount(0);
});

test('FAB stays within all viewport edges, including after the viewport shrinks', async ({
  page,
}) => {
  await page.goto('/e2e/fixtures/agent-chat.html?mode=floating&width=420&closed');
  const launcher = page.getByRole('button', { name: '打开 AI 助手' });
  await expect(launcher).toBeVisible();
  await moveLauncher(page, -1800, -1200);
  const corner = await bounds(launcher);
  expect(Math.round(corner.x)).toBe(8);
  expect(Math.round(corner.y)).toBe(8);
  await moveLauncher(page, 1800, 1200);
  const opposite = await bounds(launcher);
  expect(Math.round(opposite.x + opposite.width)).toBe(1192);
  expect(Math.round(opposite.y + opposite.height)).toBe(892);
  await page.setViewportSize({ width: 680, height: 600 });
  await expect
    .poll(async () => {
      const box = await bounds(launcher);
      return (
        box.x >= 7.5 && box.y >= 7.5 && box.x + box.width <= 672.5 && box.y + box.height <= 592.5
      );
    })
    .toBe(true);
  await expect(page.locator('[data-agent-bubble-panel]')).toHaveCount(0);
});

test('floating chat moves continuously, retains its page position and resets on refresh', async ({
  page,
}, testInfo) => {
  await page.goto('/e2e/fixtures/agent-chat.html?mode=floating&width=420&im');
  const panel = page.locator('[data-agent-bubble-panel]');
  await expect(panel).toBeVisible();
  const launcher = page.getByRole('button', { name: '打开 AI 助手' });
  const initial = await bounds(panel);
  const launcherBox = await bounds(launcher);
  const imBox = await bounds(page.getByRole('button', { name: '即时通讯' }));
  expect(launcherBox.y + launcherBox.height).toBeLessThan(imBox.y);

  await movePanel(page, -200, -40);
  await expect
    .poll(async () => Math.round((await bounds(panel)).x))
    .toBe(Math.round(initial.x - 200));
  await expect
    .poll(async () => Math.round((await bounds(panel)).y))
    .toBe(Math.round(initial.y - 40));
  await movePanel(page, -100, 80);
  const moved = await bounds(panel);
  expect(Math.round(moved.x)).toBe(Math.round(initial.x - 300));
  expect(Math.round(moved.y)).toBe(Math.round(initial.y + 40));
  expect(await bounds(launcher)).toEqual(launcherBox);

  await page.getByRole('button', { name: '关闭 AI 助手' }).click();
  await expect(panel).toHaveCount(0);
  await launcher.click();
  await expect(panel).toBeVisible();
  expect(await bounds(panel)).toEqual(moved);
  await page.screenshot({ path: testInfo.outputPath('dragged-chat-with-im.png') });
  await page.reload();
  await expect(panel).toBeVisible();
  expect(await bounds(panel)).toEqual(initial);
});

test('hidden-title handle respects viewport edges and panel/viewport resize', async ({ page }) => {
  await page.goto('/e2e/fixtures/agent-chat.html?mode=floating&width=420&hideTitle');
  const panel = page.locator('[data-agent-bubble-panel]');
  await expect(panel).toBeVisible();
  await expect(page.getByText('业务办理助手')).toHaveCount(0);
  await movePanel(page, -1800, -1200);
  await expect
    .poll(async () => {
      const box = await bounds(panel);
      return { x: Math.round(box.x), y: Math.round(box.y) };
    })
    .toEqual({ x: 8, y: 8 });
  await movePanel(page, 1800, 1200);
  await expect
    .poll(async () => {
      const box = await bounds(panel);
      return { right: Math.round(box.x + box.width), bottom: Math.round(box.y + box.height) };
    })
    .toEqual({ right: 1192, bottom: 892 });

  await panel.evaluate((element) => {
    element.style.width = '540px';
  });
  await expect
    .poll(async () => {
      const box = await bounds(panel);
      return Math.round(box.x + box.width);
    })
    .toBeLessThanOrEqual(1192);
  await page.setViewportSize({ width: 680, height: 600 });
  await expect
    .poll(async () => {
      const box = await bounds(panel);
      return (
        box.x >= 7.5 && box.y >= 7.5 && box.x + box.width <= 672.5 && box.y + box.height <= 592.5
      );
    })
    .toBe(true);
  await expect(page.getByRole('textbox')).toBeInViewport();
  await expect(page.getByRole('button', { name: '关闭 AI 助手' })).toBeInViewport();
});

test('moving the panel preserves controls, input, session switching and file drops', async ({
  page,
}) => {
  await page.goto('/e2e/fixtures/agent-chat.html?mode=floating&width=420');
  const panel = page.locator('[data-agent-bubble-panel]');
  await expect(panel).toBeVisible();
  await movePanel(page, -300, 30);
  const moved = await bounds(panel);
  const toggle = page.getByRole('button', { name: '展开会话侧栏' });
  const buttonBox = await bounds(toggle);
  await page.mouse.move(buttonBox.x + 10, buttonBox.y + 10);
  await page.mouse.down();
  await page.mouse.move(buttonBox.x + 60, buttonBox.y + 45, { steps: 5 });
  await page.mouse.up();
  expect(await bounds(panel)).toEqual(moved);
  await toggle.click();
  await page.getByRole('dialog').getByText('审批事项').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('已进入审批事项会话')).toBeVisible();

  const input = page.getByRole('textbox');
  await input.fill('检查拖动后的消息输入');
  await expect(input).toHaveValue('检查拖动后的消息输入');
  await input.press('Enter');
  await expect(input).toHaveValue('');
  const transfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(['库存数据'], '拖放上传.txt', { type: 'text/plain' }));
    return data;
  });
  await panel.dispatchEvent('dragover', { dataTransfer: transfer });
  await expect(page.getByRole('status')).toContainText('拖放文件');
  await panel.dispatchEvent('drop', { dataTransfer: transfer });
  await expect(page.getByText('拖放上传.txt')).toBeVisible();
  await expect(page.getByRole('status')).toHaveCount(0);
  expect(await bounds(panel)).toEqual(moved);
  await expect(input).toBeInViewport();
});

test('inline and editor preview keep their existing mouse behavior', async ({ page }) => {
  for (const query of ['width=900', 'mode=floating&width=420&preview']) {
    await page.goto(`/e2e/fixtures/agent-chat.html?${query}`);
    const panel = page.locator('[data-agent-bubble-panel]');
    await expect(panel).toBeVisible();
    const initial = await bounds(panel);
    const handle = await bounds(page.locator('[data-agent-bubble-header]'));
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(handle.x + handle.width / 2 - 100, handle.y + 50, { steps: 6 });
    await page.mouse.up();
    expect(await bounds(panel)).toEqual(initial);
  }
});
