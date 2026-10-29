import { expect, test } from '@playwright/test';

test.setTimeout(90_000);

const docTypes = [
  'page',
  'mobile',
  'react-page',
  'api',
  'flow',
  'tableDesign',
  'dict',
  'menu',
  'requirement',
  'document',
  'ontology',
];

for (const docType of docTypes) {
  test(`recovery failures identify the file and next step for ${docType}`, async ({
    page,
  }, testInfo) => {
    await page.route('**/apis/**', (route) => route.abort());
    await page.goto(`/workspace-recovery-e2e.html?type=${docType}`, {
      waitUntil: 'domcontentloaded',
    });
    await page.getByRole('button', { name: '采用当前远端重新载入', exact: true }).click();
    const failure = page.getByRole('alert').filter({ hasText: '其他编辑会话仍有未保存内容' });
    await expect(failure).toContainText(`恢复验收-${docType}`);
    await expect(failure).toContainText('未完成步骤');
    await expect(failure).toContainText('本次尚未替换任何内容');
    await expect(failure).toContainText('保存或导出后重新检查');
    await expect(page.getByRole('button', { name: '查看本机备份（1）' })).toBeEnabled();
    if (docType === 'page')
      await page.screenshot({ path: testInfo.outputPath('workspace-recovery-error-page.png') });
  });
}

test('an applied rebuild followed by a reload failure does not claim that nothing changed', async ({
  page,
}) => {
  await page.route('**/apis/**', (route) => route.abort());
  await page.goto('/workspace-recovery-e2e.html?type=api&mode=reload');
  await page.getByRole('button', { name: '采用当前远端重新载入', exact: true }).click();
  const failure = page.getByRole('alert').filter({ hasText: '备份之后出现新的编辑' });
  await expect(failure).toContainText('重新载入');
  await expect(failure).toContainText('备份');
  await expect(failure).toContainText('已经完成');
  await expect(failure).not.toContainText('尚未替换任何内容');
});

test('an occupied ontology backup keeps preview and download and opens the existing model', async ({
  page,
}, testInfo) => {
  await page.route('**/apis/**', (route) => route.abort());
  await page.goto('/workspace-recovery-e2e.html?type=ontology&mode=occupied');
  await page.getByText(/1970.*恢复验收-ontology/).click();
  await page
    .getByRole('button', { name: '作为新草稿恢复并同步（未保存编辑版本）', exact: true })
    .click();
  const failure = page.getByRole('alert').filter({ hasText: '不能另建第二份模型' });
  await expect(failure).toContainText('恢复验收-ontology');
  await expect(failure).toBeInViewport();
  await expect.poll(async () => (await failure.boundingBox())?.y ?? -1).toBeGreaterThanOrEqual(80);
  await expect(page.getByRole('button', { name: '下载完整恢复副本', exact: true })).toBeEnabled();
  await page.screenshot({ path: testInfo.outputPath('workspace-recovery-ontology-occupied.png') });
  await page.getByRole('button', { name: '打开已有本体', exact: true }).click();
  await expect(page.getByLabel('已打开文件')).toHaveText('existing-model');
  await expect(page.getByRole('dialog')).toBeHidden();
});
