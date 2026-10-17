import { expect, test } from '@playwright/test';

test('the company footer stays 22px high and on one accessible line in both languages', async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto('/ontology-e2e.html');

  const footer = page.getByRole('contentinfo');
  await expect(footer).toBeVisible({ timeout: 30_000 });
  const registration = footer.getByRole('link', { name: '苏ICP备10211477号-3' });
  await expect(registration).toHaveAttribute('href', 'http://beian.miit.gov.cn/');
  await expect(registration).toHaveAttribute('target', '_blank');
  const logo = footer.getByRole('img');
  await expect(logo).toBeVisible();
  await expect
    .poll(() => logo.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);

  for (const locale of ['zh-CN', 'en-US'] as const) {
    await page.setViewportSize({ width: 1920, height: 900 });
    if (locale === 'en-US') {
      await page.getByRole('button', { name: '语言', exact: true }).click();
      await page.getByRole('button', { name: 'English', exact: true }).click();
    }
    await expect(footer).toContainText(
      locale === 'zh-CN' ? '咨询热线 025-84207500-100' : 'Hotline 025-84207500-100',
    );
    await expect(footer).toContainText('江苏南大先腾信息产业股份有限公司');
    await expect(footer).toContainText(locale === 'zh-CN' ? '版权所有' : 'All rights reserved');
    await expect(footer).not.toContainText(/Schema:|UTF-8|TypeScript React|错误:|警告:/);

    for (const width of [1920, 1024, 640, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const metrics = await footer.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        const content = element.querySelector('.editor-status-bar__content')!;
        const contentBounds = content.getBoundingClientRect();
        const logoBounds = content.querySelector('img')!.getBoundingClientRect();
        const infoBounds = content
          .querySelector('.editor-status-bar__info')!
          .getBoundingClientRect();
        const hotlineBounds = content
          .querySelector('.editor-status-bar__hotline')!
          .getBoundingClientRect();
        return {
          height: bounds.height,
          bottom: bounds.bottom,
          width: bounds.width,
          scrollHeight: element.scrollHeight,
          clientHeight: element.clientHeight,
          scrollWidth: element.scrollWidth,
          clientWidth: element.clientWidth,
          overflowX: getComputedStyle(element).overflowX,
          whiteSpace: getComputedStyle(content).whiteSpace,
          contentHeight: contentBounds.height,
          contentWidth: contentBounds.width,
          logoInset: logoBounds.left - contentBounds.left,
          hotlineInset: contentBounds.right - hotlineBounds.right,
          infoCenterOffset: (infoBounds.left + infoBounds.right - bounds.left - bounds.right) / 2,
          leftGap: infoBounds.left - logoBounds.right,
          rightGap: hotlineBounds.left - infoBounds.right,
        };
      });
      expect(metrics.height).toBe(22);
      expect(metrics.bottom).toBe(900);
      expect(metrics.width).toBeLessThanOrEqual(width);
      expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.clientHeight + 1);
      expect(metrics.contentHeight).toBeLessThanOrEqual(22);
      expect(metrics.whiteSpace).toBe('nowrap');
      expect(metrics.overflowX).toBe('auto');
      expect(metrics.logoInset).toBeCloseTo(12, 0);
      expect(metrics.hotlineInset).toBeCloseTo(12, 0);
      expect(metrics.leftGap).toBeGreaterThanOrEqual(16);
      expect(metrics.rightGap).toBeGreaterThanOrEqual(16);
      if (metrics.scrollWidth <= metrics.clientWidth) {
        expect(Math.abs(metrics.infoCenterOffset)).toBeLessThanOrEqual(1);
      }
      if (width === 320) {
        expect(metrics.scrollWidth).toBeGreaterThan(metrics.clientWidth);
        await registration.scrollIntoViewIfNeeded();
        await expect(registration).toBeInViewport({ ratio: 0.99 });
        const [linkBounds, footerBounds] = await Promise.all([
          registration.boundingBox(),
          footer.boundingBox(),
        ]);
        expect(linkBounds!.x).toBeGreaterThanOrEqual(footerBounds!.x - 1);
        expect(linkBounds!.x + linkBounds!.width).toBeLessThanOrEqual(
          footerBounds!.x + footerBounds!.width + 1,
        );
        const hotline = footer.locator('.editor-status-bar__hotline');
        await hotline.scrollIntoViewIfNeeded();
        await expect(hotline).toBeInViewport({ ratio: 0.99 });
        expect(await footer.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
      }
      if (width === 1920 || width === 320) {
        await page.screenshot({ path: testInfo.outputPath(`status-bar-${locale}-${width}.png`) });
      }
    }
  }
  expect(errors).toEqual([]);
});
