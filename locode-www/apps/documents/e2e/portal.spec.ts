import { expect, test, type Locator } from '@playwright/test';

async function expectFooterAtWindowBottom(footer: Locator) {
  const edges = await footer.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const width = document.body.clientWidth;
    const y = rect.top + rect.height / 2;
    return {
      left: rect.left,
      rightGap: width - rect.right,
      bottomGap: window.innerHeight - rect.bottom,
      leftVisible: element.contains(document.elementFromPoint(1, y)),
      rightVisible: element.contains(document.elementFromPoint(width - 2, y)),
    };
  });
  expect(edges).toEqual({
    left: 0,
    rightGap: 0,
    bottomGap: 0,
    leftVisible: true,
    rightVisible: true,
  });
}

test('offers anonymous readers the development center, login and registration', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/documents/');
  const portal = page.locator('.portal-header');
  const developmentCenter = portal.getByRole('link', { name: '研发中心', exact: true });
  await expect(developmentCenter).toBeInViewport();
  await expect(developmentCenter).toHaveAttribute('href', '/admin');
  await expect(developmentCenter).toHaveAttribute('target', '_blank');
  await expect(page.getByRole('combobox', { name: '界面语言' })).toBeInViewport();
  const login = portal.getByRole('link', { name: '登录' });
  const register = portal.getByRole('link', { name: '注册' });
  await expect(login).toBeInViewport();
  await expect(register).toBeInViewport();

  const search = page.getByRole('button', { name: '搜索文档' });
  await expect(search).toBeInViewport({ ratio: 1 });
  expect((await search.boundingBox())?.width).toBeGreaterThan(128);

  await page.locator('.VPLocalNav').getByRole('button', { name: '菜单', exact: true }).click();
  const tree = page.getByRole('navigation', { name: '侧边导航' });
  await expect(tree.getByRole('link', { name: '文件树工具栏' })).toBeVisible();
  await tree.locator('a[href="/documents/quick-start/"]').click();
  await expect(page).toHaveURL(/\/quick-start\/$/);
  await expect(login).toHaveAttribute(
    'href',
    '/admin?redirect=%2Fdocuments%2Fquick-start%2F#login',
  );
  await expect(register).toHaveAttribute(
    'href',
    '/admin?redirect=%2Fdocuments%2Fquick-start%2F#register',
  );
});

