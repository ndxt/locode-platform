import { expect, test, type Page } from '@playwright/test';
import type { PagePublicationStatus } from '../../locode-shell/src/locode/page-publication';

async function backend(page: Page) {
  const rows: PagePublicationStatus[] = [
    ['pc', '业务助手', 'page'],
    ['mobile', '移动工作台', 'mobile'],
    ['react', 'React 看板', 'react-page'],
  ].map(([id, name, type]) => ({
    pageId: `remote-${id}`,
    pageName: name!,
    fileType: type as PagePublicationStatus['fileType'],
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
      json: state.unavailable ? { message: '网络不可用' } : { code: 0, data: rows },
    });
  });
  await page.route('**/__publication_fixture__/save', async (route) => {
    const { pageId, content } = route.request().postDataJSON() as {
      pageId: string;
      content: string;
    };
    state.saved.set(pageId, content);
    const row = rows.find((item) => item.pageId === pageId)!;
    row.draftDigest = `digest:${content}`;
    row.contentRevision = String(Number(row.contentRevision) + 1);
    row.status = !row.hasPublishedVersion
      ? 'unpublished'
      : row.draftDigest === row.publishedDigest
        ? 'published'
        : 'modified';
    await route.fulfill({ json: { contentRevision: row.contentRevision } });
  });
  await page.route('**/page/info/publish/*', async (route) => {
    const pageId = route.request().url().split('/').at(-1)!;
    const row = rows.find((item) => item.pageId === pageId)!;
    state.publications.push(pageId);
    if (pageId === state.failPage) {
      await route.fulfill({ status: 503, json: { message: '模拟发布失败' } });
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
    state.formal.set(pageId, state.saved.get(pageId) ?? 'initial');
    await route.fulfill({ json: { code: 0, data: { pageId } } });
  });
  await page.goto('/page-publication-e2e.html');
  await expect(page.getByTestId('tree-remote-pc')).toBeVisible();
  return state;
}

test('save, preview, publish, update draft, and republish retain separate formal content', async ({
  page,
}) => {
  const server = await backend(page);
  const toolbar = page.getByTestId('page-toolbar');
  await expect(toolbar.getByText('未发布', { exact: true })).toBeVisible();
  await expect(toolbar.getByRole('button', { name: '查看正式版' })).toBeDisabled();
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
  await page.getByRole('button', { name: '页面发布（3）' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '保存并发布全部待发布页面（3）' }).click();
  await expect(dialog.getByRole('status')).toHaveText('成功 2 · 跳过 0 · 失败 1');
  expect(server.formal.get('remote-pc')).toBe('后台未激活页面');
  expect(server.publications).toHaveLength(3);
  await page.screenshot({ path: testInfo.outputPath('publication-panel.png'), fullPage: true });
  server.failPage = '';
  await dialog.getByRole('button', { name: '仅重试失败项（1）' }).click();
  await expect(dialog.getByRole('status')).toHaveText('成功 1 · 跳过 0 · 失败 0');
  expect(server.publications.slice(3)).toEqual(['remote-mobile']);
  server.unavailable = true;
  await dialog.getByRole('button', { name: '刷新状态' }).click();
  await expect(dialog.getByText('发布状态查询失败')).toBeVisible();
  await expect(dialog.getByText('状态未知', { exact: true })).toHaveCount(3);
  await expect(dialog.getByRole('button', { name: /保存并发布全部待发布页面/ })).toBeDisabled();
});
