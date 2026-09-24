import { expect, test, type Locator, type Page } from '@playwright/test';

test.describe.configure({ timeout: 120_000 });

function workspaceId(testName: string): string {
  return `ai-float-${testName}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function openFixture(page: Page, id: string): Promise<void> {
  await page.goto(`/ai-auxiliary-panel-e2e.html?workspace=${encodeURIComponent(id)}`);
  await expect(page.getByTestId('workspace-canvas')).toBeVisible();
  await expect(page.locator('.locode-agent-panel .composer textarea')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator('[data-auxiliary-panel-mode]')).toHaveAttribute(
    'data-auxiliary-panel-mode',
    'docked',
  );
}

async function dragBy(
  page: Page,
  locator: Locator,
  deltaX: number,
  deltaY: number,
  startOffset = { x: 80, y: 16 },
): Promise<void> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Drag target has no bounding box');
  const startX = box.x + Math.min(startOffset.x, Math.max(2, box.width - 2));
  const startY = box.y + Math.min(startOffset.y, Math.max(2, box.height - 2));
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + deltaX, startY + deltaY, { steps: 8 });
  await page.mouse.up();
}

test('AI Agents 在弹出、拖动、缩放和恢复停靠中保持聊天草稿，画布立即收回宽度', async ({ page }) => {
  const id = workspaceId('interaction');
  await openFixture(page, id);

  const canvas = page.getByTestId('workspace-canvas');
  const composer = page.locator('.locode-agent-panel .composer textarea');
  const frame = page.locator('[data-auxiliary-panel-mode]');
  const draft = '先保留这段未发送的聊天内容';
  await composer.fill(draft);

  const dockedCanvasBox = await canvas.boundingBox();
  if (!dockedCanvasBox) throw new Error('Docked canvas has no bounding box');

  await page.getByRole('button', { name: /\u5f39\u51faAI Agents|Pop out AI Agents/ }).click();
  await expect(frame).toHaveAttribute('data-auxiliary-panel-mode', 'floating');
  await expect(composer).toHaveValue(draft);
  await expect(page.locator('[data-auxiliary-panel-resize]')).toHaveCount(8);

  const floatingCanvasBox = await canvas.boundingBox();
  if (!floatingCanvasBox) throw new Error('Floating canvas has no bounding box');
  expect(floatingCanvasBox.width).toBeGreaterThan(dockedCanvasBox.width + 300);

  const beforeDrag = await frame.boundingBox();
  if (!beforeDrag) throw new Error('Floating frame has no bounding box');
  await dragBy(page, frame.locator('[data-auxiliary-panel-drag-handle="true"]'), -160, 36);
  await expect(composer).toHaveValue(draft);
  const afterDrag = await frame.boundingBox();
  if (!afterDrag) throw new Error('Dragged frame has no bounding box');
  expect(afterDrag.x).toBeLessThan(beforeDrag.x - 100);

  const beforeResize = await frame.boundingBox();
  if (!beforeResize) throw new Error('Floating frame has no bounding box before resize');
  await dragBy(page, frame.locator('[data-auxiliary-panel-resize="se"]'), -60, -80, {
    x: 4,
    y: 4,
  });
  await expect(composer).toHaveValue(draft);
  const afterResize = await frame.boundingBox();
  if (!afterResize) throw new Error('Floating frame has no bounding box after resize');
  expect(afterResize.width).toBeLessThan(beforeResize.width);
  expect(afterResize.height).toBeLessThan(beforeResize.height);
  expect(afterResize.width).toBeGreaterThanOrEqual(360);
  expect(afterResize.height).toBeGreaterThanOrEqual(320);

  await page
    .getByRole('button', { name: /\u5c06AI Agents\u6062\u590d\u505c\u9760|Dock AI Agents/ })
    .click();
  await expect(frame).toHaveAttribute('data-auxiliary-panel-mode', 'docked');
  await expect(composer).toHaveValue(draft);
});

test('浮动模式在隐藏重开和页面刷新后保持', async ({ page }) => {
  const id = workspaceId('persistence');
  await openFixture(page, id);

  const panelToggle = page.getByRole('button', { name: 'AI Agents', exact: true });
  const composer = page.locator('.locode-agent-panel .composer textarea');
  const draft = '隐藏后仍需保留的聊天草稿';
  await composer.fill(draft);
  await page.getByRole('button', { name: /\u5f39\u51faAI Agents|Pop out AI Agents/ }).click();
  await expect(page.locator('[data-auxiliary-panel-mode]')).toHaveAttribute(
    'data-auxiliary-panel-mode',
    'floating',
  );

  await panelToggle.click();
  await expect(page.locator('[data-auxiliary-panel-mode]')).toBeHidden();
  await expect(composer).toHaveValue(draft);
  await panelToggle.click();
  await expect(page.locator('[data-auxiliary-panel-mode]')).toHaveAttribute(
    'data-auxiliary-panel-mode',
    'floating',
  );
  await expect(composer).toHaveValue(draft);

  await page.waitForFunction(
    ({ workspace }) => {
      const raw = localStorage.getItem(`shenbi:workspace:${workspace}:layout:workbench`);
      if (!raw) return false;
      const state = JSON.parse(raw) as {
        showAssistantPanel?: boolean;
        auxiliaryPanelLayouts?: Record<string, { mode?: string }>;
      };
      return (
        state.showAssistantPanel === true &&
        state.auxiliaryPanelLayouts?.['locode-ai-agents']?.mode === 'floating'
      );
    },
    { workspace: id },
  );

  await page.reload();
  await expect(page.getByTestId('workspace-canvas')).toBeVisible();
  await expect(page.locator('[data-auxiliary-panel-mode]')).toHaveAttribute(
    'data-auxiliary-panel-mode',
    'floating',
  );
  await expect(page.locator('.locode-agent-panel .composer textarea')).toBeVisible();
});
