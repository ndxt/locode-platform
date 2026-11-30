import { expect, test, type Locator } from '@playwright/test';
import sample from '../../../specialty/examples/approval.json' with { type: 'json' };
import { specialtyMcpAssetPath, specialtyMcpAssetQuery } from '../../documents/site-path';

const entryId = sample.entry.entryId;
const ref = entryId + '@' + sample.entry.version;
const hash = 'a'.repeat(64);
const tags = [{ dimension: 'industry', tagId: 'office', label: '办公', aliases: [] }];
const record = {
  ref,
  contentHash: hash,
  entry: sample.entry,
  sources: sample.sources,
  tagDefinitions: tags,
  historyUrl: 'https://git.example/specialty/-/commits/main/entries/fixture.md',
};
const facets = {
  industry: [{ value: 'office', label: '办公', count: 1 }],
  business: [],
  sourceRegion: [],
  kind: [{ value: 'acceptance-method', label: '验收方法', count: 1 }],
  target: [],
  customerType: [],
  customerOwnership: [],
  customerSize: [],
};
const publicActions = ['search', 'read', 'facets'];
const privateReads = ['candidate_list', 'candidate_read', 'merge_preview', 'operation_read'];
const maintenanceActions = [
  ...publicActions,
  ...privateReads,
  'source_register',
  'candidate_create',
  'candidate_update',
  'candidate_delete',
  'release_publish',
  'release_withdraw',
  'entry_delete',
];

async function chooseOption(field: Locator, label: string) {
  await field.click();
  await field
    .page()
    .locator('.ant-select-dropdown:visible')
    .getByText(label, { exact: true })
    .click();
}

async function expectCategoryColumns(first: Locator, second: Locator, stacked: boolean) {
  const [a, b] = await Promise.all([first.boundingBox(), second.boundingBox()]);
  expect(a).not.toBeNull();
  expect(b).not.toBeNull();
  if (stacked) {
    expect(Math.abs(a!.x - b!.x)).toBeLessThanOrEqual(1);
    expect(b!.y).toBeGreaterThanOrEqual(a!.y + a!.height - 1);
  } else {
    expect(Math.abs(a!.y - b!.y)).toBeLessThanOrEqual(1);
    expect(b!.x).toBeGreaterThanOrEqual(a!.x + a!.width - 1);
  }
}

const categoryDimensions = [
  { key: 'industry', title: '行业' },
  { key: 'business', title: '业务标签' },
  { key: 'sourceRegion', title: '来源地区' },
] as const;

for (const viewport of [
  { name: '桌面', width: 1280, height: 800, stacked: false },
  { name: '窄屏', width: 390, height: 844, stacked: true },
]) {
  test(`知识分类在${viewport.name}预览十条，支持全屏查找、退出和选中标签`, async ({ page }) => {
    const searchRequests: object[] = [];
    const options = Object.fromEntries(
      categoryDimensions.map(({ key, title }) => [
        key,
        Array.from({ length: 60 }, (_, index) => ({
          value: `${key}-${index + 1}`,
          label: `${title}示例${index + 1}`,
          count: index + 1,
        })),
      ]),
    );
    options.sourceRegion[59] = { value: '江苏省/南京市', label: '江苏省 · 南京市', count: 60 };
    await page.route('**/apis/locode/specialty/*', (route) => {
      const action = new URL(route.request().url()).pathname.split('/').pop()!;
      if (action === 'search') searchRequests.push(route.request().postDataJSON());
      const responses: Record<string, unknown> = {
        capabilities: { id: null, roles: [], actions: publicActions },
        search: { items: [], total: 0 },
        facets: { ...facets, ...options },
      };
      return route.fulfill({ json: { code: 0, data: responses[action] } });
    });
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto('/specialty/categories');

    const overview = (title: string) =>
      page
        .locator('section')
        .filter({ has: page.getByRole('heading', { name: title, exact: true, level: 2 }) });
    for (const { title, key } of categoryDimensions) {
      const links = overview(title).getByRole('link');
      await expect(links).toHaveCount(10);
      await expect(links.first()).toContainText(options[key][0].label);
      await expect(links.last()).toContainText(options[key][9].label);
    }

    await expectCategoryColumns(overview('行业'), overview('业务标签'), viewport.stacked);

    for (const { key, title } of categoryDimensions) {
      const expand = overview(title).getByRole('button', { name: `全屏显示${title}` });
      await expand.click();
      const panel = page.getByRole('region', { name: title, exact: true });
      const search = panel.getByRole('searchbox', { name: '查找标签' });
      const exit = panel.getByRole('button', { name: '退出全屏' });
      const links = panel.getByRole('link');
      await expect(panel).toBeVisible();
      await expect(overview(title)).toBeHidden();
      await expect(search).toHaveValue('');
      await expect(links).toHaveCount(options[key].length);
      await expectCategoryColumns(links.nth(0), links.nth(1), viewport.stacked);
      await links.last().scrollIntoViewIfNeeded();
      const header = page.getByRole('banner');
      const footer = page.getByRole('contentinfo');
      await expect(header).toBeInViewport({ ratio: 1 });
      await expect(footer).toBeInViewport({ ratio: 1 });
      const [headerBox, panelBox, mainBox, footerBox] = await Promise.all([
        header.boundingBox(),
        panel.boundingBox(),
        page.getByRole('main').boundingBox(),
        footer.boundingBox(),
      ]);
      expect(panelBox!.y).toBeGreaterThanOrEqual(headerBox!.y + headerBox!.height - 1);
      expect(panelBox!.y + panelBox!.height).toBeLessThanOrEqual(footerBox!.y + 1);
      expect(Math.abs(mainBox!.y + mainBox!.height - footerBox!.y)).toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        viewport.width,
      );
      await expect(search).toBeInViewport();
      await expect(exit).toBeInViewport();

      await search.fill('无此分类项');
      await expect(links).toHaveCount(0);
      await expect(panel.getByText('没有匹配的标签。', { exact: true })).toBeVisible();
      const selected = options[key].at(-1)!;
      if (key === 'industry') {
        await search.fill(selected.value.toUpperCase());
        await expect(links).toHaveCount(1);
        await expect(links).toContainText(selected.label);
      }
      await search.fill(selected.label);
      await expect(links).toHaveCount(1);
      await expect(links).toContainText(selected.label);
      await expect(links).toHaveAttribute(
        'href',
        '/specialty/search?' + new URLSearchParams({ [key]: selected.value }),
      );

      if (key === 'sourceRegion') {
        await links.click();
      } else {
        if (key === 'business') await search.press('Escape');
        else await exit.click();
        await expect(panel).toBeHidden();
        await expect(expand).toBeFocused();
        await expect(overview(title).getByRole('link')).toHaveCount(10);
      }
    }

    await expect(
      page.locator('.ant-select').filter({ has: page.getByRole('combobox', { name: '来源地区' }) }),
    ).toContainText('江苏省 · 南京市');
    await expect
      .poll(() => searchRequests)
      .toContainEqual(expect.objectContaining({ sourceRegion: '江苏省/南京市' }));
  });
}

