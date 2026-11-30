import { expect, test } from '@playwright/test';

test.describe('public product homepage', () => {
  test('serves the product overview, destinations and brand footer without JavaScript', async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({
      ...(baseURL && { baseURL }),
      javaScriptEnabled: false,
      viewport: { width: 375, height: 800 },
    });
    try {
      const page = await context.newPage();
      await page.goto('/');
      await expect(page).toHaveURL('/home');
      await expect(page.getByRole('heading', { level: 1 })).toContainText('放进同一张工程图纸');
      const actions = page.locator('.home-actions');
      const docs = actions.getByRole('link', { name: '文档中心' });
      const admin = actions.getByRole('link', { name: '进入研发中心' });
      await expect(docs).toBeInViewport();
      await expect(admin).toBeInViewport();
      const specialty = page.getByRole('link', { name: '领域中心' });
      await expect(specialty).toBeInViewport();
      await expect(specialty).toHaveAttribute('href', '/specialty');
      await expect(page.locator('.portal-header__nav a')).toHaveText([
        '文档中心',
        '模板中心',
        '领域中心',
        '研发中心',
      ]);
      await expect(docs).toHaveAttribute('href', '/documents/');
      await expect(admin).toHaveAttribute('href', '/admin');
      const image = page.getByRole('img', { name: /考勤申请审批列表/ });
      expect(await image.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(
        0,
      );
      await expect(
        page.getByRole('heading', { name: '把你的 AI，接到这张画布上。' }),
      ).toBeVisible();
      await expect(page.getByRole('link', { name: '了解 AI 协作与 MCP 接入' })).toHaveAttribute(
        'href',
        '/documents/guide/ai-agents-mcp.html',
      );
      const footer = page.getByRole('contentinfo');
      const logo = footer.getByRole('img', { name: '南大先腾 · 乐扣' });
      await logo.scrollIntoViewIfNeeded();
      expect(await logo.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      await expect(footer.getByRole('link', { name: '苏ICP备10211477号-3' })).toHaveAttribute(
        'href',
        'http://beian.miit.gov.cn/',
      );
      await expect(
        footer.getByText('@2018 江苏南大先腾信息产业股份有限公司 版权所有'),
      ).toBeVisible();
      await expect(footer.getByText('咨询热线 025-84207500-100')).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('shows the same portal navigation and marks the current section on every page', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 375, height: 800 });
    // Assert viewport geometry without the browser's temporary snapshot overlay.
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await page.goto('/home');
    const header = page.locator('header.portal-header');
    const appearance = header.getByRole('switch');
    const brand = header.getByRole('link', { name: '返回首页' });
    const links = header.getByRole('navigation', { name: '站点导航' }).getByRole('link');
    await expect(brand).toHaveAttribute('aria-current', 'page');
    await appearance.click();
    await expect(page.locator('html')).toHaveAttribute('data-portal-appearance', 'dark');
    const brandPosition = await brand.boundingBox();

    const workbenchScripts: string[] = [];
    let openingTemplateCenter = false;
    page.on('request', (request) => {
      if (!openingTemplateCenter || request.resourceType() !== 'script') return;
      const pathname = new URL(request.url()).pathname;
      if (/\/src\/(?:App|main)\.tsx$|\/packages\/engine\/src\//.test(pathname)) {
        workbenchScripts.push(pathname);
      }
    });
    for (const [label, path] of [
      ['文档中心', '/documents/'],
      ['模板中心', '/template'],
      ['领域中心', '/specialty'],
    ] as const) {
      openingTemplateCenter = path === '/template';
      await header.getByRole('link', { name: label, exact: true }).click();
      await expect(page).toHaveURL(path);
      await expect(links, `${label} 的站点导航`).toHaveText(
        ['文档中心', '模板中心', '领域中心', '研发中心'],
        { timeout: 25_000 },
      );
      const currentLink = header.locator('[aria-current="page"]');
      await expect(currentLink).toHaveText(label);
      await expect(currentLink).toBeInViewport({ ratio: 1 });
      await expect(currentLink.locator('.portal-header__selection')).toBeVisible();
      await expect(header).toHaveCSS('height', '65px');
      await expect.poll(() => brand.boundingBox()).toEqual(brandPosition);
      const footer = page.getByRole('contentinfo', { name: '南大先腾 · 乐扣' });
      await expect(footer).toBeAttached({ timeout: 25_000 });
      await expect(footer.getByRole('img')).toBeInViewport({ ratio: 1 });
      await expect(footer.getByRole('link', { name: '苏ICP备10211477号-3' })).toHaveAttribute(
        'href',
        'http://beian.miit.gov.cn/',
      );
      await expect(footer.getByText('咨询热线 025-84207500-100')).toBeInViewport({ ratio: 1 });
      if (path !== '/documents/') {
        await expect(page.getByRole('main', { name: label })).toBeVisible();
        await expect(page.getByRole('heading', { name: label, exact: true })).toHaveCount(0);
      }
      await page.setViewportSize({ width: 1280, height: 800 });
      await expect(header).toHaveCSS('height', '48px');
      await expect(footer).toBeInViewport({ ratio: 1 });
      await page.setViewportSize({ width: 375, height: 800 });
      await expect(appearance).toBeChecked();
      await expect(header.locator('.portal-header__account > :last-child')).toHaveAttribute(
        'role',
        'switch',
      );
    }
    expect(workbenchScripts).toEqual([]);

    await header.getByRole('link', { name: '返回首页' }).click();
    await expect(page).toHaveURL('/home');
    await expect(appearance).toBeChecked();
  });

  test('opens the development center in a separate tab from the portal header', async ({
    page,
  }) => {
    await page
      .context()
      .route('**/admin', (route) =>
        route.fulfill({ contentType: 'text/html', body: '<title>研发中心</title>' }),
      );
    await page.goto('/home');
    const link = page
      .locator('.portal-header')
      .getByRole('link', { name: '研发中心', exact: true });
    await expect(link.locator('svg')).toBeVisible();
    await expect(link).toHaveAttribute('title', '在新标签页打开');
    const [tab] = await Promise.all([page.waitForEvent('popup'), link.click()]);
    await expect(tab).toHaveURL('/admin');
    await expect(page).toHaveURL('/home');
    expect(await tab.evaluate(() => window.opener)).toBeNull();
    await tab.close();
  });

  test('slides the underline before leaving when native page transitions are unavailable', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/documents/');
    await page.addStyleTag({ content: '@view-transition { navigation: none; }' });
    await page.route('**/template', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<title>模板中心</title>' }),
    );
    const next = page
      .locator('.portal-header')
      .getByRole('link', { name: '模板中心', exact: true });
    const motion = await next.evaluate((element: HTMLAnchorElement) => {
      const selected = document.querySelector<HTMLElement>(
        'a[aria-current="page"] .portal-header__selection',
      )!;
      const from = selected.getBoundingClientRect().left;
      element.click();
      const underline = element.querySelector<HTMLElement>('.portal-header__selection')!;
      const animation = underline.getAnimations()[0]!;
      animation.pause();
      const leftAt = (time: number) => {
        animation.currentTime = time;
        return underline.getBoundingClientRect().left;
      };
      const positions = [leftAt(0), leftAt(90), leftAt(240)];
      const stillOnDocs = window.location.pathname.endsWith('/documents/');
      animation.play();
      return { from, positions, stillOnDocs };
    });
    const [start, middle, end] = motion.positions;
    expect(motion.stillOnDocs).toBe(true);
    expect(start).toBeCloseTo(motion.from, 0);
    expect(middle!).toBeGreaterThan(start! + 5);
    expect(end!).toBeGreaterThan(middle! + 5);
    await expect(page).toHaveURL('/template');
  });

  test('demonstrates both AI entry points and preserves a manually selected preview step', async ({
    page,
  }) => {
    await page.goto('/home');
    const section = page.locator('[data-ai-showcase]');
    const demo = section.locator('[data-ai-demo]');
    const steps = section.getByRole('group', { name: '查看 AI 修改页面的三个步骤' });
    await steps.getByRole('button', { name: /理解当前页面/ }).click();
    await expect(demo).toHaveAttribute('data-ai-state', '0');
    await expect(section.locator('.ai-filter')).toBeHidden();

    await section.getByRole('button', { name: /外部 AI MCP 接入/ }).click();
    await expect(section.locator('[data-ai-source]')).toHaveText('外部 AI · 通过 MCP 连接');
    await expect(section.locator('[data-ai-context]')).toContainText('Codex');

    await steps.getByRole('button', { name: /生成修改草稿/ }).click();
    await expect(demo).toHaveAttribute('data-ai-state', '1');
    await expect(section.locator('.ai-filter')).toBeVisible();
    await expect(section.locator('.ai-table__head')).toContainText('审批状态');
    await expect(section.locator('[data-ai-code]')).toContainText('"component": "Select"');

    await steps.getByRole('button', { name: /回到画布接着改/ }).click();
    await expect(demo).toHaveAttribute('data-ai-state', '2');
    await expect(section.locator('[data-ai-preview-status]')).toHaveText('画布预览');
    await section.getByRole('button', { name: /内置 Agent ShenBi/ }).click();
    await expect(section.locator('[data-ai-source]')).toHaveText('ShenBi · 内置 Agent');
    await expect(demo).toHaveAttribute('data-ai-state', '2');
    await page.mouse.wheel(0, 240);
    await expect(demo).toHaveAttribute('data-ai-state', '2');
  });

  test('types and streams while building, pauses playback and cycles all three artifact cases', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.clock.install();
    await page.goto('/home#ai-zone');
    const section = page.locator('[data-ai-showcase]');
    const demo = section.locator('[data-ai-demo]');
    await demo.scrollIntoViewIfNeeded();
    await page.clock.runFor(850);
    const question = await section.locator('[data-ai-question]').innerText();
    expect(question.length).toBeGreaterThan(3);
    expect(question.length).toBeLessThan(32);
    await expect(demo).toHaveAttribute('data-ai-state', '0');

    await page.clock.runFor(5_000);
    await expect(demo).toHaveAttribute('data-ai-phase', 'streaming');
    const built = Number(await demo.getAttribute('data-ai-built'));
    expect(built).toBeGreaterThan(0);
    expect(built).toBeLessThan(8);
    const partialCode = await section.locator('[data-ai-code]').innerText();
    expect(partialCode).toContain('"component"');

    await section.getByRole('button', { name: '暂停 AI 生成演示' }).click();
    const frozenCode = await section.locator('[data-ai-code]').textContent();
    await page.clock.runFor(2_000);
    expect(await section.locator('[data-ai-code]').textContent()).toBe(frozenCode);
    await section.getByRole('button', { name: '播放 AI 生成演示' }).click();
    await page.clock.runFor(7_000);
    await expect(demo).toHaveAttribute('data-ai-phase', 'complete');
    await expect(demo).toHaveAttribute('data-ai-built', '8');

    await page.clock.runFor(4_000);
    await expect(demo).toHaveAttribute('data-ai-case-active', 'gateway');
    await expect(section.locator('[data-ai-file]')).toHaveText('申请查询.api.json');
    await page.clock.runFor(16_000);
    await expect(demo).toHaveAttribute('data-ai-case-active', 'workflow');
    await section.getByRole('button', { name: /回到画布接着改/ }).click();
    await expect(section.locator('.ai-graph-node.is-built')).toHaveCount(8);
    await expect(section.locator('.ai-graph-edge.is-built')).toHaveCount(8);
    await section.getByRole('button', { name: '重播当前 AI 生成演示' }).click();
    await expect(demo).toHaveAttribute('data-ai-state', '0');
    await expect(demo).toHaveAttribute('data-ai-built', '0');
  });

  test('keeps AI controls usable on mobile with reduced motion', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/home');
    const section = page.locator('[data-ai-showcase]');
    await section.getByRole('button', { name: /外部 AI MCP 接入/ }).click();
    await section.getByRole('button', { name: /回到画布接着改/ }).click();
    await expect(section.locator('[data-ai-demo]')).toHaveAttribute('data-ai-state', '2');
    await expect(section.locator('[data-ai-preview-status]')).toHaveText('画布预览');
    await section.getByRole('button', { name: /设计工作流/ }).click();
    await expect(section.locator('[data-ai-demo]')).toHaveAttribute(
      'data-ai-case-active',
      'workflow',
    );
    await expect(section.locator('.ai-graph-node.is-built')).toHaveCount(8);
    await section.getByRole('button', { name: /编排接口/ }).click();
    await expect(section.locator('.ai-graph-node.is-built')).toHaveCount(4);
    await expect(section.getByRole('button', { name: '播放 AI 生成演示' })).toBeDisabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      375,
    );
  });

  test('keeps the product homepage out of the first paint on workbench routes', async ({
    page,
  }) => {
    await page.route('**/*', (route) =>
      route.request().resourceType() === 'script' ? route.abort() : route.continue(),
    );
    for (const path of ['/admin', '/ide', '/ide?id=app-1', '/helpdoc?id=app-1']) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      await expect(page.locator('#root')).toBeAttached();
      await expect(page.locator('#product-homepage')).toBeHidden();
    }
  });

  test('returns HTTP 404 for unknown routes, old entries and missing application IDs', async ({
    request,
  }) => {
    for (const path of [
      '/?id=old',
      '/?topUnit=old',
      '/locode2/documents/',
      '/documents/not-real-article',
      '/unknown',
      '/index.html',
      '/ide?id=',
      '/ide?id=%20',
      '/ide?applicationId=old',
      '/helpdoc',
      '/helpdoc?id=%20',
    ]) {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status(), path).toBe(404);
      expect(await response.text(), path).toContain('<h1>404 页面不存在</h1>');
    }
  });

  test('counts down and returns home, and offers an immediate home link', async ({ page }) => {
    const response = await page.goto('/unknown-page');
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: '404 页面不存在' })).toBeVisible();
    await expect(page.locator('#seconds')).toHaveText('5');
    await expect(page.locator('#seconds')).toHaveText('4');
    await expect(page).toHaveURL('/home', { timeout: 7000 });
    await page.goto('/unknown-page');
    await page.getByRole('link', { name: '返回首页' }).click();
    await expect(page).toHaveURL('/home');
  });

  test('automatically returns from the error page with JavaScript disabled', async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
    try {
      const page = await context.newPage();
      await page.goto('/unknown-page');
      await expect(page).toHaveURL('/home', { timeout: 7000 });
    } finally {
      await context.close();
    }
  });

  test('returns a missing article to the documentation center', async ({ page }) => {
    await page.goto('/documents/');
    await expect(page.locator('.portal-header').getByRole('link', { name: '登录' })).toBeVisible();
    await page.locator('.vp-doc').evaluate((article) => {
      const link = document.createElement('a');
      link.href = '/documents/missing-article';
      link.textContent = '失效的文档链接';
      article.append(link);
    });
    const [response] = await Promise.all([
      page.waitForResponse(
        (reply) =>
          reply.request().isNavigationRequest() &&
          reply.url().endsWith('/documents/missing-article'),
      ),
      page.getByRole('link', { name: '失效的文档链接' }).click(),
    ]);
    expect(response.status()).toBe(404);
    await expect(page.getByRole('link', { name: '返回文档中心' })).toHaveAttribute(
      'href',
      '/documents/',
    );
    await expect(page).toHaveURL('/documents/', { timeout: 7000 });
    await expect(page.locator('.vp-doc h1')).toContainText('Locode IDE 文档');
  });

  test('logs out on the homepage and opens the login and registration forms', async ({ page }) => {
    test.setTimeout(120_000);
    await page.route('**/sys/auth/currentUser', (route) =>
      route.fulfill({
        json: { code: 0, data: { userCode: 'reader', loginName: 'reader', userName: '首页读者' } },
      }),
    );
    await page.route('**/sys/auth/loginInfo', (route) =>
      route.fulfill({ json: { code: 0, data: { accessToken: 'homepage-test-token' } } }),
    );
    await page.route('**/sys/auth/logout', (route) => route.fulfill({ json: { code: 0 } }));
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.setItem('locode2_store', JSON.stringify({ accessToken: 'homepage-test-token' }));
    });
    await page.reload();
    const account = page.locator('.portal-header__account');
    await expect(account.getByText('首页读者')).toBeVisible();
    const logout = account.getByRole('button', { name: '退出登录' });
    const [request] = await Promise.all([
      page.waitForRequest('**/sys/auth/logout'),
      logout.click(),
    ]);
    expect(request.method()).toBe('POST');
    await expect(account.getByText('首页读者')).toBeHidden();
    await expect(logout).toBeHidden();
    const login = account.getByRole('link', { name: '登录' });
    const register = account.getByRole('link', { name: '注册' });
    await expect(login).toBeVisible();
    await expect(register).toBeVisible();
    await page.reload();
    await login.click();
    await expect(page).toHaveURL('/admin?redirect=%2Fhome#login');
    await expect(page.locator('input[autocomplete="current-password"]')).toBeVisible({
      timeout: 45_000,
    });
    await page.goBack();
    await register.click();
    await expect(page).toHaveURL('/admin?redirect=%2Fhome#register');
    await expect(page.locator('input[autocomplete="name"]')).toBeVisible({ timeout: 45_000 });
  });

  test('opens a help article, its documentation homepage and the product homepage', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto('/');
    await page.getByRole('navigation', { name: '设计器快速入口' }).getByText('页面设计').click();
    // The host starts its VitePress server on the first document request.
    await expect(page.locator('.vp-doc h1')).toContainText('页面设计器', { timeout: 30_000 });
    await page.reload();
    await expect(page.locator('.vp-doc h1')).toContainText('页面设计器');
    await page.getByRole('link', { name: 'Locode IDE', exact: true }).click();
    await expect(page).toHaveURL('/documents/');
    await expect(page.locator('.vp-doc h1')).toContainText('Locode IDE 文档');
    await page.getByRole('link', { name: '返回首页', exact: true }).click();
    await expect(page).toHaveURL('/home');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('放进同一张工程图纸');
  });
});
