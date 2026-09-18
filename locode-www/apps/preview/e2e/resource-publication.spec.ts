import { expect, test, type Page } from '@playwright/test';
import type { ResourcePublicationStatus } from '../../locode-shell/src/locode/resource-publication';

async function backend(page: Page) {
  const rows: ResourcePublicationStatus[] = [
    ['pc', '业务助手', 'page'],
    ['mobile', '移动工作台', 'mobile'],
    ['react', 'React 看板', 'react-page'],
    ['api', '出库申请查询', 'api'],
  ].map(([id, name, type]) => ({
    resourceId: `remote-${id}`,
    name: name!,
    fileType: type as ResourcePublicationStatus['fileType'],
    status: 'unpublished',
    hasPublishedVersion: false,
    draftDigest: 'initial',
    publishedDigest: null,
    publishTime: null,
    contentRevision: '1',
  }));
  const state = {
    rows,
    publications: [] as string[],
    failPage: '',
    unavailable: false,
    saved: new Map<string, string>(),
    formal: new Map<string, string>(),
  };
  await page.route('**/page/info/publication-status?**', async (route) => {
    await route.fulfill({
      status: state.unavailable ? 503 : 200,
      json: state.unavailable
        ? { message: '网络不可用' }
        : {
            code: 0,
            data: rows
              .filter((row) => row.fileType !== 'api')
              .map((row) => ({ ...row, pageId: row.resourceId, pageName: row.name })),
          },
    });
  });
  await page.route('**/dde/info/publication-status?**', async (route) => {
    await route.fulfill({
      status: state.unavailable ? 503 : 200,
      json: state.unavailable
        ? { message: '网络不可用' }
        : {
            code: 0,
            data: rows
              .filter((row) => row.fileType === 'api')
              .map((row) => ({ ...row, optApiId: row.resourceId, optName: row.name })),
          },
    });
  });
  await page.route('**/__publication_fixture__/save', async (route) => {
    const { resourceId, content } = route.request().postDataJSON() as {
      resourceId: string;
      content: string;
    };
    state.saved.set(resourceId, content);
    const row = rows.find((item) => item.resourceId === resourceId)!;
    row.draftDigest = `digest:${content}`;
    row.contentRevision = String(Number(row.contentRevision) + 1);
    row.status = !row.hasPublishedVersion
      ? 'unpublished'
      : row.draftDigest === row.publishedDigest
        ? 'published'
        : 'modified';
    await route.fulfill({ json: { contentRevision: row.contentRevision } });
  });
  await page.route(/\/(?:page|dde)\/info\/publish\//, async (route) => {
    const resourceId = route.request().url().split('/').at(-1)!;
    const row = rows.find((item) => item.resourceId === resourceId)!;
    state.publications.push(resourceId);
    if (resourceId === state.failPage) {
      await route.fulfill({
        status: 503,
        json: {
          message:
            '节点顶层 text 不会渲染，按钮文字应使用 children；动作 setState 缺少 value 参数；节点顶层 text 不会渲染，按钮文字应使用 children',
        },
      });
      return;
    }
    if (route.request().postDataJSON().expectedDraftDigest !== row.draftDigest) {
      await route.fulfill({ status: 409, json: { message: '页面草稿已变化' } });
      return;
    }
    row.publishedDigest = row.draftDigest;
    row.status = 'published';
    row.hasPublishedVersion = true;
    row.publishTime = Date.now();
    state.formal.set(resourceId, state.saved.get(resourceId) ?? 'initial');
    await route.fulfill({
      json: {
        code: 0,
        data: row.fileType === 'api' ? { optApiId: resourceId } : { pageId: resourceId },
      },
    });
  });
  await page.goto('/resource-publication-e2e.html');
  await expect(page.getByTestId('tree-remote-pc')).toBeVisible();
  return state;
}