test('shows the shared brand and company footer on a narrow documentation homepage', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/documents/');
  const home = page.getByRole('link', { name: '返回首页', exact: true });
  const documentsHome = page.getByRole('link', { name: 'Locode IDE', exact: true });
  await expect(home).toBeInViewport();
  await expect(home).toHaveAttribute('href', '/home');
  await expect(documentsHome).toBeInViewport();
  await expect(documentsHome).toHaveAttribute('href', '/documents/');
  const logo = home.locator('img');
  await expect(logo).toHaveAttribute('src', /^data:image\/png;base64,|locode-logo[^/]*\.png$/);
  await expect(logo).toHaveJSProperty('naturalWidth', 128);
  const footer = page.getByRole('contentinfo', { name: '南大先腾 · 乐扣' });
  await expectFooterAtWindowBottom(footer);
  await expect(footer.getByRole('img', { name: '南大先腾 · 乐扣' })).toBeInViewport();
  await expect(footer.getByRole('link', { name: '苏ICP备10211477号-3' })).toHaveAttribute(
    'href',
    'http://beian.miit.gov.cn/',
  );
  await expect(
    footer.getByText('@2018 江苏南大先腾信息产业股份有限公司 版权所有'),
  ).toBeInViewport();
  await expect(footer.getByText('咨询热线 025-84207500-100')).toBeInViewport();
  expect(await footer.evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(375);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

for (const width of [1024, 1920]) {
  test(`keeps the footer below both scrollable panes at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 600 });
    await page.goto('/documents/reference/console/api-logs');
    const articleTitle = page.locator('.vp-doc h1');
    await expect(articleTitle).toBeInViewport();
    const footer = page.getByRole('contentinfo', { name: '南大先腾 · 乐扣' });
    await expectFooterAtWindowBottom(footer);
    const footerTop = await footer.evaluate((el) => el.getBoundingClientRect().top);
    expect(600 - footerTop).toBeLessThanOrEqual(28);

    const lastSidebarLink = page
      .locator('.VPSidebar')
      .getByRole('link', { name: '常见问题', exact: true });
    await lastSidebarLink.scrollIntoViewIfNeeded();
    await expect(articleTitle).toBeInViewport();
    await expect(lastSidebarLink).toBeInViewport({ ratio: 1 });
    expect(
      await lastSidebarLink.evaluate((el) => el.getBoundingClientRect().bottom),
    ).toBeLessThanOrEqual(footerTop);

    const nextArticle = page.locator('.VPDocFooter').getByRole('link', { name: /下一页/ });
    await nextArticle.scrollIntoViewIfNeeded();
    await expect(nextArticle).toBeInViewport({ ratio: 1 });
    expect(
      await nextArticle.evaluate((el) => el.getBoundingClientRect().bottom),
    ).toBeLessThanOrEqual(footerTop);
    await expect(lastSidebarLink).toBeInViewport({ ratio: 1 });
    await expectFooterAtWindowBottom(footer);
  });
}

test('keeps every chapter expanded while switching articles from the sidebar', async ({ page }) => {
  await page.goto('/documents/');
  const tree = page.getByRole('navigation', { name: '侧边导航' });
  const chapters = tree.getByRole('heading', { level: 2 });
  const chapterNames = ['快速开始', '项目实战', '操作指南', '深入理解', '常见问题'];
  await expect(chapters).toHaveText(chapterNames);
  const firstOpen = tree.getByRole('link', { name: '第一次打开 IDE' });
  await expect(firstOpen).toBeInViewport();
  await firstOpen.click();
  await expect(page).toHaveURL(/\/documents\/quick-start\/first-open$/);
  await expect(page.locator('.vp-doc h1')).toContainText('第一次打开 IDE');
  await expect(chapters).toHaveText(chapterNames);
  await expect(tree.locator('.VPSidebarItem.collapsed')).toHaveCount(0);
  await expect(tree.getByRole('button', { name: '操作指南' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );

  await tree.getByRole('link', { name: '文件树工具栏' }).click();
  await expect(page).toHaveURL(/\/documents\/reference\/files-tabs\/file-tree-toolbar$/);
  await expect(chapters).toHaveText(chapterNames);
  await expect(firstOpen).toBeVisible();
  await expect(tree.getByRole('link', { name: '页面 Schema', exact: true })).toBeVisible();
});

test('reveals and highlights a search result in the sidebar, reopening its chapter', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/documents/');
  const sidebar = page.locator('.VPSidebar');
  const quickStart = sidebar.getByRole('button', { name: '快速开始' });
  const guide = sidebar.getByRole('button', { name: '操作指南' });
  const activeLink = sidebar.locator('a[href="/documents/reference/inspector/flow-logic"]');
  await expect(quickStart).toHaveAttribute('aria-expanded', 'true');
  await expect(activeLink).not.toBeInViewport();
  await guide.click();
  await expect(guide).toHaveAttribute('aria-expanded', 'false');
  await expect(activeLink).toBeHidden();

  await page.getByRole('button', { name: '搜索文档' }).click();
  await page.getByRole('searchbox').fill('流程连线条件与上下文逻辑');
  await page
    .getByRole('listbox')
    .locator('a[href*="/reference/inspector/flow-logic"]')
    .first()
    .click();
  await expect(page.locator('.vp-doc h1')).toContainText('流程连线条件与上下文逻辑');
  await expect(guide).toHaveAttribute('aria-expanded', 'true');
  await expect(activeLink).toHaveAttribute('aria-current', 'page');
  await expect(activeLink).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const target =
          document.getElementById(decodeURIComponent(location.hash.slice(1))) ??
          document.querySelector('.vp-doc h1')!;
        return (
          target.getBoundingClientRect().top -
          document.querySelector('.VPLocalNav')!.getBoundingClientRect().bottom
        );
      }),
    )
    .toBeGreaterThanOrEqual(0);
  await expect(quickStart).toHaveAttribute('aria-expanded', 'true');
  await expect(sidebar.locator('.VPSidebarItem.collapsed')).toHaveCount(0);
});

test('logs out an authenticated reader from the article and updates other open tabs', async ({
  page,
}) => {
  await page.context().route('**/sys/auth/currentUser', (route) =>
    route.fulfill({
      json: {
        code: 0,
        data: { userCode: 'docs-reader', loginName: 'reader', userName: '文档读者' },
      },
    }),
  );
  await page
    .context()
    .route('**/sys/auth/loginInfo', (route) =>
      route.fulfill({ json: { code: 0, data: { accessToken: 'docs-test-token' } } }),
    );

  await page.context().route('**/sys/auth/logout', (route) => route.fulfill({ json: { code: 0 } }));
  await page.goto('/documents/');
  await page.evaluate(() => {
    localStorage.setItem('locode2_store', JSON.stringify({ accessToken: 'docs-test-token' }));
  });
  await page.reload();
  const portal = page.locator('.portal-header');
  await expect(portal.getByText('文档读者', { exact: true })).toBeVisible();
  await expect(portal.getByRole('link', { name: '研发中心', exact: true })).toHaveAttribute(
    'href',
    '/admin',
  );
  await expect(portal.getByRole('link', { name: '登录' })).toHaveCount(0);
  await expect(portal.getByRole('link', { name: '注册' })).toHaveCount(0);
  const developmentCenter = portal.getByRole('link', { name: '研发中心', exact: true });
  await developmentCenter.focus();

  const otherTab = await page.context().newPage();
  await otherTab.goto('/documents/quick-start/');
  const articleAccount = otherTab.locator('.portal-header');
  await expect(articleAccount.getByText('文档读者')).toBeVisible();
  const logout = articleAccount.getByRole('button', { name: '退出登录' });
  const [request] = await Promise.all([
    otherTab.waitForRequest('**/sys/auth/logout'),
    logout.click(),
  ]);
  expect(request.method()).toBe('POST');
  await expect(logout).toBeHidden();
  await expect(articleAccount.getByRole('link', { name: '登录' })).toBeFocused();
  await expect(articleAccount.getByRole('link', { name: '登录' })).toHaveAttribute(
    'href',
    '/admin?redirect=%2Fdocuments%2Fquick-start%2F#login',
  );
  await expect(articleAccount.getByRole('link', { name: '注册' })).toHaveAttribute(
    'href',
    '/admin?redirect=%2Fdocuments%2Fquick-start%2F#register',
  );
  await expect(portal.getByRole('link', { name: '登录' })).toBeVisible();
  await expect(developmentCenter).toBeFocused();
  await expect(portal.getByText('文档读者', { exact: true })).toHaveCount(0);
  await otherTab.reload();
  await expect(articleAccount.getByRole('link', { name: '登录' })).toBeVisible();
  await expect(logout).toBeHidden();
});
