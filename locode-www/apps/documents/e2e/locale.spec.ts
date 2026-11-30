import { expect, test } from '@playwright/test';

test('switches appearance directly in the toolbar on desktop and mobile', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto('/documents/guide/ide-overview');
  const toolbar = page.locator('.VPNavBar');
  const appearance = page.locator('.portal-header').getByRole('switch');
  const overflow = toolbar.getByRole('button', { name: 'extra navigation' });
  await expect(overflow).toHaveCount(0);
  await expect(toolbar.getByRole('switch')).toHaveCount(0);
  await expect(appearance).toBeInViewport({ ratio: 1 });
  await expect(appearance).toHaveAccessibleName('切换到深色主题');
  await appearance.click();
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);

  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  await expect(overflow).toHaveCount(0);
  await expect(appearance).toBeInViewport({ ratio: 1 });
  await expect(appearance).toHaveAccessibleName('切换到浅色主题');
  await expect(appearance).toBeChecked();
  await appearance.press('Space');
  await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);
  await expect(appearance).not.toBeChecked();
});

test('switches help chrome and search while preserving the route and Chinese article', async ({
  page,
}) => {
  page.on('pageerror', (error) => console.log('Documents page error:', error.message));
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto('/documents/reference/console/api-logs');
  const article = page.locator('.vp-doc');
  const originalArticle = await article.innerText();
  const originalUrl = page.url();
  const language = page.getByRole('combobox', { name: '界面语言' }).first();
  await expect(language).toHaveAttribute('title', '切换语言');
  await language.focus();
  await language.press('e');
  const languageEn = page.getByRole('combobox', { name: 'Interface language' }).first();
  await expect(languageEn).toHaveValue('en-US');
  const search = page.getByRole('button', { name: 'Search documentation' });
  await expect(page.locator('.VPNavBarMenu')).toHaveCount(0);
  await expect(
    page.getByRole('navigation', { name: 'Sidebar navigation' }).getByRole('heading', {
      name: 'Quick start',
    }),
  ).toBeVisible();
  const siteNavigation = page.getByRole('navigation', { name: 'Site navigation' });
  const developmentCenter = siteNavigation.getByRole('link', { name: 'Development Center' });
  await expect(developmentCenter).toHaveAttribute('href', '/admin');
  await expect(siteNavigation.getByRole('link', { name: 'Docs' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  const toolbarIcons = page.locator('.VPNavBar .documents-toolbar-icon');
  await expect(toolbarIcons).toHaveCount(1);
  for (const icon of await toolbarIcons.all()) {
    const decodedWidth = await icon.evaluate(async (el) => {
      const mask = getComputedStyle(el, '::before').maskImage;
      const url = /^url\("(.*)"\)$/.exec(mask)?.[1];
      if (!url) throw new Error(`Expected a toolbar icon URL, got ${mask}`);
      const image = new Image();
      image.src = url;
      await image.decode();
      return image.naturalWidth;
    });
    expect(decodedWidth).toBeGreaterThan(0);
  }
  await expect(
    page.locator('.portal-header').getByRole('switch', { name: /Switch to (light|dark) theme/ }),
  ).toBeVisible();
  const rects = await Promise.all(
    [search, languageEn].map((control) =>
      control.evaluate((el) => el.getBoundingClientRect().toJSON()),
    ),
  );
  const rowCenter = rects[0].top + rects[0].height / 2;
  for (const rect of rects) {
    expect(rect.top).toBeLessThan(rowCenter);
    expect(rect.bottom).toBeGreaterThan(rowCenter);
  }
  expect(rects[0].width).toBeGreaterThan(400);
  expect(rects[0].right).toBeLessThanOrEqual(rects[1].left);
  expect(rects[1].width).toBeLessThanOrEqual(44);
  await expect(page.getByRole('link', { name: 'Back to homepage' })).toBeVisible();
  const footer = page.getByRole('contentinfo', { name: 'Centit · Locode' });
  await expect(
    footer.getByText('@2018 江苏南大先腾信息产业股份有限公司. All rights reserved.'),
  ).toBeVisible();
  await expect(footer.getByText('Hotline 025-84207500-100')).toBeVisible();
  expect(await article.innerText()).toBe(originalArticle);
  expect(page.url()).toBe(originalUrl);
  await search.click();
  const query = page.getByRole('searchbox');
  await query.fill('qwertyuiopasdfghzxcvbnm');
  await expect(page.getByText(/^No results found/)).toBeVisible();
  await page.keyboard.press('Escape');
  await languageEn.selectOption('zh-CN');
  await expect(page.getByRole('button', { name: '搜索文档' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('combobox', { name: '界面语言' }).first()).toHaveValue('zh-CN');
  expect(await article.innerText()).toBe(originalArticle);
});
