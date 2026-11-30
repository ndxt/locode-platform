import { expect, test } from '@playwright/test';
import type { SubmissionDetail, SubmissionItem } from '../../../specialty/src/submission-types';

test('从申请弹窗进入项目整理，路径预填 ShenBi 输入框，仅提交勾选的修订', async ({ page }) => {
  test.setTimeout(90_000);
  const applicationId = 'project-knowledge-e2e';
  const topUnit = 'project-tenant';
  const releaseId = 'release-id';
  const app = { applicationId, topUnit, appName: '项目投稿验收', tenantName: '项目租户' };
  const entries = ['到账前核验凭证', '凭证号登记'].map((title, i) => ({
    itemId: 'test.entry-' + i,
    artifactRef: 'source@1.0.0',
    anchor: title,
    excerpt: title,
    permission: '公开来源',
    proposal: 'reuse',
    rationale: '本项目关联的知识',
    targetRef: 'test.entry-' + i + '@1.0.0',
    baseHash: 'c'.repeat(64),
    sources: [],
    entry: {
      entryId: 'test.entry-' + i,
      version: '1.0.0',
      title,
      summary: title,
      bodyMarkdown: title,
      applicability: { conditions: [], exceptions: [] },
    },
  }));
  const prior = {
    submissionId: 'previous',
    revisionNo: 2,
    statusCode: 'published',
    applicationId,
    topUnit,
    creator: 'admin',
    lastUpdator: 'admin',
    createTime: 1,
    lastUpdateTime: 2,
    releaseId,
    items: [],
    decisions: {},
  };
  const writes: { items: SubmissionItem[]; submissionId: string; releaseId: string }[] = [];
  let latest: SubmissionDetail | null = null;
  let eligible = false;
  await page.setViewportSize({ width: 1580, height: 980 });
  await page.route('**/apis/locode/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.slice('/apis/locode'.length);
    const respond = (data: unknown) => route.fulfill({ json: { code: 0, data } });
    if (path === '/app/info/' + applicationId) return respond(app);
    if (path === '/app/info') return respond({ objList: [app] });
    if (path === '/sys/person/appSet/locode') return respond({ topUnit });
    if (path === '/sys/auth/userTenants') return respond([{ topUnit, tenantName: app.tenantName }]);
    if (path === '/sys/auth/userPower/' + topUnit)
      return respond({
        userGroupRoles: { [topUnit]: { roleCode: 'tenantAdmin', roleName: '租户管理员' } },
      });
    if (path === '/app/module/list/' + applicationId) return respond([]);
    if (path === '/app/workspace/' + applicationId + '/snapshot') {
      const version = {
        mode: 'v2',
        revision: '1',
        generation: '1',
        projectRevision: '1',
        minRetainedRevision: '1',
        applicationId,
      };
      return respond({
        ...version,
        fileTree: {
          applicationId,
          version: 1,
          nodes: [
            {
              id: 'req-1',
              remoteId: 'req-1',
              type: 'file',
              docType: 'requirement',
              name: '核验要求',
              parentId: null,
              createdAt: 1,
              updatedAt: 1,
              nodeRevision: '1',
              contentRevision: '1',
            },
          ],
          tombstones: [],
        },
        workspaceSync: { protocolVersion: 2, ...version },
      });
    }
    if (path.includes('/specialty/submissions/')) {
      if (path.endsWith('/linked')) return respond({ items: entries });
      if (path.endsWith('/previous')) return respond(prior);
      if (request.method() === 'POST') {
        const payload = request.postDataJSON();
        writes.push(payload);
        if (writes.length === 1)
          return route.fulfill({ json: { code: 500, message: '模拟提交失败' } });
        latest = {
          ...payload,
          applicationId,
          topUnit,
          creator: 'admin',
          lastUpdator: 'admin',
          revisionNo: 1,
          createTime: 1730000000000,
          lastUpdateTime: 1730000000000,
          decisions: {},
          statusCode: 'reviewing',
        };
        return respond(latest);
      }
      if (latest && path.endsWith('/' + latest.submissionId)) return respond(latest);
      return respond({
        eligible,
        reason: '项目没有可核验的发行版本',
        releaseId,
        submissionId: 'reservation',
        latest: latest || (eligible ? prior : null),
        lastPublished: eligible ? prior : null,
        historyTotal: latest ? 1 : 0,
        history: latest ? [latest] : [],
        releases: [
          { releaseId, version: '1.0', commitId: 'b'.repeat(40) },
          { releaseId: 'next-release', version: '2.0', commitId: 'd'.repeat(40) },
        ],
      });
    }
    if (path.startsWith('/app/template/application/')) return respond({ eligible: true });
    return respond([]);
  });
  await page.route('**/api/agent*/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/model/options'))
      return route.fulfill({
        json: {
          defaultProvider: 'openai',
          defaultModel: 'curation-fixture',
          providers: [
            { provider: 'openai', models: ['curation-fixture'], defaultModel: 'curation-fixture' },
          ],
        },
      });
    if (path.endsWith('/skills')) return route.fulfill({ json: { skills: [] } });
    if (path.endsWith('/resources')) return route.fulfill({ json: { resources: [] } });
    return route.fulfill({ json: {} });
  });
  await page.goto('/ide?locodeDevAuth=1&id=' + applicationId + '&topUnit=' + topUnit);
  await page.getByRole('button', { name: '版本与发布（Git）' }).click({ timeout: 45_000 });
  await page.getByRole('button', { name: /^版本发布/ }).click();
  const apply = page.getByRole('button', { name: '申请添加领域知识' });
  await apply.click();
  await expect(page.getByText('项目没有可核验的发行版本')).toBeVisible();
  eligible = true;
  await apply.click();
  await page.getByRole('button', { name: /^关\s*闭$/ }).click();
  const update = page.getByRole('button', { name: '申请更新' });
  await update.click();
  const dialog = page.getByRole('dialog');
  const note = dialog.getByRole('textbox', { name: /公开范围补充说明/ });
  await note.fill('仅移交已选条目。');
  await expect(dialog.getByRole('checkbox')).toHaveCount(2);
  await dialog.getByRole('button', { name: '整理项目领域知识' }).click();
  await expect(dialog).toHaveCount(0);
  const assistant = page.locator('.locode-agent-panel');
  const composer = assistant.locator('textarea').last();
  await composer.fill('请同时核对补充说明。');
  await assistant.locator('input[type=file]').setInputFiles({
    name: '补充说明.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('补充说明。'),
  });
  await expect(assistant.locator('.attachment-chip')).toContainText('补充说明.txt');
  await composer.fill('请同时核对补充说明。 @核验');
  await assistant
    .locator('.at-menu-item')
    .filter({ hasText: '核验要求.md' })
    .click({ timeout: 15_000 });
  const typedMention = (await composer.inputValue()).trim().split(/\s+/).at(-1);
  expect(typedMention).toBe('@核验要求.md');
  await assistant
    .locator('.attachment-chip')
    .filter({ hasText: '核验要求.md' })
    .getByRole('button')
    .click();
  await composer.fill('请同时核对补充说明。');
  await page.getByRole('button', { name: '添加领域知识素材' }).click();
  const picker = page.getByRole('dialog');
  await picker
    .getByRole('treeitem')
    .filter({ has: page.getByText('核验要求', { exact: true }) })
    .last()
    .locator('.ant-tree-checkbox')
    .click();
  await picker.getByRole('button', { name: /^添\s*加$/ }).click();
  await expect(composer).toHaveValue(
    /^请同时核对补充说明。\s+请根据以下材料生成项目领域知识，并与领域中心的现有条目比对。\s+@核验要求\.md\s*$/,
  );
  expect((await composer.inputValue()).trim().split(/\s+/).at(-1)).toBe(typedMention);
  const attachments = assistant.locator('.attachment-chip');
  await expect(attachments).toHaveCount(2);
  await expect(attachments.filter({ hasText: '补充说明.txt' })).toBeVisible();
  await expect(attachments.filter({ hasText: '核验要求.md' })).toBeVisible();
  expect(writes).toHaveLength(0);
  await page.getByRole('button', { name: /^编\s*辑$/ }).click();
  await page.getByRole('textbox', { name: '条目标题', exact: true }).fill('到账凭证的核验');
  await page.getByRole('button', { name: '保存修改', exact: true }).click();
  await expect(page.getByRole('button', { name: '到账凭证的核验', exact: true })).toBeVisible();
  await page.locator('.group').getByText('版本发布', { exact: true }).click();
  await update.click();
  await expect(note).toHaveValue('仅移交已选条目。');
  const selectedItem = dialog.getByRole('checkbox', { name: '到账凭证的核验' });
  await selectedItem.check();
  await dialog.getByRole('combobox', { name: '来源发行版本' }).click();
  await page.locator('.ant-select-dropdown:visible').getByText('2.0 · dddddddddd').click();
  await expect(selectedItem).toBeChecked();
  await expect(note).toHaveValue('仅移交已选条目。');
  await note.fill('按 2.0 版提交已选条目。');
  await dialog.getByRole('button', { name: /^关\s*闭$/ }).click();
  await update.click();
  await expect(dialog.getByText('2.0 · dddddddddd', { exact: true })).toBeVisible();
  await expect(note).toHaveValue('按 2.0 版提交已选条目。');
  await expect(selectedItem).toBeChecked();
  const submit = dialog.getByRole('button', { name: '提交入库申请' });
  await submit.click();
  await expect(dialog.getByText('模拟提交失败')).toBeVisible();
  await submit.click();
  await expect(dialog.getByText('reservation', { exact: true })).toBeVisible();
  expect(writes).toHaveLength(2);
  expect(writes[0]).toEqual(writes[1]);
  expect(writes[1]?.releaseId).toBe('next-release');
  expect(writes[1]?.items.map((i) => [i.itemId, i.proposal, i.entry.version])).toEqual([
    ['test.entry-0', 'revise', '1.0.1'],
  ]);
  await dialog.getByRole('button', { name: /^关\s*闭$/ }).click();
  await expect(update).toHaveCount(0);
});
