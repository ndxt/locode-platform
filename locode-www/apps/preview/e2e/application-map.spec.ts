import { expect, test, type Page } from '@playwright/test';

test.describe.configure({ timeout: 60_000 });

async function openApplicationMap(page: Page) {
  await page.goto('/application-map-e2e.html');
  await expect(page.getByRole('heading', { name: '应用网站地图浏览器验收' })).toBeVisible();
  await expect(page.getByText('会议管理 · 应用地图').first()).toBeVisible();
}

async function scanApplication(page: Page) {
  await page.getByRole('button', { name: /扫描/ }).first().click();
  await expect(page.getByText('会议数据列表').first()).toBeVisible();
  await expect(page.getByText('编辑会议').first()).toBeVisible();
  await expect(page.getByText('会议详情抽屉').first()).toBeVisible();
  await expect(page.getByText('确认保存会议').first()).toBeVisible();
}

test('扫描真实结构、递归交互、循环复用与未挂接资源，并在刷新后保留', async ({ page }) => {
  await openApplicationMap(page);
  await scanApplication(page);

  await page.locator('.application-map-outline').evaluate((outline) => {
    outline.scrollTop = outline.scrollHeight;
    outline.dispatchEvent(new Event('scroll'));
  });
  await expect(page.getByText('未挂接资源')).toBeVisible();
  await expect(page.getByText('未挂接报表', { exact: true })).toBeVisible();
  await expect(page.getByText('React 专题页', { exact: true })).toBeVisible();
  await expect(page.getByTitle('扫描和地图诊断')).toContainText('2 条诊断');

  await page.getByRole('button', { name: 'API', exact: true }).click();
  await expect(page.getByText('保存会议接口').first()).toBeVisible();
  await expect(page.getByText(/已保存 · r\d+/).first()).toBeVisible({ timeout: 5_000 });

  await page.reload();
  await expect(page.getByText('会议数据列表').first()).toBeVisible();
  await expect(page.getByText('保存会议接口').first()).toBeVisible();
});

test('人工规划、属性编辑、基线差异和脏数据远程更新保护闭环', async ({ page }) => {
  await openApplicationMap(page);
  await scanApplication(page);
  await expect(page.getByText(/已保存 · r\d+/).first()).toBeVisible({ timeout: 5_000 });

  await page.getByRole('button', { name: '节点库' }).click();
  await page.getByRole('button', { name: /^页面\s+列表、详情、表单或工作台$/ }).click();
  await page.getByRole('button', { name: /^页面模块\s+语义业务块与功能模块$/ }).click();
  await expect(page.getByText('新页面').first()).toBeVisible();
  await expect(page.getByText('新页面模块').first()).toBeVisible();

  await page.getByRole('button', { name: '节点大纲' }).click();
  await page
    .getByRole('button', { name: /新页面/ })
    .first()
    .click();
  const titleInput = page.locator('.application-map-inspector input').first();
  await titleInput.fill('规划中的会议看板');
  await titleInput.blur();
  const summary = page.getByPlaceholder('这个页面或功能解决什么业务问题？');
  await summary.fill('汇总会议数量、状态和参会情况。');
  await summary.blur();

  await page.getByRole('button', { name: /保存/ }).first().click();
  await expect(page.getByText(/已保存 · r\d+/).first()).toBeVisible();
  await page.getByRole('button', { name: /确认基线/ }).click();
  await expect(page.getByText('v1', { exact: true })).toBeVisible();
  await expect(page.getByText('与基线一致')).toBeVisible();

  await titleInput.fill('偏离基线的会议看板');
  await titleInput.blur();
  await expect(page.getByText('相对基线已修改')).toBeVisible();
  await page.getByRole('button', { name: '模拟 MCP 远程更新' }).click();
  await expect(page.getByText('服务器地图已更新，本地修改尚未保存。')).toBeVisible();
  await expect(page.getByText('偏离基线的会议看板').first()).toBeVisible();

  await page.getByRole('button', { name: /加载服务器版本/ }).click();
  await expect(page.getByText('MCP 远程页面 1').first()).toBeVisible();
  await expect(page.getByText('规划中的会议看板').first()).toBeVisible();
  await expect(page.getByText('偏离基线的会议看板')).toHaveCount(0);

  await page.getByRole('button', { name: '模拟 MCP 远程更新' }).click();
  await expect(page.getByText('MCP 远程页面 2').first()).toBeVisible();

  await page.reload();
  await expect(page.getByText('规划中的会议看板').first()).toBeVisible();
  await expect(page.getByText('MCP 远程页面 2').first()).toBeVisible();
});
