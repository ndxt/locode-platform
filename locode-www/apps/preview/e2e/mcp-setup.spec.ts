import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const readMetadata = (path: string) =>
  JSON.parse(readFileSync(new URL(`../../../packages/${path}`, import.meta.url), 'utf8'));
const release = readMetadata('locode-mcp/release.json');
const mcpPackage = readMetadata('locode-mcp/package.json');
const skillsPackage = readMetadata('locode-skills/package.json');

test('真实配置弹框显示配套版本、协议及客户端升级说明', async ({ page }) => {
  test.setTimeout(120_000);
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith('https://example.invalid')) requests.push(request.url());
  });
  await page.goto('/e2e/fixtures/mcp-setup.html');
  await page.getByRole('button', { name: '配置 MCP', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(`MCP ${mcpPackage.version}`, { exact: true })).toBeVisible();
  await expect(dialog.getByText(`Skills ${skillsPackage.version}`, { exact: true })).toBeVisible();
  if (release.status === 'published') {
    await expect(dialog.getByText(/5.0.6 区分 Gateway 时序依赖和参数依赖/)).toBeVisible();
    await expect(dialog.getByText(/连接绿灯不代表升级完成/)).toBeVisible();
  } else {
    await expect(dialog.getByText(/候选版本尚未完成发布验证/)).toBeVisible();
  }
  for (const name of ['Codex', 'Claude Code', 'OpenCode']) {
    await dialog.getByRole('tab', { name, exact: false }).click();
    await expect(dialog.getByRole('tab', { name, exact: false })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  }
  expect(requests).toEqual([]);
  await page.screenshot({ path: test.info().outputPath('mcp-setup.png'), fullPage: true });
});
