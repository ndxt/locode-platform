import { expect, test } from '@playwright/test';
import sample from '../../../specialty/examples/approval.json' with { type: 'json' };

const actions = [
  'candidate_list',
  'candidate_read',
  'merge_preview',
  'source_register',
  'operation_read',
];
const candidate = { ...sample, candidateId: 'c-1', status: 'published', revision: 2 };
const row = {
  candidateId: candidate.candidateId,
  status: candidate.status,
  revision: candidate.revision,
  updatedAt: Date.UTC(2026, 10, 1, 12),
  entry: {
    entryId: sample.entry.entryId,
    version: sample.entry.version,
    title: sample.entry.title,
  },
};

test('维护记录按状态和本地更新日查询，翻页并保留返回条件', async ({ page }) => {
  const requests: Record<string, unknown>[] = [];
  await page.route('**/specialty/capabilities', (route) =>
    route.fulfill({ json: { code: 0, data: { id: 'maintainer', actions, roles: [] } } }),
  );
  await page.route('**/specialty/candidate_list', (route) => {
    const input = route.request().postDataJSON();
    requests.push(input);
    const filtered = input.status === 'published';
    return route.fulfill({
      json: {
        code: 0,
        data: {
          items: filtered ? [row] : [],
          total: filtered ? 31 : 0,
          offset: input.offset,
          limit: input.limit,
        },
      },
    });
  });
  await page.route('**/specialty/candidate_read', (route) =>
    route.fulfill({ json: { code: 0, data: candidate } }),
  );
  await page.route('**/specialty/merge_preview', (route) =>
    route.fulfill({ json: { code: 0, data: { revision: 2, changes: [] } } }),
  );
  await page.goto('/specialty/manage');
  await expect(page.getByText('没有符合条件的维护记录。')).toBeVisible();
  expect(requests.at(-1)).toEqual({ status: 'draft', offset: 0, limit: 30 });
  const status = page.getByRole('combobox', { name: '状态', exact: true });
  await status.click();
  await page.locator('.ant-select-dropdown:visible').getByText('已发布', { exact: true }).click();
  await page.getByLabel('更新起始日期').fill('2026-11-01');
  await page.getByLabel('更新起始日期').press('Enter');
  await page.getByLabel('更新结束日期').fill('2026-11-01');
  await page.getByLabel('更新结束日期').press('Enter');
  await page.getByRole('button', { name: '筛选', exact: true }).click();
  await expect(page.getByText('共 31 条')).toBeVisible();
  const [updatedFrom, updatedBefore] = await page.evaluate(() => [
    new Date(2026, 10, 1).getTime(),
    new Date(2026, 10, 2).getTime(),
  ]);
  expect(requests.at(-1)).toEqual({
    status: 'published',
    updatedFrom,
    updatedBefore,
    offset: 0,
    limit: 30,
  });
  await page.getByRole('link', { name: '下一页' }).click();
  await expect(page.getByText('第 2 页，共 2 页')).toBeVisible();
  expect(requests.at(-1)?.offset).toBe(30);
  await page.getByRole('link', { name: sample.entry.title }).click();
  await expect(page.getByRole('heading', { name: sample.entry.title })).toBeVisible();
  await page.getByRole('link', { name: '返回维护记录' }).click();
  await expect(page.getByText('第 2 页，共 2 页')).toBeVisible();
  await expect(page.getByLabel('更新起始日期')).toHaveValue('2026-11-01');
  await expect(page.locator('.ant-select').filter({ has: status })).toContainText('已发布');
  await status.click();
  await page.locator('.ant-select-dropdown:visible').getByText('全部状态', { exact: true }).click();
  await page.getByRole('button', { name: '筛选', exact: true }).click();
  await expect(page.getByText('没有符合条件的维护记录。')).toBeVisible();
  expect(requests.at(-1)).toEqual({ updatedFrom, updatedBefore, offset: 0, limit: 30 });
  await page.goto('/specialty/manage?status=published&page=3');
  await page.getByRole('link', { name: '返回末页' }).click();
  await expect(page.getByText('第 2 页，共 2 页')).toBeVisible();
});

