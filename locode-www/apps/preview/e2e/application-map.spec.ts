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
  await expect(page.getByText('会议表单').first()).toHaveCount(1);
}

test('静态连线首帧完成绘制，无需鼠标悬停', async ({ page }) => {
  await openApplicationMap(page);
  await scanApplication(page);

  const firstFrame = await page.locator('.application-map-static-edges').evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const context = canvas.getContext('2d');
    if (!context) return undefined;
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let painted = false;
    for (let index = 3; index < pixels.length; index += 4) {
      if (pixels[index] === 0) continue;
      painted = true;
      break;
    }
    return {
      painted,
      width: canvas.width,
      height: canvas.height,
      clientWidth: canvas.clientWidth,
      clientHeight: canvas.clientHeight,
    };
  });

  expect(firstFrame?.painted).toBe(true);
  expect(firstFrame?.width).toBeGreaterThanOrEqual(firstFrame?.clientWidth ?? Number.MAX_VALUE);
  expect(firstFrame?.height).toBeGreaterThanOrEqual(firstFrame?.clientHeight ?? Number.MAX_VALUE);
  await expect(page.locator('.react-flow__edge')).toHaveCount(0);
});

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

  await page
    .locator('.application-map-outline button')
    .filter({ hasText: '编辑会议' })
    .first()
    .click();
  const modalPage = page
    .locator('.application-map-node[data-surface-kind="modal"]')
    .filter({ hasText: '编辑会议' })
    .first();
  await expect(modalPage).toBeVisible();
  await modalPage.locator('[data-feature-id]').filter({ hasText: '编辑会议' }).click();
  const featureDescription = page.getByLabel('功能点说明');
  await expect(featureDescription).toBeVisible();
  await expect(page.getByText('字段列表')).toHaveCount(0);
  await featureDescription.fill('点击确认后保存会议，并在完成后刷新当前界面。');
  await featureDescription.blur();
  await page.getByRole('button', { name: /保存/ }).first().click();
  await page.getByRole('button', { name: /展开实现依赖/ }).click();
  await expect(page.getByText('保存会议接口').first()).toBeVisible();
  await expect(page.getByText(/已保存 · r\d+/).first()).toBeVisible({ timeout: 5_000 });

  await page.reload();
  await expect(page.getByText('会议数据列表').first()).toBeVisible();
  await page
    .locator('.application-map-outline button')
    .filter({ hasText: '编辑会议' })
    .first()
    .click();
  const reloadedModalPage = page
    .locator('.application-map-node[data-surface-kind="modal"]')
    .filter({ hasText: '编辑会议' })
    .first();
  await expect(reloadedModalPage).toBeVisible();
  await reloadedModalPage.locator('[data-feature-id]').filter({ hasText: '编辑会议' }).click();
  await expect(page.getByLabel('功能点说明')).toHaveValue(
    '点击确认后保存会议，并在完成后刷新当前界面。',
  );
  await expect(page.locator('[data-transient-implementation-resource]')).toHaveCount(0);
});

test('人工规划、属性编辑、基线差异和脏数据远程更新保护闭环', async ({ page }) => {
  await openApplicationMap(page);
  await scanApplication(page);
  await expect(page.getByText(/已保存 · r\d+/).first()).toBeVisible({ timeout: 5_000 });

  await page.getByRole('button', { name: '节点库' }).click();
  await page.getByRole('button', { name: /^列表页面\s+查询条件、数据列表和行操作$/ }).click();
  await expect(page.getByText('新列表页面').first()).toBeVisible();

  await page.getByRole('button', { name: '节点大纲' }).click();
  await page
    .getByRole('button', { name: /新列表页面/ })
    .first()
    .click();
  const titleInput = page.locator('.application-map-inspector input').first();
  await titleInput.fill('规划中的会议看板');
  await titleInput.blur();
  const summary = page.getByPlaceholder('补充这个界面或导航节点承担的业务职责。');
  await summary.fill('汇总会议数量、状态和参会情况。');
  await summary.blur();

  await page.getByRole('button', { name: /保存/ }).first().click();
  await expect(page.getByText(/已保存 · r\d+/).first()).toBeVisible();
  await page.getByRole('button', { name: /确认基线/ }).click();
  await expect(page.getByText('当前无差异')).toBeVisible();

  await titleInput.fill('偏离基线的会议看板');
  await titleInput.blur();
  await expect(page.getByText(/\d+ 项变化/)).toBeVisible();
  await page.getByRole('button', { name: '模拟 MCP 远程更新' }).click();
  await expect(page.getByText('服务器地图已更新，本地修改尚未保存。')).toBeVisible();
  await expect(page.getByText('偏离基线的会议看板').first()).toBeVisible();

  await page.getByRole('button', { name: /加载服务器版本/ }).click();
  await expect(page.getByText('MCP 远程页面 1').first()).toBeVisible();
  await expect(page.getByText('规划中的会议看板').first()).toBeVisible();
  await expect(page.getByText('偏离基线的会议看板')).toHaveCount(0);

  await page.getByRole('button', { name: '模拟 MCP 远程更新' }).click();
  await expect(page.getByText('MCP 远程页面 2').first()).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = window.localStorage.getItem('shenbi:e2e:application-map-server');
        if (!raw) return false;
        const state = JSON.parse(raw) as { draft?: { nodes?: Array<{ title?: string }> } };
        return state.draft?.nodes?.some((node) => node.title === 'MCP 远程页面 2') ?? false;
      }),
    )
    .toBe(true);

  await page.reload();
  await expect(page.getByText('规划中的会议看板').first()).toBeVisible();
  await expect(page.getByText('MCP 远程页面 2').first()).toBeVisible();
});