test('save, preview, publish, update draft, and republish retain separate formal content', async ({
  page,
}, testInfo) => {
  const server = await backend(page);
  const toolbar = page.getByTestId('page-toolbar');
  await expect(toolbar.getByText('未发布', { exact: true })).toBeVisible();
  await expect(toolbar.getByRole('button', { name: '查看正式版' })).toBeDisabled();
  await toolbar.getByRole('button', { name: '保存草稿' }).hover();
  await page.screenshot({
    path: testInfo.outputPath('publication-toolbar-icons.png'),
    fullPage: true,
  });
  await page.getByRole('textbox', { name: '页面内容' }).fill('第一版');
  await toolbar.getByRole('button', { name: '草稿预览' }).click();
  await expect(page.getByTestId('preview-id')).toHaveText('remote-pc');
  await expect(toolbar.getByText('未发布', { exact: true })).toBeVisible();
  expect(server.publications).toEqual([]);
  await toolbar.getByRole('button', { name: /^发\s*布$/ }).click();
  await expect(toolbar.getByRole('button', { name: '已是最新' })).toBeDisabled();
  expect(server.formal.get('remote-pc')).toBe('第一版');
  await page.getByRole('textbox', { name: '页面内容' }).fill('第二版');
  await expect(toolbar.getByText('正式版已发布')).toBeVisible();
  await toolbar.getByRole('button', { name: '保存草稿' }).click();
  await expect(toolbar.getByText('待发布更新')).toBeVisible();
  expect(server.formal.get('remote-pc')).toBe('第一版');
  await expect(toolbar.getByRole('button', { name: '查看正式版' })).toBeEnabled();
  await toolbar.getByRole('button', { name: /^发\s*布$/ }).click();
  await expect(toolbar.getByRole('button', { name: '已是最新' })).toBeDisabled();
  expect(server.formal.get('remote-pc')).toBe('第二版');
  expect(server.publications).toEqual(['remote-pc', 'remote-pc']);
});

test('batch includes inactive dirty pages, continues after failure, and retries failures only', async ({
  page,
}, testInfo) => {
  const server = await backend(page);
  server.failPage = 'remote-mobile';
  await page.getByRole('textbox', { name: '页面内容' }).fill('后台未激活页面');
  await page.getByTestId('tree-remote-react').getByRole('button').click();
  await page.getByRole('button', { name: '发布中心，4 项待发布' }).click();
  const dialog = page.getByRole('dialog', { name: '发布中心' });
  await dialog.getByRole('button', { name: '发布所选（4）' }).click();
  await expect(dialog.getByRole('status')).toHaveText('成功 3 · 跳过 0 · 失败 1');
  expect(server.formal.get('remote-pc')).toBe('后台未激活页面');
  expect(server.publications).toHaveLength(4);
  const failedRow = dialog
    .getByRole('row')
    .filter({ has: page.getByRole('checkbox', { name: '选择 移动工作台' }) });
  expect((await failedRow.boundingBox())!.height).toBeLessThan(100);
  await failedRow.getByRole('button', { name: '查看 移动工作台 的发布详情' }).click();
  const details = page.getByRole('dialog', { name: '发布失败详情' });
  await expect(details.getByRole('listitem')).toHaveCount(2);
  await page.screenshot({ path: testInfo.outputPath('publication-details.png'), fullPage: true });
  await details.getByRole('button', { name: '关闭详情' }).click();
  await expect(details).not.toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('publication-panel.png'), fullPage: true });
  server.failPage = '';
  await dialog.getByRole('button', { name: '重试失败（1）' }).click();
  await expect(dialog.getByRole('status')).toHaveText('成功 1 · 跳过 0 · 失败 0');
  expect(server.publications.slice(4)).toEqual(['remote-mobile']);
  server.unavailable = true;
  await dialog.getByRole('button', { name: '刷新状态' }).click();
  await expect(dialog.getByText('部分发布状态暂时无法获取')).toBeVisible();
  await expect(dialog.locator('tbody').getByText('状态未知', { exact: true })).toHaveCount(4);
  await expect(dialog.getByRole('button', { name: /发布所选/ })).toBeDisabled();
});

test('API draft saving and publication retain the previous formal version until republished', async ({
  page,
}) => {
  const server = await backend(page);
  await page.getByTestId('tree-remote-api').getByRole('button').click();
  const toolbar = page.getByTestId('page-toolbar');
  await expect(toolbar.getByText('未发布', { exact: true })).toBeVisible();
  await expect(toolbar.getByRole('button', { name: '草稿预览' })).toHaveCount(0);
  await page.getByRole('textbox', { name: '页面内容' }).fill('接口第一版');
  await toolbar.getByRole('button', { name: '保存并发布' }).click();
  await expect(toolbar.getByRole('button', { name: '已是最新' })).toBeDisabled();
  expect(server.formal.get('remote-api')).toBe('接口第一版');
  await page.getByRole('textbox', { name: '页面内容' }).fill('接口第二版');
  await toolbar.getByRole('button', { name: '保存草稿' }).click();
  await expect(toolbar.getByText('待发布更新')).toBeVisible();
  expect(server.formal.get('remote-api')).toBe('接口第一版');
  await toolbar.getByRole('button', { name: /^发\s*布$/ }).click();
  await expect(toolbar.getByRole('button', { name: '已是最新' })).toBeDisabled();
  expect(server.formal.get('remote-api')).toBe('接口第二版');
});
