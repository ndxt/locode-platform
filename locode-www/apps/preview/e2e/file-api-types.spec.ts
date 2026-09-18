import { expect, test } from '@playwright/test';

test('API type badges keep equal widths and support file selection', async ({ page }) => {
  await page.goto('/e2e/fixtures/file-api-types.html');
  const badges = page.getByRole('img');
  await expect(badges).toHaveCount(8);
  await expect(badges.locator('svg.lucide-plug')).toHaveCount(8);
  const boxes = await badges.evaluateAll((elements) =>
    elements.map((element) => {
      const box = element.getBoundingClientRect();
      return { x: box.x, width: box.width, height: box.height };
    }),
  );
  expect(boxes.every((box) => box.width === 32 && box.height === 18 && box.x === boxes[0]!.x)).toBe(
    true,
  );
  await page.getByRole('img', { name: 'DELETE', exact: true }).click();
  await expect(page.locator('#root > div')).toHaveAttribute('data-active-file', '3');
  await page.locator('#root > div').screenshot({ path: 'test-results/file-api-types.png' });
  await page.locator('body').evaluate((element) => {
    element.className = 'theme-dark';
  });
  await page.locator('#root > div').screenshot({ path: 'test-results/file-api-types-dark.png' });
});
