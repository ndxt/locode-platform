import { expect, test } from '@playwright/test';

test('switches help chrome and search while preserving the route and Chinese article', async ({ page }) => {
  page.on('pageerror', (error) => console.log('Documents page error:', error.message));
  await page.goto('/documents/quick-start/');
  const article = page.locator('.vp-doc');
  const originalArticle = await article.innerText();
  const originalUrl = page.url();
  const language = page.getByRole('combobox', { name: '界面语言' }).first();
  await language.selectOption('en-US');
  await expect(page.getByRole('combobox', { name: 'Interface language' }).first()).toHaveValue('en-US');
  await expect(page.locator('.VPNavBarMenuLink').filter({ hasText: 'Quick start' })).toBeVisible();
  expect(await article.innerText()).toBe(originalArticle);
  expect(page.url()).toBe(originalUrl);
  await page.getByRole('button', { name: 'Search documentation' }).click();
  const query = page.getByRole('searchbox');
  await query.fill('qwertyuiopasdfghzxcvbnm');
  await expect(page.getByText(/^No results found/)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('combobox', { name: 'Interface language' }).first().selectOption('zh-CN');
  await expect(page.getByRole('button', { name: '搜索文档' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('combobox', { name: '界面语言' }).first()).toHaveValue('zh-CN');
  expect(await article.innerText()).toBe(originalArticle);
});
