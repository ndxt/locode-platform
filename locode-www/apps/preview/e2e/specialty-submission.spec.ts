import { expect, test, type Page } from '@playwright/test';
import sample from '../../../specialty/examples/approval.json' with { type: 'json' };

const reviewPath = '/specialty/submissions/review';
const id = 'test-submission';
const detailPath = reviewPath + '/' + id;
const item = {
  itemId: 'item-1',
  artifactRef: 'requirement-test',
  anchor: '第三章',
  permission: '仅移交本段并公开脱敏后的业务规则',
  excerpt: '受限的验证摘录',
  proposal: 'add',
  rationale: '按成条标准审查适用条件和验收方法。',
  entry: sample.entry,
  sources: sample.sources,
};
const header = {
  submissionId: id,
  applicationId: 'test-project',
  topUnit: 'source-tenant',
  creator: 'author',
  lastUpdator: 'submitter',
  lastUpdatorName: '最近编辑人员',
  createTime: 1,
  lastUpdateTime: 2,
};
async function mockApi(
  page: Page,
  handle: (
    path: string,
    method: string,
    body: { decisions?: Record<string, Record<string, unknown>> },
    query: URLSearchParams,
  ) => object,
) {
  await page.route('**/apis/locode/**', (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.slice('/apis/locode'.length);
    const data =
      path === '/specialty/capabilities'
        ? {
            id: 'reviewer',
            roles: ['editor', 'publisher'],
            actions: ['candidate_list', 'submission_review', 'read'],
          }
        : handle(path, req.method(), req.postData() ? req.postDataJSON() : {}, url.searchParams);
    return route.fulfill({ json: { code: 0, data } });
  });
}

test('项目投稿按日期与状态分页，公开读者无法进入审核', async ({ page }) => {
  const queries: string[][] = [];
  await mockApi(page, (path, _method, _body, query) => {
    if (path === reviewPath) {
      queries.push([query.get('status') || '', query.get('from') || '', query.get('page') || '']);
      return { items: [{ ...header, statusCode: 'reviewing' }], total: 22 };
    }
    if (path === '/specialty/search') return { items: [], total: 0 };
    if (path === '/specialty/facets') return { industry: [] };
    expect(path).not.toBe(detailPath);
    return {};
  });
  await page.goto('/specialty/manage?submissions=1');
  await expect(page.getByText('共 22 张投稿单')).toBeVisible();
  await page.getByRole('combobox', { name: '状态', exact: true }).selectOption('published');
  await page.getByLabel('更新起始日期').fill('2026-10-01');
  await page.getByRole('button', { name: '筛选' }).click();
  await page.getByRole('link', { name: '下一页' }).click();
  await expect.poll(() => queries.at(-1)).toEqual(['published', '2026-10-01', '2']);
  await page.route('**/specialty/capabilities', (route) =>
    route.fulfill({ json: { code: 0, data: { id: null, roles: [], actions: ['read'] } } }),
  );
  await page.goto('/specialty/manage?submission=' + id);
  await expect(page).toHaveURL(/\/specialty\/?$/);
  await expect(page.getByRole('heading', { name: '最近发布' })).toBeVisible();
  await expect(page.getByRole('navigation').getByRole('link', { name: '维护工作台' })).toHaveCount(
    0,
  );
  await expect(page.getByText(item.excerpt)).toHaveCount(0);
});

test('审核人与项目投稿逐项对照，保存决定后单独确认发行', async ({ page }) => {
  let revision = 1;
  let status = 'reviewing';
  let decision: Record<string, unknown> = {};
  let publishes = 0;
  const writes: object[] = [];
  const currentRef = sample.entry.entryId + '@1.0.0';
  const hash = 'a'.repeat(64);
  await mockApi(page, (path, method, body) => {
    if (path === '/specialty/read')
      return { ref: currentRef, contentHash: hash, entry: sample.entry, sources: sample.sources };
    if (path === detailPath + '/publish') {
      publishes++;
      status = 'published';
      revision++;
    }
    if (path === detailPath && method === 'POST') {
      writes.push(body);
      decision = body.decisions?.[item.itemId] ?? {};
      status = 'ready';
      revision++;
    }
    if (path.startsWith(detailPath))
      return {
        ...header,
        revisionNo: revision,
        releaseId: 'R1',
        items: [item],
        statusCode: status,
        decisions: { [item.itemId]: decision },
      };
    return {};
  });
  await page.goto('/specialty/manage?submission=' + id);
  await expect(page.getByText(item.excerpt, { exact: true })).toBeVisible();
  await page.getByLabel('处理方式').selectOption('revise');
  await expect(page.getByRole('button', { name: '保存本项决定' })).toBeDisabled();
  await page.getByLabel('目标知识 ID').fill(sample.entry.entryId);
  await page.getByRole('button', { name: '核对当前条目' }).click();
  await page.getByLabel('拟发行版本').fill('1.0.1');
  await page.getByText('核对结论引用与公开来源', { exact: true }).click();
  const citations = page.getByLabel('结论引用（JSON）');
  const references = JSON.parse(await citations.inputValue());
  const claim = references[0].claim;
  delete references[0].claim;
  await citations.fill(JSON.stringify(references));
  await page.getByRole('button', { name: '保存本项决定' }).click();
  await expect(page.getByRole('alert')).toContainText('sourceRefs[0].claim');
  expect(writes).toHaveLength(0);
  references[0].claim = claim;
  references[0].subjects = ['新建申请'];
  await citations.fill(JSON.stringify(references));
  await page.getByRole('button', { name: '保存本项决定' }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toMatchObject({
    expectedRevision: 1,
    decisions: {
      'item-1': {
        decision: 'revise',
        targetRef: currentRef,
        baseHash: hash,
        entry: { entryId: sample.entry.entryId, version: '1.0.1', sourceRefs: references },
      },
    },
  });
  expect(JSON.stringify(writes[0])).not.toContain(item.excerpt);
  await page.getByRole('button', { name: '发布采纳项', exact: true }).click();
  expect(publishes).toBe(0);
  await page.getByRole('button', { name: '确认发布采纳项' }).click();
  await expect(page.getByText(/已发布办结 · 修订 3/)).toBeVisible();
  await expect(page.getByLabel('处理方式')).toHaveCount(0);
});