test('维护者断线后可回读最近编号、重复查结果，其他账号不能看到该编号', async ({ page }) => {
  let actor = 'operator-a';
  let originalId = '';
  const queries: string[] = [];
  await page.route('**/specialty/capabilities', (route) =>
    route.fulfill({ json: { code: 0, data: { id: actor, actions, roles: [] } } }),
  );
  await page.route('**/specialty/candidate_list', (route) =>
    route.fulfill({ json: { code: 0, data: { items: [], total: 0, offset: 0, limit: 30 } } }),
  );
  await page.route('**/specialty/source_register', (route) => {
    originalId = route.request().postDataJSON().operationId;
    return route.abort('connectionreset');
  });
  await page.route('**/specialty/operation_read', (route) => {
    const { operationId } = route.request().postDataJSON();
    queries.push(operationId);
    const pending =
      operationId === 'git-release-timeout' &&
      queries.filter((id) => id === operationId).length === 1;
    return route.fulfill({
      json: {
        code: 0,
        data: pending
          ? { operationId, action: 'release_publish', status: 'pending' }
          : {
              operationId,
              result: {},
              action: operationId === originalId ? 'source_register' : 'release_publish',
            },
      },
    });
  });
  await page.goto('/specialty/manage?register=1');
  await page.getByLabel('受限材料定位').fill('验收依据第 2 页');
  await page.getByLabel('取材与传播许可').fill('只公开释义');
  await page.getByRole('button', { name: '登记来源', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('操作编号');
  expect(originalId).toMatch(/^[0-9a-f]{32}$/);
  await expect(page.getByRole('alert')).toContainText(originalId);
  const stored = await page.evaluate(() =>
    sessionStorage.getItem('locode:specialty:web-operations:operator-a'),
  );
  expect(stored).not.toContain('验收依据');
  const pending = JSON.parse(stored!).pending;
  expect(Object.keys(pending)).toEqual([expect.stringMatching(/^[0-9a-f]{64}$/)]);
  expect(Object.values(pending)).toEqual([originalId]);
  await page.getByRole('link', { name: '返回维护记录' }).click();
  const field = page.getByRole('textbox', { name: '操作编号' });
  await expect(field).toHaveValue(originalId);
  const query = page.getByRole('button', { name: '检索', exact: true });
  await query.click();
  await expect(page.getByText('操作已完成。')).toBeVisible();
  const completed = await page.evaluate(() =>
    sessionStorage.getItem('locode:specialty:web-operations:operator-a'),
  );
  expect(JSON.parse(completed!).pending).toEqual({});
  await field.fill('git-release-timeout');
  await query.click();
  await expect(page.getByText(/以相同内容重试发布或撤回/)).toBeVisible();
  await query.click();
  await expect(page.getByText('操作已完成。')).toBeVisible();
  expect(queries).toEqual([originalId, 'git-release-timeout', 'git-release-timeout']);
  actor = 'operator-b';
  await page.reload();
  await expect(field).toBeEmpty();
});

test('发布断线后同一标签页查回执并返回详情，以原修订和编号继续发布', async ({ page }) => {
  // Intranet HTTP origins do not provide SubtleCrypto.
  await page.addInitScript(() => Object.defineProperty(crypto, 'subtle', { value: undefined }));
  const contentHash = 'sha256:synthetic-release-hash';
  let published = false;
  const attempts: Array<{ operationId: string; expectedRevision: number; contentHash: string }> =
    [];
  await page.route('**/specialty/capabilities', (route) =>
    route.fulfill({
      json: {
        code: 0,
        data: { id: 'maintainer', actions: [...actions, 'release_publish'], roles: [] },
      },
    }),
  );
  await page.route('**/specialty/candidate_read', (route) =>
    route.fulfill({
      json: {
        code: 0,
        data: { ...candidate, contentHash, status: published ? 'published' : 'draft' },
      },
    }),
  );
  await page.route('**/specialty/merge_preview', (route) =>
    route.fulfill({ json: { code: 0, data: { revision: candidate.revision, changes: [] } } }),
  );
  await page.route('**/specialty/candidate_list', (route) =>
    route.fulfill({
      json: {
        code: 0,
        data: { items: [{ ...row, status: 'draft' }], total: 1, offset: 0, limit: 30 },
      },
    }),
  );
  await page.route('**/specialty/release_publish', (route) => {
    attempts.push(route.request().postDataJSON());
    if (attempts.length === 1) return route.abort('connectionreset');
    published = true;
    return route.fulfill({ json: { code: 0, data: {} } });
  });
  await page.route('**/specialty/operation_read', (route) => {
    const { operationId } = route.request().postDataJSON();
    expect(operationId).toBe(attempts[0]?.operationId);
    return route.fulfill({
      json: { code: 0, data: { operationId, action: 'release_publish', status: 'pending' } },
    });
  });
  await page.goto('/specialty/manage?candidate=c-1');
  const publish = page.getByRole('button', { name: '直接发布', exact: true });
  const confirm = page.getByRole('button', { name: '确认直接发布', exact: true });
  await publish.click();
  await confirm.click();
  await expect(page.getByRole('alert')).toContainText('操作编号');
  await page.getByRole('link', { name: '返回维护记录' }).click();
  await page.getByRole('button', { name: '检索', exact: true }).click();
  await expect(page.getByText(/以相同内容重试发布或撤回/)).toBeVisible();
  await page.getByRole('link', { name: sample.entry.title }).click();
  await publish.click();
  await confirm.click();
  await expect(page.getByText('当前修订已直接发布。')).toBeVisible();
  expect(attempts).toHaveLength(2);
  expect(attempts[0]).toMatchObject({
    operationId: expect.stringMatching(/^[0-9a-f]{32}$/),
    expectedRevision: candidate.revision,
    contentHash,
  });
  expect(attempts[1]).toEqual(attempts[0]);
  const saved = await page.evaluate(() =>
    sessionStorage.getItem('locode:specialty:web-operations:maintainer'),
  );
  expect(JSON.parse(saved!)).toEqual({ last: attempts[0]?.operationId, pending: {} });
});
