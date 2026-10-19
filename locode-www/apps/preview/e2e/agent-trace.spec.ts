import { expect, test, type Page, type Route } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import JSZip from '../../../vendor/claude-lib/packages/web/node_modules/jszip/lib/index.js';

const APPLICATION_ID = 'e2e-agent-trace';
const TOP_UNIT = 'e2e-tenant';
const PARTIAL_ANSWER = '这是模型断流前已经返回的部分回答。';

test('模型流缺少终止事件时保留部分回答，并可从 Agent 调试导出 Trace', async ({ page }) => {
  test.setTimeout(90_000);
  await installLocodeApiMocks(page);
  await installAgentApiMocks(page);

  await page.goto(`/?locodeDevAuth=1&id=${APPLICATION_ID}&topUnit=${TOP_UNIT}`);

  const agentPanel = page.locator('.locode-agent-panel');
  await expect(agentPanel).toBeVisible({ timeout: 30_000 });

  const composer = agentPanel.getByPlaceholder('消息 ShenBi Max...');
  await expect(composer).toBeEnabled({ timeout: 30_000 });
  await composer.fill('请触发一次缺少协议终止事件的本地模型回答');
  const sendButton = agentPanel.getByRole('button', { name: '发送消息' });
  await expect(sendButton).toBeEnabled();
  await sendButton.click();

  await expect(agentPanel.getByText(PARTIAL_ANSWER, { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  const incompleteCard = agentPanel.locator('.result-card', { hasText: '不完整回答' });
  await expect(incompleteCard).toBeVisible({ timeout: 30_000 });
  await expect(incompleteCard).toContainText('Trace:');
  await expect(agentPanel.getByText('MODEL_STREAM_INCOMPLETE', { exact: true })).toBeVisible();

  await page
    .locator('[data-auxiliary-panel-header-actions]')
    .getByRole('button', { name: '打开 Agent 调试', exact: true })
    .click();
  const debugDrawer = agentPanel.getByRole('dialog', { name: 'Agent 调试' });
  await expect(debugDrawer).toBeVisible();
  await expect(debugDrawer.getByText(/^追踪：/)).toContainText('trace_');
  await expect(debugDrawer).toContainText('MODEL_STREAM_INCOMPLETE');

  const downloadPromise = page.waitForEvent('download');
  await debugDrawer.getByRole('button', { name: '导出 Trace' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^agent-trace-.+\.zip$/);

  const downloadPath = await download.path();
  expect(downloadPath).toBeTruthy();
  const archive = await readFile(downloadPath!);
  const zip = await JSZip.loadAsync(archive);
  for (const entry of [
    'manifest.json',
    'runs.json',
    'client-events.ndjson',
    'server-events.ndjson',
    'ai-requests.json',
    'session.json',
  ]) {
    expect(zip.file(entry), `${entry} should be present in the exported Trace`).not.toBeNull();
  }
  const manifest = JSON.parse(await zip.file('manifest.json')!.async('string')) as {
    traceId: string;
  };
  const clientEvents = await zip.file('client-events.ndjson')!.async('string');
  expect(manifest.traceId).toMatch(/^trace_/);
  expect(clientEvents).toContain(manifest.traceId);
  expect(clientEvents).toContain('MODEL_STREAM_INCOMPLETE');
});

async function installLocodeApiMocks(page: Page): Promise<void> {
  await page.route('**/apis/locode/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/apis/locode', '');
    if (path === `/app/info/${APPLICATION_ID}`) {
      await json(route, {
        applicationId: APPLICATION_ID,
        appName: 'Agent Trace E2E',
        topUnit: TOP_UNIT,
        tenantName: 'E2E Tenant',
      });
      return;
    }
    if (path === '/sys/person/appSet/locode') {
      await json(route, { topUnit: TOP_UNIT });
      return;
    }
    if (path === '/sys/auth/userTenants') {
      await json(route, [{ topUnit: TOP_UNIT, tenantName: 'E2E Tenant' }]);
      return;
    }
    if (path === `/sys/auth/userPower/${TOP_UNIT}`) {
      await json(route, {
        userGroupRoles: {
          [TOP_UNIT]: { roleCode: 'tenantAdmin', roleName: '租户管理员' },
        },
      });
      return;
    }
    if (path === '/app/info') {
      await json(route, {
        objList: [
          {
            applicationId: APPLICATION_ID,
            appName: 'Agent Trace E2E',
            topUnit: TOP_UNIT,
            tenantName: 'E2E Tenant',
          },
        ],
      });
      return;
    }
    if (path === `/app/module/list/${APPLICATION_ID}`) {
      await json(route, [
        module(`${APPLICATION_ID}_files`, '内部文件模块（勿删）'),
        module(`${APPLICATION_ID}_flow`, '内部流程模块（勿删）'),
        module(`${APPLICATION_ID}_db`, '内部资源模块（勿删）'),
      ]);
      return;
    }
    if (path === `/app/workspace/${APPLICATION_ID}/snapshot`) {
      await json(route, emptyWorkspaceSnapshot());
      return;
    }

    // Unrelated shell diagnostics are not part of this scenario. Returning an
    // empty payload keeps the test hermetic while still exercising the real VFS,
    // Agent runtime, IndexedDB trace recorder, and UI.
    await json(route, {});
  });
}

async function installAgentApiMocks(page: Page): Promise<void> {
  await page.route('**/api/agent-traces/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/config')) {
      await json(route, {
        enabled: true,
        apiEnabled: true,
        enforceMaxLevel: true,
        level: 'metadata',
        maxLevel: 'detailed',
        ingest: { maxEvents: 100, maxBytes: 1024 * 1024 },
      });
      return;
    }
    if (url.pathname.endsWith('/events')) {
      await json(route, { accepted: true });
      return;
    }
    if (url.pathname.endsWith('/export')) {
      await route.fulfill({ status: 404, body: '' });
      return;
    }
    await json(route, {});
  });

  await page.route('**/api/agent/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/model/options')) {
      await json(route, {
        defaultProvider: 'openai',
        defaultModel: 'local-e2e-model',
        providers: [
          {
            provider: 'openai',
            models: ['local-e2e-model'],
            defaultModel: 'local-e2e-model',
            contextWindowTokens: 200_000,
          },
        ],
      });
      return;
    }
    if (url.pathname.endsWith('/model/stream')) {
      await route.fulfill({
        status: 200,
        headers: {
          'content-type': 'application/x-ndjson; charset=utf-8',
          'x-request-id': 'e2e-provider-request',
        },
        body: `${JSON.stringify({ type: 'text_delta', text: PARTIAL_ANSWER })}\n`,
      });
      return;
    }
    if (url.pathname.endsWith('/skills')) {
      await json(route, { skills: [] });
      return;
    }
    if (url.pathname.endsWith('/mcp/resources')) {
      await json(route, { resources: [] });
      return;
    }
    if (url.pathname.endsWith('/mcp/skills')) {
      await json(route, { skills: [] });
      return;
    }
    if (url.pathname.endsWith('/skill-resources')) {
      await json(route, { resources: [] });
      return;
    }
    if (url.pathname.endsWith('/instructions')) {
      await json(route, { instructions: [] });
      return;
    }
    if (url.pathname.endsWith('/session/title')) {
      await json(route, { title: 'E2E incomplete stream' });
      return;
    }
    if (url.pathname.endsWith('/health')) {
      await route.fulfill({ status: 503, body: '' });
      return;
    }
    await json(route, {});
  });
}

function module(moduleId: string, moduleName: string) {
  return {
    moduleId,
    applicationId: APPLICATION_ID,
    moduleName,
    moduleType: 'C',
    topUnit: TOP_UNIT,
  };
}

function emptyWorkspaceSnapshot() {
  const fileTree = {
    version: 1,
    applicationId: APPLICATION_ID,
    updatedAt: new Date(0).toISOString(),
    nodes: [],
    tombstones: [],
  };
  return {
    applicationId: APPLICATION_ID,
    mode: 'v2',
    revision: '0',
    minRetainedRevision: '0',
    fileTree,
    workspaceSync: {
      protocolVersion: 2,
      mode: 'v2',
      revision: '0',
      minRetainedRevision: '0',
      changes: [],
    },
  };
}

async function json(route: Route, body: unknown): Promise<void> {
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}
