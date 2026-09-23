import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 1000 } });
test.describe.configure({ timeout: 120_000 });

for (const mode of ['iframe', 'direct'] as const) {
  test(`${mode} 画布缩放后，连续拖动组件仍能放进已选中的空根容器`, async ({ page }) => {
    await page.goto(`/canvas-drag-e2e.html?mode=${mode}`);
    const root =
      mode === 'iframe'
        ? page.frameLocator('#root iframe').getByTestId('canvas-root-container')
        : page.getByTestId('canvas-root-container');
    await expect(root).toBeVisible();
    await expect(page.locator('.selection-overlay')).toBeVisible();
    await page.locator('.canvas-zoom-hud__scale').click();
    await page.getByRole('button', { name: '50%', exact: true }).click();
    await expect(page.locator('.canvas-zoom-hud__scale')).toHaveText('50%');

    for (const [index, componentType] of ['Layout', 'Button'].entries()) {
      const paletteItem = page.locator('[draggable][title]').filter({
        has: page.getByText(componentType === 'Layout' ? /^(布局|Layout)$/ : /^(按钮|Button)$/),
      });
      const source = await paletteItem.boundingBox();
      const target = await root.boundingBox();
      if (!source || !target) throw new Error('Missing palette or canvas bounds');
      const start = { x: source.x + source.width / 2, y: source.y + source.height / 2 };
      const end = { x: target.x + target.width * 0.3, y: target.y + target.height * 0.3 };
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      // The old one-move synthetic test never exercised the active pointer session.
      await page.mouse.move(start.x + 12, start.y + 2, { steps: 3 });
      await page.mouse.move(end.x, end.y, { steps: 15 });
      await expect(page.locator('.canvas-drop-indicator')).toBeVisible();
      await page.mouse.up();
      await expect(page.getByTestId('insertions')).toHaveText(
        JSON.stringify(
          ['Layout', 'Button'].slice(0, index + 1).map((type) => ({
            componentType: type,
            target: { placement: 'inside', targetNodeSchemaId: 'root-container' },
          })),
        ),
      );
      await expect(page.locator('.canvas-drag-preview')).toHaveCount(0);
    }
  });
}