test('匿名用户可从领域首页分类检索、查看知识并返回首页', async ({ page }) => {
  const calls: string[] = [];
  await page.route('**/apis/locode/specialty/*', (route) => {
    const action = new URL(route.request().url()).pathname.split('/').pop()!;
    expect(route.request().method()).toBe(action === 'capabilities' ? 'GET' : 'POST');
    calls.push(action);
    const result: Record<string, unknown> = {
      capabilities: { id: null, roles: [], actions: publicActions },
      facets,
      search: { items: [record], total: 1 },
      read: record,
    };
    return route.fulfill({ json: { code: 0, data: result[action] } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/home');
  await page.getByRole('link', { name: '领域中心' }).click();
  const main = page.getByRole('main');
  const nav = page.getByRole('navigation', { name: '领域导航' });
  const currentTab = nav.locator('[aria-current="page"]');
  await expect(nav.getByRole('link')).toHaveText(['首页', '知识分类', '知识检索']);
  await expect(currentTab).toHaveText('首页');
  await expect(main.getByRole('searchbox', { name: '在领域中心搜索' })).toBeVisible();
  await expect(page.getByRole('button', { name: '打开聊天' })).toHaveCount(0);
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('领域中心');
  await page.getByRole('link', { name: '全部分类' }).click();
  await expect(currentTab).toHaveText('知识分类');
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('知识分类');
  await page.locator('a[href*="industry=office"]').click();
  await expect(currentTab).toHaveText('知识检索');
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('知识检索');
  const industry = page.locator('.ant-select').filter({
    has: page.getByRole('combobox', { name: '行业标签', exact: true }),
  });
  await expect(industry.getByText('办公', { exact: true })).toBeVisible();
  await expect(page.locator('input[type="hidden"][name="industry"]')).toHaveValue('office');
  await page.getByRole('searchbox', { name: '关键词' }).fill('审批');
  await page.getByRole('button', { name: '检索', exact: true }).click();
  await expect(page.getByRole('heading', { name: '公开条目（1）' })).toBeVisible();
  await expect(page.getByRole('navigation').getByRole('link', { name: '知识浏览' })).toHaveCount(0);
  const searchedUrl = new URL(page.url());
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('知识检索');
  await page.getByRole('link', { name: sample.entry.title }).click();
  await expect(page).toHaveURL(/\/specialty\/entry\?entryId=/);
  await page.reload();
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(sample.entry.title);
  await expect(currentTab).toHaveText('知识检索');
  await expect(main.getByRole('link', { name: '返回知识检索' })).toHaveAttribute(
    'href',
    searchedUrl.pathname + searchedUrl.search,
  );
  await expect(page.getByRole('heading', { name: '公开依据' })).toBeVisible();
  await expect(page.getByText(sample.evidence.locator, { exact: true })).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBeTruthy();
  await nav.getByRole('link', { name: '首页', exact: true }).click();
  await expect(currentTab).toHaveText('首页');
  await expect(main.getByRole('heading', { name: '最近发布' })).toBeVisible();
  await expect(main.getByRole('heading', { name: '行业分类' })).toBeVisible();
  expect(calls).toContain('read');
  expect(calls).not.toContain('candidate_list');
});

test('领域中心 IM 按登录账号显示跨租户工作组，退出登录后关闭', async ({ page }) => {
  let userCode: string | null = 'reviewer';
  const tenantRequests: string[] = [];
  const groupQueries: string[] = [];
  await page.route('**/apis/locode/**', (route) => {
    const request = new URL(route.request().url());
    const path = request.pathname.slice('/apis/locode'.length);
    if (path.startsWith('/sys/')) tenantRequests.push(path);
    if (path === '/im/group/my') groupQueries.push(request.searchParams.toString());
    const data: Record<string, unknown> = {
      '/specialty/capabilities': {
        id: userCode,
        roles: userCode === 'reviewer' ? ['editor'] : [],
        actions: userCode === 'reviewer' ? maintenanceActions : publicActions,
      },
      '/specialty/search': { items: [], total: 0 },
      '/specialty/facets': facets,
      '/im/message/unread/count': { totalUnreadCount: 0 },
      '/im/message/conversations': [],
      '/im/group/my':
        userCode === 'reviewer'
          ? [
              { groupId: 'a', groupType: 'W', topUnit: 'tenant-a', groupName: '甲项目工作组' },
              { groupId: 'b', groupType: 'W', topUnit: 'tenant-b', groupName: '乙项目工作组' },
            ]
          : [{ groupId: 'c', groupType: 'W', topUnit: 'tenant-c', groupName: '丙项目工作组' }],
    };
    return route.fulfill({ json: { code: 0, data: data[path] } });
  });
  await page.goto('/specialty');
  const manage = page
    .getByRole('navigation', { name: '领域导航' })
    .getByRole('link', { name: '维护工作台' });
  await expect(manage).toBeVisible();
  const launcher = page.getByRole('button', { name: '打开聊天' });
  await launcher.click();
  const im = page.getByRole('dialog', { name: /IM 即时通讯/ });
  const rail = im.getByRole('navigation');
  await expect(rail.getByRole('button', { name: '消息' })).toHaveAttribute('aria-pressed', 'true');
  await expect(rail.getByRole('button', { name: '组织/机构' })).toHaveCount(0);
  await rail.getByRole('button', { name: '工作组' }).click();
  await expect(im.getByText('甲项目工作组')).toBeVisible();
  await expect(im.getByText('乙项目工作组')).toBeVisible();
  expect(groupQueries).toEqual(['groupType=W']);
  expect(tenantRequests).toEqual([]);
  const accountChanged = () =>
    page.evaluate(() =>
      window.dispatchEvent(new StorageEvent('storage', { key: 'locode2_store' })),
    );
  userCode = 'another-user';
  await accountChanged();
  await expect(im).toHaveCount(0);
  await expect(manage).toHaveCount(0);
  await launcher.click();
  await rail.getByRole('button', { name: '工作组' }).click();
  await expect(im.getByText('丙项目工作组')).toBeVisible();
  await expect(im.getByText('甲项目工作组')).toHaveCount(0);
  userCode = null;
  await accountChanged();
  await expect(im).toHaveCount(0);
  await expect(launcher).toHaveCount(0);
});

test('行业和业务标签弹层贴合控件，支持中文、编码过滤及多选提交', async ({ page }) => {
  const searchRequests: unknown[] = [];
  await page.route('**/apis/locode/specialty/*', (route) => {
    const action = new URL(route.request().url()).pathname.split('/').pop()!;
    if (action === 'search') searchRequests.push(route.request().postDataJSON());
    const results: Record<string, unknown> = {
      capabilities: { id: null, roles: [], actions: publicActions },
      facets: {
        ...facets,
        industry: [...facets.industry, { value: 'water-utility', label: '城镇供水', count: 1 }],
        business: [
          { value: 'meter-reading', label: '抄表与复核', count: 1 },
          { value: 'water-payment', label: '收费与销账', count: 1 },
          { value: 'office-workflow', label: '办公流程与公文', count: 1 },
        ],
      },
      search: { items: [record], total: 1 },
    };
    return route.fulfill({ json: { code: 0, data: results[action] } });
  });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/specialty/search');
  await expect(page.getByRole('combobox', { name: '行业标签' })).toBeHidden();
  await page.getByRole('button', { name: /高级筛选/ }).click();

  const popup = page.locator('.ant-select-dropdown:visible');
  const options = popup.locator('.ant-select-item-option-content');
  async function expectAnchoredPopup(field: Locator) {
    const anchor = page.locator('.ant-select').filter({ has: field });
    await expect(popup).toBeVisible();
    await expect
      .poll(async () => {
        const input = await anchor.boundingBox();
        const list = await popup.boundingBox();
        if (!input || !list) return false;
        const gap = list.y - (input.y + input.height);
        return Math.abs(list.x - input.x) <= 3 && gap >= -2 && gap <= 12;
      })
      .toBeTruthy();
  }

  const industry = page.getByRole('combobox', { name: '行业标签', exact: true });
  await industry.click();
  await expectAnchoredPopup(industry);
  const lightBackground = await popup.evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.getByRole('switch', { name: '切换到深色主题' }).click();
  await industry.click();
  await expect(popup).toBeVisible();
  await expect(popup).not.toHaveCSS('background-color', lightBackground);
  await popup.getByText('城镇供水', { exact: true }).click();
  await industry.press('Escape');
  await expect(popup).toHaveCount(0);

  const business = page.getByRole('combobox', { name: '业务标签', exact: true });
  await business.click();
  await expectAnchoredPopup(business);
  await expect(options).toHaveCount(3);
  await business.fill('抄表');
  await expect(options).toHaveCount(1);
  await popup.getByText('抄表与复核', { exact: true }).click();
  await business.fill('water-payment');
  await expect(options).toHaveCount(1);
  await popup.getByText('收费与销账', { exact: true }).click();
  await business.press('Escape');
  const startDate = page.getByLabel('业务开始日期', { exact: true });
  const endDate = page.getByLabel('业务结束日期', { exact: true });
  await startDate.fill('2026-09-01');
  await startDate.press('Enter');
  await endDate.fill('2026-09-30');
  await endDate.press('Enter');

  await page.getByRole('button', { name: '检索', exact: true }).click();
  await expect(page.getByRole('heading', { name: '公开条目（1）' })).toBeVisible();
  expect(searchRequests.at(-1)).toMatchObject({
    industry: ['water-utility'],
    business: ['meter-reading', 'water-payment'],
    dateFrom: '2026-09-01',
    dateTo: '2026-09-30',
  });
  await page.getByRole('button', { name: '重置', exact: true }).click();
  await expect(page).toHaveURL(/\/specialty\/search$/);
  await expect(page.getByRole('button', { name: '高级筛选' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect.poll(() => searchRequests.at(-1)).toEqual({ limit: 30 });
});

test('公开知识支持组合客户类型、所有制和规模筛选，详情链接回同一分类', async ({ page }) => {
  const classified = {
    ...record,
    entry: {
      ...record.entry,
      customerContext: { organizationType: 'enterprise', ownership: 'state-owned', size: 'sme' },
    },
  };
  const searchRequests: unknown[] = [];
  await page.route('**/apis/locode/specialty/*', (route) => {
    const action = new URL(route.request().url()).pathname.split('/').pop()!;
    if (action === 'search') searchRequests.push(route.request().postDataJSON());
    const results: Record<string, unknown> = {
      capabilities: { id: null, roles: [], actions: publicActions },
      facets: {
        ...facets,
        customerType: [{ value: 'enterprise', label: '企业', count: 1 }],
        customerOwnership: [{ value: 'state-owned', label: '国有', count: 1 }],
        customerSize: [{ value: 'sme', label: '中小企业', count: 1 }],
      },
      search: { items: [classified], total: 1 },
      read: classified,
    };
    return route.fulfill({ json: { code: 0, data: results[action] } });
  });
  await page.goto('/specialty/categories');
  await page.getByRole('link', { name: '国有 1 条' }).click();
  const form = page.getByRole('group', { name: '客户类型' });
  await expect(form.getByText('国有', { exact: true })).toBeVisible();
  await form.getByRole('combobox', { name: '组织类型' }).click();
  await page.locator('.ant-select-dropdown:visible').getByText('企业', { exact: true }).click();
  await form.getByRole('combobox', { name: '企业规模' }).click();
  await page.locator('.ant-select-dropdown:visible').getByText('中小企业', { exact: true }).click();
  await page.getByRole('button', { name: '检索', exact: true }).click();
  await expect(page.getByRole('heading', { name: '公开条目（1）' })).toBeVisible();
  expect(searchRequests.at(-1)).toMatchObject({
    customerType: 'enterprise',
    customerOwnership: 'state-owned',
    customerSize: 'sme',
  });
  await page.getByRole('link', { name: record.entry.title }).click();
  await expect(page.getByRole('heading', { name: '客户类型' })).toBeVisible();
  await expect(page.getByRole('link', { name: '国有', exact: true })).toHaveAttribute(
    'href',
    '/specialty/search?customerOwnership=state-owned',
  );
});

test('维护者可以在最新知识详情直接发布标签、客户类型和来源地区，同一地址打开更新后的正文', async ({
  page,
}) => {
  const latest = {
    ...record,
    entry: {
      ...record.entry,
      tags: { industry: ['office'], business: ['graded-approval'] },
      customerContext: { organizationType: 'enterprise', ownership: 'state-owned' },
    },
    tagDefinitions: [
      ...tags,
      { dimension: 'business', tagId: 'graded-approval', label: '分级审批', aliases: [] },
    ],
  };
  const nextVersion = '1.0.1';
  const nextRef = latest.entry.entryId + '@' + nextVersion;
  const nextHash = 'b'.repeat(64);
  const writes: Record<string, unknown>[] = [];
  let isMaintainer = false;
  let published: typeof latest | undefined;

  await page.route('**/apis/locode/specialty/*', (route) => {
    const action = new URL(route.request().url()).pathname.split('/').pop()!;
    const args = route.request().postDataJSON() ?? {};
    let data: unknown;
    switch (action) {
      case 'capabilities':
        data = isMaintainer
          ? {
              id: 'maintainer',
              roles: ['editor', 'publisher'],
              actions: [...maintenanceActions, 'entry_metadata_publish'],
            }
          : { id: null, roles: [], actions: publicActions };
        break;
      case 'facets':
        data = {
          ...facets,
          business: [
            { value: 'graded-approval', label: '分级审批', count: 1 },
            { value: 'office-workflow', label: '办公流程', count: 1 },
          ],
        };
        break;
      case 'read':
        expect(args).toEqual({ entryId });
        data = published ?? latest;
        break;
      case 'entry_metadata_publish':
        expect(route.request().method()).toBe('POST');
        writes.push(args);
        published = {
          ...latest,
          ref: nextRef,
          contentHash: nextHash,
          entry: {
            ...latest.entry,
            version: nextVersion,
            tags: args.tags,
            customerContext: args.customerContext,
          },
          tagDefinitions: [...latest.tagDefinitions, ...args.tagDefinitions],
        };
        data = {
          ref: nextRef,
          contentHash: nextHash,
          releaseId: 'release-1',
          commit: 'git-commit',
        };
        break;
      default:
        throw new Error(`Unexpected knowledge operation ${action}`);
    }
    return route.fulfill({ json: { code: 0, data } });
  });
  const searchParams = 'business=graded-approval&page=2&cursor=page-two';
  const search = '/specialty/search?' + searchParams;
  const entryUrl = `/specialty/entry?entryId=${encodeURIComponent(entryId)}`;
  const edit = page.getByRole('button', { name: '编辑分类信息', exact: true });
  const save = page.getByRole('button', { name: '保存并发布', exact: true });
  await page.goto(entryUrl);
  await expect(page.getByRole('heading', { name: latest.entry.title })).toBeVisible();
  await expect(page.getByRole('link', { name: '返回知识检索' })).toHaveAttribute(
    'href',
    '/specialty/search',
  );
  await expect(edit).toHaveCount(0);

  isMaintainer = true;
  await page.goto(entryUrl + '&search=' + encodeURIComponent(searchParams));
  await edit.click();
  const customer = page.getByRole('group', { name: '客户类型', exact: true });
  await expect(customer.getByText('企业', { exact: true })).toBeVisible();
  await chooseOption(customer.getByLabel('组织类型'), '政府机关');
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await expect(save).toHaveCount(0);
  expect(writes).toHaveLength(0);

  await edit.click();
  await expect(customer.getByText('企业', { exact: true })).toBeVisible();
  await chooseOption(customer.getByLabel('组织类型'), '事业单位');
  const business = page.getByRole('combobox', { name: '业务标签', exact: true });
  const businessPopup = page.locator('.ant-select-dropdown:visible');
  await business.fill('办公');
  await businessPopup.getByText('办公流程', { exact: true }).click();
  await business.fill('分级');
  await businessPopup.getByText('分级审批', { exact: true }).click();
  await business.press('Escape');

  await page.getByText('新增标签', { exact: true }).click();
  await chooseOption(page.getByRole('combobox', { name: '标签分类', exact: true }), '业务标签');
  await page.getByRole('textbox', { name: '标签名称', exact: true }).fill('计量复核');
  await page.getByRole('button', { name: '添加标签', exact: true }).click();
  await page.getByLabel('来源地区').fill('江苏省/南京市');
  await save.click();
  await expect(page.getByText(nextRef, { exact: true })).toBeVisible();
  await expect(page).toHaveURL(entryUrl + '&search=' + encodeURIComponent(searchParams));

  expect(writes).toHaveLength(1);
  const definitions = writes[0]!.tagDefinitions as { tagId: string }[];
  expect(definitions).toHaveLength(1);
  const newId = definitions[0]!.tagId;
  expect(newId).toMatch(/^tag-[0-9a-f]{32}$/);
  expect(writes[0]).toEqual({
    ref,
    expectedHash: hash,
    tags: { industry: ['office'], business: ['office-workflow', newId] },
    customerContext: { organizationType: 'public-institution' },
    sourceRegion: '江苏省/南京市',
    tagDefinitions: [{ dimension: 'business', tagId: newId, label: '计量复核', aliases: [] }],
    operationId: expect.any(String),
  });
  await expect(page.getByRole('link', { name: '计量复核', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: '事业单位', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: '分级审批', exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText(nextRef, { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: '返回知识检索' })).toHaveAttribute('href', search);
  await expect(page.getByRole('link', { name: '查看 Git 变更记录' })).toHaveAttribute(
    'href',
    record.historyUrl,
  );
  await expect(edit).toBeVisible();
});

test('普通账号直达维护页时回到公开首页，只请求公开数据', async ({ page }) => {
  await page.route('**/apis/locode/specialty/**', (route) => {
    const path = new URL(route.request().url()).pathname.slice('/apis/locode/specialty/'.length);
    const responses: Record<string, unknown> = {
      capabilities: { id: 'reader', roles: [], actions: publicActions },
      search: { items: [record], total: 1 },
      facets,
    };
    expect(Object.keys(responses)).toContain(path);
    return route.fulfill({ json: { code: 0, data: responses[path] } });
  });
  await page.goto('/specialty/manage?new=1');
  await expect(page).toHaveURL(/\/specialty\/?$/);
  const nav = page.getByRole('navigation', { name: '领域导航' });
  await expect(nav.getByRole('link')).toHaveText(['首页', '知识分类', '知识检索']);
  await expect(nav.getByRole('link', { name: '首页' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: '最近发布' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Locode MCP 配置' })).toHaveCount(0);
});

test('维护记录可按状态和日期筛选、刷新，并在等待回执时防止重复查询', async ({ page }) => {
  const queries: object[] = [];
  const receipt = Promise.withResolvers<void>();
  await page.route('**/apis/locode/specialty/*', async (route) => {
    const action = new URL(route.request().url()).pathname.split('/').pop();
    let data: unknown;
    if (action === 'capabilities') {
      data = { id: 'editor', roles: ['editor'], actions: maintenanceActions };
    } else if (action === 'candidate_list') {
      queries.push(route.request().postDataJSON());
      data = { items: [], total: 0 };
    } else if (action === 'operation_read') {
      const { operationId } = route.request().postDataJSON();
      if (operationId === 'op-missing') {
        return route.fulfill({ json: { code: 404, message: '未找到该操作编号' } });
      }
      await receipt.promise;
      data = { operationId, status: 'pending' };
    } else {
      throw new Error('Unexpected action ' + action);
    }
    await route.fulfill({ json: { code: 0, data } });
  });
  await page.goto('/specialty/manage');
  const nav = page.getByRole('navigation', { name: '领域导航' });
  await expect(nav.getByRole('link')).toHaveText(['首页', '知识分类', '知识检索', '维护工作台']);
  await expect(nav.getByRole('link', { name: '维护工作台' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await page.getByRole('combobox', { name: '状态', exact: true }).click();
  await page.locator('.ant-select-dropdown:visible').getByText('已发布', { exact: true }).click();
  await page.getByLabel('更新起始日期').fill('2026-09-01');
  await page.getByLabel('更新起始日期').press('Enter');
  await page.getByLabel('更新结束日期').fill('2026-09-30');
  await page.getByLabel('更新结束日期').press('Enter');
  await page.getByRole('button', { name: '筛选', exact: true }).click();
  await expect
    .poll(() => queries.at(-1))
    .toMatchObject({
      status: 'published',
      updatedFrom: expect.any(Number),
      updatedBefore: expect.any(Number),
    });
  const count = queries.length;
  await page.getByRole('button', { name: '刷新', exact: true }).click();
  await expect.poll(() => queries.length).toBe(count + 1);
  expect(queries.at(-1)).toEqual(queries[count - 1]);
  const operationId = page.getByLabel('操作编号', { exact: true });
  await operationId.fill('op-42');
  const lookup = page.getByRole('button', { name: '检索', exact: true });
  await lookup.click();
  try {
    await expect(lookup).toBeDisabled();
  } finally {
    receipt.resolve();
  }
  const filterBar = page
    .locator('form')
    .filter({ has: page.getByRole('button', { name: '筛选' }) });
  const filterBounds = (await filterBar.boundingBox())!;
  const registerBounds = (await page.getByRole('link', { name: '手工登记来源' }).boundingBox())!;
  async function expectReceiptRow(row: Locator) {
    const box = (await row.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(registerBounds.y + registerBounds.height);
    expect(box.x).toBeCloseTo(filterBounds.x, 0);
    expect(box.width).toBeCloseTo(filterBounds.width, 0);
  }
  const receiptSection = page.getByRole('region', { name: '操作结果查询' });
  const pending = receiptSection.getByRole('status');
  await expect(pending).toContainText('操作尚未完成');
  await expectReceiptRow(pending);
  await receiptSection.getByText('查看回执详情').click();
  const details = receiptSection.locator('pre');
  await expect(details).toContainText('op-42');
  await expectReceiptRow(details);

  await operationId.fill('op-missing');
  await lookup.click();
  const failure = receiptSection.getByRole('alert');
  await expect(failure).toContainText('未找到该操作编号');
  await expectReceiptRow(failure);
});

test('具名维护者登记定位证据并编辑草稿，可确认删除指定修订后返回维护记录', async ({ page }) => {
  const changes: { action: string; args: Record<string, unknown> }[] = [];
  let candidate = {
    ...structuredClone(sample),
    candidateId: 'c-1',
    revision: 0,
    authors: ['editor'],
    contentHash: hash,
    status: 'draft',
    tagDefinitions: tags,
  };
  let registered = false,
    deleted = false;
  await page.route('**/apis/locode/specialty/*', async (route) => {
    const action = new URL(route.request().url()).pathname.split('/').pop()!;
    expect(route.request().method()).toBe(action === 'capabilities' ? 'GET' : 'POST');
    const args = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    let result: unknown;
    switch (action) {
      case 'capabilities':
        result = {
          id: 'editor',
          roles: ['editor', 'publisher'],
          actions: maintenanceActions,
        };
        break;
      case 'candidate_list':
        result = {
          items: candidate.revision && !deleted ? [candidate] : [],
          total: candidate.revision && !deleted ? 1 : 0,
          offset: 0,
          limit: 30,
        };
        break;
      case 'candidate_read':
        result = candidate;
        break;
      case 'merge_preview':
        result = {
          revision: candidate.revision,
          changes: [{ field: 'title', before: null, after: candidate.entry.title }],
        };
        break;
      case 'source_register':
        registered = true;
        result = { ...args, sourceId: 'e-1' };
        break;
      case 'candidate_create':
      case 'candidate_update':
        candidate = {
          ...candidate,
          entry: args.entry as typeof candidate.entry,
          evidence: { ...sample.evidence, excerpt: '', locator: '手工卷宗第 2 页' },
          rationale: String(args.rationale),
          status: 'draft',
          revision: candidate.revision + 1,
        };
        result = candidate;
        break;
      case 'candidate_delete':
        deleted = true;
        result = { candidateId: candidate.candidateId };
        break;
      default:
        return route.fulfill({ status: 404, json: { code: 404, message: action } });
    }
    if (args.operationId) changes.push({ action, args });
    return route.fulfill({ json: { code: 0, data: result } });
  });
  await page.goto('/specialty/manage');
  await page.getByRole('link', { name: '手工登记来源' }).click();
  await page.getByLabel('受限材料定位').fill('手工卷宗第 2 页');
  await page.getByLabel('取材与传播许可').fill('仅可保存定位和公开释义。');
  await page.getByRole('button', { name: '登记来源', exact: true }).click();
  await page.getByRole('link', { name: '基于此来源新建草稿' }).click();
  expect(registered).toBeTruthy();
  expect(changes[0]?.args).not.toHaveProperty('excerpt');
  await page.getByRole('button', { name: '载入合成样例' }).click();
  await chooseOption(page.getByLabel('组织类型'), '企业');
  await chooseOption(page.getByLabel('企业所有制'), '国有');
  await chooseOption(page.getByLabel('企业规模'), '中小企业');
  await page.getByRole('button', { name: '保存草稿' }).click();
  await expect(page.getByRole('link', { name: '中小企业', exact: true })).toBeVisible();
  expect(changes.find((c) => c.action === 'candidate_create')?.args.entry).toHaveProperty(
    'customerContext',
    { organizationType: 'enterprise', ownership: 'state-owned', size: 'sme' },
  );
  await expect(page.getByRole('button', { name: /提交审核|退回修改|批准此修订/ })).toHaveCount(0);
  await page.getByRole('link', { name: '编辑草稿' }).click();
  await expect(
    page.getByRole('group', { name: '客户类型' }).getByText('国有', { exact: true }),
  ).toBeVisible();
  await chooseOption(page.getByLabel('组织类型'), '政府机关');
  await expect(page.getByLabel('企业规模')).toHaveCount(0);
  await chooseOption(page.getByLabel('组织类型'), '企业');
  await expect(page.locator('input[name="customerOwnership"]')).toHaveValue('');
  await chooseOption(page.getByLabel('组织类型'), '未分类');
  await page.getByLabel('整理或修订理由').fill('根据来源补充适用范围。');
  await page.getByRole('button', { name: '保存草稿' }).click();
  await expect(page.getByRole('button', { name: '删除草稿' })).toBeVisible();
  expect(changes.find((c) => c.action === 'candidate_update')?.args.expectedRevision).toBe(1);
  expect(changes.find((c) => c.action === 'candidate_update')?.args.entry).not.toHaveProperty(
    'customerContext',
  );
  await page.getByRole('button', { name: '删除草稿' }).click();
  await page.getByRole('button', { name: '取消' }).click();
  expect(deleted).toBeFalsy();
  await page.getByRole('button', { name: '删除草稿' }).click();
  await page.getByRole('button', { name: '确认删除' }).click();
  await expect(page).toHaveURL(/\/specialty\/manage$/);
  await expect(page.getByText('没有符合条件的维护记录。')).toBeVisible();
  const deletedOperation = changes.find((c) => c.action === 'candidate_delete')?.args;
  await expect(page.getByLabel('操作编号', { exact: true })).toBeVisible();
  await expect(page.getByLabel('操作编号', { exact: true })).toHaveValue(
    String(deletedOperation?.operationId),
  );
  expect(deletedOperation).toMatchObject({
    candidateId: 'c-1',
    expectedRevision: 2,
  });
});

test('从本地 JSON 核对候选后另行保存，具名发布者可直接发布草稿并撤回公开版本', async ({ page }) => {
  const calls: string[] = [];
  let status = 'draft';
  let current = true;
  let staleBase = true;
  const imported = { ...sample, operationId: 'ignored-file-operation', externalNote: 'unused' };
  await page.route('**/apis/locode/specialty/*', async (route) => {
    const action = new URL(route.request().url()).pathname.split('/').pop()!;
    calls.push(action);
    const candidate = {
      ...sample,
      candidateId: 'draft-1',
      revision: 1,
      contentHash: hash,
      isCurrent: status === 'published' && current,
      isWithdrawnHead: status === 'withdrawn' && current,
      status,
      authors: ['maintainer'],
    };
    if (action === 'merge_preview') {
      expect(status).toBe('draft');
      if (staleBase)
        return route.fulfill({ json: { code: 409, message: '草稿的发布基线已经更新' } });
    }
    if (action === 'candidate_create') {
      const data = route.request().postDataJSON();
      expect(data.operationId).not.toBe(imported.operationId);
      expect(data).not.toHaveProperty('externalNote');
      expect(data.entry).toEqual(sample.entry);
      expect(data.sources).toEqual(sample.sources);
      expect(data.evidence).toEqual(sample.evidence);
    }
    if (action === 'release_publish') {
      const data = route.request().postDataJSON();
      expect(data).toMatchObject({
        candidateId: 'draft-1',
        expectedRevision: 1,
        contentHash: hash,
      });
      expect(data).not.toHaveProperty('approvalId');
      status = 'published';
    }
    if (action === 'release_withdraw') {
      expect(route.request().postDataJSON()).toMatchObject({
        ref,
        expectedHash: hash,
        reason: '演练结束',
      });
      status = 'withdrawn';
    }
    if (action === 'entry_delete') {
      expect(route.request().postDataJSON()).toMatchObject({ ref, expectedHash: hash });
    }
    const results: Record<string, unknown> = {
      capabilities: {
        id: 'maintainer',
        roles: ['editor', 'publisher'],
        actions: maintenanceActions,
      },
      candidate_create: candidate,
      candidate_read: candidate,
      merge_preview: { revision: 1, changes: [] },
      release_publish: { ref, contentHash: hash },
      release_withdraw: { ref, contentHash: hash },
      entry_delete: { ref, contentHash: hash, deleted: true },
      candidate_list: { total: 0, items: [] },
    };
    return route.fulfill({ json: { code: 0, data: results[action] } });
  });
  await page.goto('/specialty/manage?new=1');
  const input = page.getByLabel('载入本地草稿 JSON');
  const file = (body: unknown) => ({
    name: 'draft.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(body)),
  });
  await input.setInputFiles(
    file({ ...imported, evidence: { ...sample.evidence, allowExternalAgent: 'false' } }),
  );
  await expect(page.getByRole('alert')).toContainText('请检查 evidence');
  await expect(page.getByLabel('条目标识')).toBeEmpty();
  for (const applicability of [undefined, { ...sample.entry.applicability, regions: {} }]) {
    await input.setInputFiles(file({ ...imported, entry: { ...sample.entry, applicability } }));
    await expect(page.getByRole('alert')).toContainText('entry.applicability');
    await expect(page.getByLabel('条目标识')).toBeEmpty();
  }
  await input.setInputFiles(
    file({
      ...imported,
      entry: { ...sample.entry, customerContext: { organizationType: 'government', size: 'sme' } },
    }),
  );
  await expect(page.getByRole('alert')).toContainText('entry.customerContext');
  const source = sample.entry.sourceRefs[0]!;
  const legacyRef = { ref: source.ref, anchor: source.anchor, supports: ['/summary'] };
  await input.setInputFiles(
    file({ ...imported, entry: { ...sample.entry, sourceRefs: [legacyRef] } }),
  );
  const loaded = JSON.parse(await page.getByLabel('条目结构（JSON）').inputValue());
  expect(loaded.sourceRefs).toEqual([legacyRef]);
  await page.getByRole('button', { name: '保存草稿' }).click();
  await expect(page.getByRole('alert')).toContainText('sourceRefs[0].claim');
  expect(calls).not.toContain('candidate_create');
  await page
    .getByLabel('条目结构（JSON）')
    .fill(JSON.stringify({ ...loaded, sourceRefs: sample.entry.sourceRefs }));
  await expect(page.getByRole('status')).toContainText('已载入 draft.json');
  await expect(page.getByLabel('条目结构（JSON）')).toHaveValue(/acceptance-method/);
  await expect(page.getByLabel('受限材料定位')).toHaveValue(sample.evidence.locator);
  expect(calls).not.toContain('candidate_create');
  await page.getByRole('button', { name: '保存草稿' }).click();
  await expect(page.getByRole('alert')).toContainText('草稿的发布基线已经更新');
  await expect(page.getByRole('button', { name: '直接发布', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '删除草稿' })).toBeVisible();
  await page.getByRole('link', { name: '编辑草稿' }).click();
  await expect(page.getByLabel('拟修订的基准引用（新增时留空）')).toBeVisible();
  staleBase = false;
  await page.goBack();
  await page.getByRole('button', { name: '直接发布', exact: true }).click();
  expect(calls).not.toContain('release_publish');
  await page.getByRole('button', { name: '确认直接发布', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('当前修订已直接发布。');
  await expect(page.getByRole('button', { name: '删除草稿' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '草稿差异' })).toHaveCount(0);
  current = false;
  await page.reload();
  await expect(page.getByRole('heading', { name: sample.entry.title })).toBeVisible();
  await expect(page.getByLabel('撤回原因')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '删除知识' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: '查看当前知识' })).toHaveCount(0);
  current = true;
  await page.reload();
  await expect(page.getByRole('link', { name: '查看当前知识' })).toHaveAttribute(
    'href',
    '/specialty/entry?entryId=' + entryId,
  );
  await page.getByLabel('撤回原因').fill('演练结束');
  await page.getByRole('button', { name: '撤回此版本' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '确认撤回' }).click();
  await expect(page.getByRole('status')).toContainText('已撤回此版本。');
  await expect(page.getByRole('button', { name: '直接发布' })).toHaveCount(0);
  const deleteEntry = page.getByRole('button', { name: '删除知识' });
  page.once('dialog', (dialog) => dialog.dismiss());
  await deleteEntry.click();
  expect(calls).not.toContain('entry_delete');
  page.once('dialog', (dialog) => dialog.accept());
  await deleteEntry.click();
  await expect(page).toHaveURL(/\/specialty\/manage$/);
  expect(calls.filter((action) => action === 'entry_delete')).toHaveLength(1);
});

test('领域向导通过同源安装包配置领域专用令牌；缺包时仍能管理历史令牌', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(90000);
  const testToken = {
    tokenId: 'fixture',
    tokenName: '领域测试',
    clientName: 'Codex',
    status: 'ACTIVE',
    scopes: ['locode:specialty'],
    createdAt: '2026-01-01',
    expiresAt: '2099-01-01',
  };
  const created: object[] = [];
  let bundleAvailable = false;
  let revoked = false;
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText(value: string) {
          const data = JSON.parse(
            value.split('<locode_setup_data>')[1]!.split('</locode_setup_data>')[0]!,
          );
          // Record only non-secret properties of the synthetic clipboard for assertions.
          document.documentElement.dataset.mcpServer = data.mcpServer.name;
          document.documentElement.dataset.mcpApi = data.mcpServer.env.LOCODE_API_PREFIX;
          document.documentElement.dataset.mcpUsage = data.mcpServer.env.LOCODE_MCP_USAGE;
          return Promise.resolve();
        },
      },
    });
  });
  await page.route('**/specialty/capabilities', (route) =>
    route.fulfill({
      json: {
        code: 0,
        data: {
          id: 'publisher',
          roles: ['editor', 'publisher'],
          actions: maintenanceActions,
        },
      },
    }),
  );
  await page.route('**/specialty/candidate_list', (route) =>
    route.fulfill({ json: { code: 0, data: { items: [], total: 0, offset: 0, limit: 30 } } }),
  );
  const bundleUrl = new URL(specialtyMcpAssetPath() + specialtyMcpAssetQuery, baseURL).href;
  await page.route(bundleUrl, (route) => {
    expect(route.request().method()).toBe('HEAD');
    return route.fulfill({
      status: 200,
      contentType: bundleAvailable ? 'application/gzip' : 'text/html',
      body: '',
    });
  });
  await page.route('**/apis/locode/sys/mcp/tokens', (route) => {
    if (route.request().method() === 'POST') {
      created.push(route.request().postDataJSON());
      return route.fulfill({
        json: { code: 0, data: { ...testToken, token: 'synthetic-secret-for-testing-only' } },
      });
    }
    return route.fulfill({
      json: {
        code: 0,
        data: [
          ...(revoked ? [] : [testToken]),
          { ...testToken, tokenId: 'project', tokenName: '项目测试', scopes: ['locode:mcp'] },
        ],
      },
    });
  });
  await page.route('**/apis/locode/sys/mcp/tokens/fixture', (route) => {
    expect(route.request().method()).toBe('DELETE');
    revoked = true;
    return route.fulfill({ json: { code: 0, data: null } });
  });
  await page.goto('/specialty/manage');
  const launch = page.getByRole('button', { name: 'Locode MCP 配置' });
  await expect(page.getByRole('main').locator('.maintenance-tools > :first-child')).toHaveText(
    'Locode MCP 配置',
  );
  await expect(page.getByRole('main').getByText('publisher', { exact: true })).toHaveCount(0);
  await launch.click();
  const dialog = page.getByRole('dialog', { name: 'Locode MCP 配置向导' });
  const create = dialog.getByRole('button', { name: '为 Codex 创建令牌并复制配置' });
  await expect(dialog.getByText(/平台尚未提供领域 MCP 安装包/)).toBeVisible();
  await expect(create).toBeDisabled();
  await dialog.getByText('历史令牌（1）').click();
  await expect(dialog.getByText('领域测试')).toBeVisible();
  await expect(dialog.getByText('项目测试')).toHaveCount(0);
  await dialog.getByRole('button', { name: /^撤\s*销$/ }).click();
  await page.getByRole('button', { name: '确认撤销' }).click();
  await expect(dialog.getByText('历史令牌（0）')).toBeVisible();
  await dialog
    .getByRole('button', { name: /^关\s*闭$/ })
    .last()
    .click();
  bundleAvailable = true;
  await launch.click();
  await expect(dialog.getByText(/平台提供的领域构建/)).toBeVisible();
  await expect(create).toBeEnabled();
  await create.click();
  await expect(dialog.getByRole('button', { name: '再次复制配置' })).toBeVisible();
  expect(created).toEqual([
    {
      tokenName: 'Codex · Locode 领域知识库',
      clientName: 'Codex',
      expiresInDays: 90,
      scope: 'locode:specialty',
    },
  ]);
  await expect(page.locator('html')).toHaveAttribute('data-mcp-server', 'locode-specialty');
  await expect(page.locator('html')).toHaveAttribute('data-mcp-api', '/apis/locode');
  await expect(page.locator('html')).toHaveAttribute('data-mcp-usage', 'specialty');
  await dialog.getByText('高级设置与故障排查').click();
  const config = await dialog.getByLabel('用户级 locode-specialty 配置片段').inputValue();
  expect(config).toContain(bundleUrl);
  expect(config).not.toContain('synthetic-secret-for-testing-only');
});

test('公开检索用游标翻页，按条目 ID 打开最新正文，游标过期可保留条件重新检索', async ({ page }) => {
  const requests: Record<string, unknown>[] = [];
  const reads: Record<string, unknown>[] = [];
  let invalidate = false;
  const summary = {
    ref,
    contentHash: hash,
    tagDefinitions: tags,
    entry: {
      entryId: sample.entry.entryId,
      version: sample.entry.version,
      title: sample.entry.title,
      kind: sample.entry.kind,
      summary: sample.entry.summary,
      tags: sample.entry.tags,
    },
  };
  await page.route('**/apis/locode/specialty/*', (route) => {
    const action = new URL(route.request().url()).pathname.split('/').pop();
    if (action === 'search') {
      const body = route.request().postDataJSON();
      requests.push(body);
      if (invalidate && body.cursor) {
        return route.fulfill({ json: { code: 409, message: '检索位置已过期，请重新检索。' } });
      }
      const next = body.cursor === 'cursor-3' ? undefined : body.cursor ? 'cursor-3' : 'cursor-2';
      return route.fulfill({
        json: {
          code: 0,
          data: { items: [summary], total: 83, nextCursor: next, watermark: 18, confirmedSeq: 18 },
        },
      });
    }
    if (action === 'read') reads.push(route.request().postDataJSON());
    const responses: Record<string, unknown> = {
      read: record,
      facets,
      capabilities: { id: null, roles: [], actions: publicActions },
    };
    return route.fulfill({ json: { code: 0, data: responses[action!] } });
  });

  await page.goto('/specialty/search?query=审批');
  await page.getByRole('link', { name: '下一页' }).click();
  await page.getByRole('link', { name: '下一页' }).click();
  await expect(page.getByText('第 3 页，共 3 页')).toBeVisible();
  expect(requests.map(({ cursor }) => cursor)).toEqual([undefined, 'cursor-2', 'cursor-3']);
  expect(requests.every((req) => req.query === '审批' && !('offset' in req))).toBe(true);
  await page.getByRole('link', { name: '上一页' }).click();
  await expect(page.getByText('第 2 页，共 3 页')).toBeVisible();
  await page.getByRole('link', { name: sample.entry.title }).click();
  await expect(page.getByRole('heading', { name: sample.entry.title })).toBeVisible();
  expect(reads.at(-1)).toEqual({ entryId });
  invalidate = true;
  await page.getByRole('link', { name: '返回知识检索' }).click();
  await page.getByRole('link', { name: '从第一页重新检索' }).click();
  await expect(page.getByText('第 1 页，共 3 页')).toBeVisible();
  expect(requests.at(-1)).toEqual({ query: '审批', limit: 30 });
  const calls = requests.length;
  await page.goto('/specialty/search?query=审批&page=4000');
  await expect(page.getByText('缺少本页的检索游标。')).toBeVisible();
  expect(requests).toHaveLength(calls);
});

test('按同一出处筛选后可读到结论、适用对象及无文号的官方来源', async ({ page }) => {
  const citation = {
    ...sample.entry.sourceRefs[0]!,
    role: 'transition',
    subjects: ['在办申请'],
    validity: { mode: 'period', from: '2025-01-01', until: '2027-01-01' },
  };
  const card = {
    ...sample.sources[0]!,
    sourceKind: 'policy',
    documentNumberStatus: 'unnumbered',
    issuer: '演练机关',
    publishedOn: '2025-01-01',
    officialUrl: 'https://gov.example/notice',
  };
  const legacy = { ref: citation.ref, anchor: citation.anchor, supports: ['/summary'] };
  const requests: Record<string, unknown>[] = [];
  await page.route('**/apis/locode/specialty/*', (route) => {
    const action = new URL(route.request().url()).pathname.split('/').pop()!;
    if (action === 'search') requests.push(route.request().postDataJSON());
    const results: Record<string, unknown> = {
      capabilities: { id: null, roles: [], actions: publicActions },
      facets,
      search: {
        items: [{ ...record, matchedSourceRefs: [citation] }],
        total: 1,
        confirmedSeq: 3,
        watermark: 3,
      },
      read: {
        ...record,
        entry: { ...sample.entry, sourceRefs: [citation, legacy] },
        sources: [card],
      },
    };
    return route.fulfill({ json: { code: 0, data: results[action] } });
  });
  await page.goto('/specialty/search');
  await page.getByRole('button', { name: '高级筛选' }).click();
  await page.getByLabel('来源卡引用（可含 #锚点）').fill(citation.ref + '#' + citation.anchor);
  await page.getByLabel('条款号').fill('1');
  await page.getByLabel('结论适用对象').fill('在办申请');
  await chooseOption(page.getByRole('combobox', { name: '依据作用' }), '过渡依据');
  await page.getByRole('button', { name: '检索', exact: true }).click();
  await expect
    .poll(() => requests.at(-1))
    .toMatchObject({
      sourceRole: 'transition',
      sourceSubject: '在办申请',
      clause: '1',
      sourceRef: citation.ref + '#' + citation.anchor,
    });
  await expect(page.getByText('结论适用期 · 自 2025-01-01 起，至 2027-01-01 之前')).toBeVisible();
  await page.getByRole('link', { name: sample.entry.title }).click();
  await expect(page.getByText('演练机关 · 官方文件未编文号 · 2025-01-01')).toBeVisible();
  await expect(page.getByText('依据作用尚未标注')).toBeVisible();
  await expect(page.getByText('适用对象 · 在办申请')).toBeVisible();
});

test('旧草稿的既有字段可保留并补录结论，无文号政府文件可在表单提交', async ({ page }) => {
  const card = {
    ...sample.sources[0]!,
    sourceKind: 'policy',
    documentNumber: '演练〔2025〕1号',
    issuer: '演练机关',
    publishedOn: '2025-01-01',
    officialUrl: 'https://gov.example/a',
  };
  const link = {
    ref: card.sourceId + '@' + card.version,
    anchor: card.anchors[0]!.id,
    supports: ['/summary'],
    contentHash: hash,
  };
  const candidate = {
    ...sample,
    candidateId: 'legacy',
    revision: 1,
    status: 'draft',
    authors: ['tester'],
    sources: [card],
    entry: {
      ...sample.entry,
      kind: 'term',
      details: { definition: '边界', distinctions: [] },
      sourceRefs: [link],
    },
  };
  let saved: typeof candidate | undefined;
  await page.route('**/apis/locode/specialty/*', (route) => {
    const action = new URL(route.request().url()).pathname.split('/').pop()!;
    if (action === 'candidate_update') saved = route.request().postDataJSON();
    const responses: Record<string, unknown> = {
      capabilities: { id: 'tester', roles: ['editor'], actions: maintenanceActions },
      candidate_read: candidate,
      candidate_update: candidate,
      merge_preview: { revision: 1, changes: [] },
    };
    return route.fulfill({ json: { code: 0, data: responses[action] } });
  });
  await page.goto('/specialty/manage?candidate=legacy&edit=1');
  await expect(page.getByLabel('结论', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('支持的条目字段', { exact: false })).toHaveValue('/summary');
  await page.getByLabel('结论', { exact: true }).fill('按金额边界复核。');
  await page.getByRole('combobox', { name: '依据作用', exact: true }).selectOption('primary');
  await page.getByLabel('适用对象（每行一项）').fill('受理人\n在办申请');
  await page.getByRole('combobox', { name: '结论适用期', exact: true }).selectOption('period');
  await page.getByLabel('结论起始日期').fill('2025-01-01');
  await page.getByLabel('来源版本').fill('1.0.1');
  await page.getByLabel('官方文件未编文号').check();
  await page.getByRole('button', { name: '保存草稿' }).click();
  await expect
    .poll(() => saved?.entry.sourceRefs)
    .toEqual([
      {
        ref: card.sourceId + '@1.0.1',
        anchor: link.anchor,
        supports: ['/summary'],
        claim: '按金额边界复核。',
        role: 'primary',
        subjects: ['受理人', '在办申请'],
        validity: { mode: 'period', from: '2025-01-01' },
      },
    ]);
  expect(saved?.sources[0]).toMatchObject({
    issuer: card.issuer,
    documentNumberStatus: 'unnumbered',
    officialUrl: card.officialUrl,
  });
  expect(saved?.sources[0]).not.toHaveProperty('documentNumber');
});

test('查指定年份标准时先看准确依据并保留其他版次，严格模式可只看符合条件的结果', async ({
  page,
}) => {
  const searches: Record<string, unknown>[] = [];
  const citation = {
    ref: 'demo.vehicle-current@1.0.0',
    anchor: 'manual',
    role: 'primary',
    subjects: ['机动车'],
    supports: ['/summary'],
    claim: '核验车辆说明书资料。',
    documentNumber: 'GB 7258-2017',
    locator: '第4.15条',
    match: 'applicable',
    reasons: [],
    validity: { mode: 'period', from: '2018-01-01' },
  };
  const exact = {
    ...record,
    entry: { ...record.entry, title: '机动车使用说明书资料' },
    sourceMatch: 'applicable',
    matchedSourceRefs: [citation],
  };
  const historicalCitation = { ref: 'demo.vehicle-old@1.0.0', anchor: 'manual' };
  const older = {
    ...record,
    entry: { ...record.entry, entryId: 'trace.old', version: '2.0.0', title: '旧版交付登记' },
    ref: 'trace.old@2.0.0',
    sourceMatch: 'related',
    matchedSourceRefs: [
      {
        ...historicalCitation,
        documentNumber: 'GB 7258-2012',
        match: 'related',
        reasons: ['different-edition', 'unverified-period'],
        entryValidity: { mode: 'period', from: '2012-09-01', until: '2018-01-01' },
      },
    ],
  };
  await page.route('**/apis/locode/specialty/*', (route) => {
    const action = new URL(route.request().url()).pathname.split('/').pop();
    if (action === 'search') {
      const args = route.request().postDataJSON();
      searches.push(args);
      const items = args.documentNumber
        ? args.sourceMatchMode === 'strict'
          ? [exact]
          : [exact, older]
        : [
            {
              ...record,
              entryDateMatch: 'out-of-period',
              entryValidity: { mode: 'period', from: '2012-09-01', until: '2018-01-01' },
            },
          ];
      return route.fulfill({
        json: { code: 0, data: { items, total: items.length, confirmedSeq: 3, watermark: 3 } },
      });
    }
    return route.fulfill({
      json: {
        code: 0,
        data: action === 'facets' ? facets : { id: null, roles: [], actions: publicActions },
      },
    });
  });
  await page.goto('/specialty/search?documentNumber=GB+7258-2017&date=2026-11-27');
  const results = page.locator('li.item');
  await expect(results.first()).toContainText('准确命中');
  await expect(results.nth(1)).toContainText('仅备选');
  await expect(results.nth(1)).toContainText('GB 7258-2012');
  await expect(results.nth(1)).toContainText('同一标准的其他版次');
  await expect(results.nth(1)).toContainText('条目适用期 · 自 2012-09-01');
  await expect(results.nth(1)).toContainText('引用适用期尚未标注');
  await expect(results.nth(1)).not.toContainText('结论适用期 · 自 2012-09-01');
  expect(searches[0]).not.toHaveProperty('sourceMatchMode');
  await page.getByRole('checkbox', { name: /严格匹配/ }).check();
  await page.getByRole('button', { name: '检索', exact: true }).click();
  await expect(results).toHaveCount(1);
  expect(searches.at(-1)).toMatchObject({
    documentNumber: 'GB 7258-2017',
    sourceMatchMode: 'strict',
    dateFrom: '2026-11-27',
    dateTo: '2026-11-27',
  });
  await page.goto('/specialty/search?query=车辆说明书&date=2026-11-27');
  await expect(results.first()).toContainText('条目在查询时段外');
  await expect(results.first()).not.toContainText('匹配依据');
});
