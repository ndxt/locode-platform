import { expect, test, type Page, type Route } from '@playwright/test';

type AgentEngineId = 'claude' | 'pi';

const TOP_UNIT = 'e2e-tenant';
const CHILD_DELAY_MS = 900;
const CHILD_TASKS = [
  { description: '检查页面结构', prompt: '只读检查页面结构并给出简短结论。' },
  { description: '检查接口边界', prompt: '只读检查接口边界并给出简短结论。' },
  { description: '检查测试覆盖', prompt: '只读检查测试覆盖并给出简短结论。' },
] as const;

for (const engineId of ['claude', 'pi'] as const) {
  test(`${engineLabel(engineId)} 可并行运行三个只读子 Agent，并从小队打开独立线程`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const applicationId = `e2e-subagents-${engineId}`;
    const concurrency = { active: 0, max: 0, childRequests: 0 };
    await installLocodeApiMocks(page, applicationId);
    await installAgentApiMocks(page, concurrency);

    await page.goto(`/?locodeDevAuth=1&id=${applicationId}&topUnit=${TOP_UNIT}`);

    const agentPanel = page.locator('.locode-agent-panel');
    await expect(agentPanel).toBeVisible({ timeout: 30_000 });
    await selectEngine(agentPanel, engineId);

    const subagentToggle = agentPanel.getByRole('switch', { name: '子代理' });
    await expect(subagentToggle).toBeEnabled({ timeout: 30_000 });
    await expect(subagentToggle).toHaveAttribute('aria-checked', 'false');
    await subagentToggle.click();
    await expect(subagentToggle).toHaveAttribute('aria-checked', 'true');

    const squad = agentPanel.getByRole('region', { name: 'Agent 小队' });
    const squadStatus = agentPanel.locator('.subagent-status-button');
    const squadDetails = squad.getByRole('dialog', { name: 'Agent 小队', exact: true });
    await expect(squad).toBeAttached();
    await expect(squadStatus).toBeEnabled();
    await expect(squadStatus).toHaveText('0/0/0');
    await expect(squadStatus).toHaveAttribute('title', '进行中 0 / 已完成 0 / 错误 0');
    await expect(squadStatus).toHaveAttribute('aria-expanded', 'false');
    await expect(squadDetails).not.toBeVisible();
    await expectRuntimeControlLayout(agentPanel, subagentToggle, squadStatus);
    const headerBox = await agentPanel.locator('.chat-header').boundingBox();
    const timelineBox = await agentPanel.locator('.chat-timeline-shell').boundingBox();
    const composerBox = await agentPanel.locator('.composer').boundingBox();
    expect(headerBox).not.toBeNull();
    expect(timelineBox).not.toBeNull();
    expect(composerBox).not.toBeNull();
    expect(timelineBox!.y).toBeGreaterThanOrEqual(headerBox!.y + headerBox!.height - 1);
    expect(composerBox!.y).toBeGreaterThanOrEqual(timelineBox!.y);
    const timelineScrollTop = await agentPanel
      .locator('.chat-timeline')
      .evaluate((element) => element.scrollTop);
    await squadStatus.click();
    await expect(squadStatus).toHaveAttribute('aria-expanded', 'true');
    await expect(squadDetails).toBeVisible();
    await expect(squadDetails).toContainText('子 Agent 开启后');
    await expectOverlayWithinConversation(agentPanel, squadDetails);
    const expandedTimelineBox = await agentPanel.locator('.chat-timeline-shell').boundingBox();
    expect(expandedTimelineBox).not.toBeNull();
    expect(Math.abs(expandedTimelineBox!.y - timelineBox!.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(expandedTimelineBox!.height - timelineBox!.height)).toBeLessThanOrEqual(1);
    await expect
      .poll(() => agentPanel.locator('.chat-timeline').evaluate((element) => element.scrollTop))
      .toBe(timelineScrollTop);
    const stacking = await agentPanel.evaluate((element) => {
      const z = (selector: string) =>
        Number.parseInt(getComputedStyle(element.querySelector(selector)!).zIndex, 10);
      return {
        header: z('.chat-header'),
        composer: z('.composer'),
        squad: z('.agent-squad-shell'),
      };
    });
    expect(stacking.header).toBeGreaterThan(stacking.composer);
    expect(stacking.composer).toBeGreaterThan(stacking.squad);
    await squadDetails.getByRole('button', { name: '关闭子代理详情' }).click();
    await expect(squadDetails).not.toBeVisible();
    await expect(squadStatus).toHaveAttribute('aria-expanded', 'false');
    await squadStatus.click();
    await expect(squadDetails).toBeVisible();
    await squadStatus.click();
    await expect(squadDetails).not.toBeVisible();
    await squadStatus.click();

    const composer = agentPanel.getByPlaceholder(`消息 ${engineLabel(engineId)}...`);
    await expect(composer).toBeEnabled({ timeout: 30_000 });
    await composer.fill('并行委派三个独立的只读检查任务，再汇总结果。');
    await agentPanel.getByRole('button', { name: '发送消息' }).click();

    await expect(squadStatus).toHaveText('3/0/0', {
      timeout: 30_000,
    });
    await expect(squadDetails.locator('.agent-squad-counts')).toHaveText(
      '进行中 3 / 已完成 0 / 错误 0',
    );
    await expect(squad.locator('.agent-run-row')).toHaveCount(3);
    await expect(squad.locator('.agent-run-row.state-running')).toHaveCount(3);

    await expect(agentPanel.getByText('三个只读检查均已完成。', { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await expect(squadStatus).toHaveText('0/3/0');
    await expect(squadStatus).toHaveAttribute('title', '进行中 0 / 已完成 3 / 错误 0');
    await expect(squadDetails.locator('.agent-squad-counts')).toHaveText(
      '进行中 0 / 已完成 3 / 错误 0',
    );
    await expect(squad.locator('.agent-run-row.state-completed')).toHaveCount(3);
    await expect(squad.locator('.agent-avatar-stack .agent-avatar')).toHaveCount(3);

    expect(concurrency.childRequests).toBe(3);
    expect(concurrency.max).toBe(3);

    const firstRun = squad.locator('.agent-run-row').first();
    const runName = (await firstRun.locator('.agent-run-title strong').textContent())?.trim();
    expect(runName).toBeTruthy();
    await firstRun.getByRole('button', { name: '打开独立线程' }).click();

    const thread = squad.getByRole('dialog', { name: runName! });
    await expect(thread).toBeVisible();
    await expect(thread).toContainText('只读检查完成');
    await expect(thread.locator('.agent-thread-message')).not.toHaveCount(0);
    await expectOverlayWithinConversation(agentPanel, thread);
  });
}

async function selectEngine(
  agentPanel: ReturnType<Page['locator']>,
  engineId: AgentEngineId,
): Promise<void> {
  const engineSelect = agentPanel.locator('.agent-engine-selector select');
  await expect(engineSelect).toBeEnabled({ timeout: 30_000 });
  await engineSelect.selectOption(engineId);
  await expect(engineSelect).toHaveValue(engineId);
}

async function expectOverlayWithinConversation(
  agentPanel: ReturnType<Page['locator']>,
  overlay: ReturnType<Page['locator']>,
): Promise<void> {
  const headerBox = await agentPanel.locator('.chat-header').boundingBox();
  const composerBox = await agentPanel.locator('.composer').boundingBox();
  const overlayBox = await overlay.boundingBox();
  expect(headerBox).not.toBeNull();
  expect(composerBox).not.toBeNull();
  expect(overlayBox).not.toBeNull();
  expect(overlayBox!.y).toBeGreaterThanOrEqual(headerBox!.y + headerBox!.height - 1);
  expect(overlayBox!.y + overlayBox!.height).toBeLessThanOrEqual(composerBox!.y + 1);
}

async function expectRuntimeControlLayout(
  agentPanel: ReturnType<Page['locator']>,
  subagentToggle: ReturnType<Page['locator']>,
  squadStatus: ReturnType<Page['locator']>,
): Promise<void> {
  const engineBox = await agentPanel.locator('.agent-engine-selector').boundingBox();
  const toggleBox = await subagentToggle.boundingBox();
  expect(engineBox).not.toBeNull();
  expect(toggleBox).not.toBeNull();
  expect(Math.abs(engineBox!.x - toggleBox!.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(engineBox!.width - toggleBox!.width)).toBeLessThanOrEqual(1);

  const thinking = agentPanel.getByRole('group', { name: '思考模式', exact: true });
  await expect(thinking.locator('.thinking-mode-label')).toHaveText('思考');
  await expect(thinking.getByRole('button')).toHaveText(['高', '中', '低', '关']);
  const thinkingRows = await thinking
    .getByRole('button')
    .evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().top));
  expect(Math.max(...thinkingRows) - Math.min(...thinkingRows)).toBeLessThanOrEqual(1);

  const countStyles = await squadStatus
    .locator('.subagent-status-active, .subagent-status-completed, .subagent-status-failed')
    .evaluateAll((counts) =>
      counts.map((count) => {
        const style = getComputedStyle(count);
        return {
          bottom: count.getBoundingClientRect().bottom,
          font: style.font,
          color: style.color,
        };
      }),
    );
  expect(countStyles).toHaveLength(3);
  const countBottoms = countStyles.map((count) => count.bottom);
  expect(Math.max(...countBottoms) - Math.min(...countBottoms)).toBeLessThanOrEqual(1);
  expect(countStyles[1].font).toBe(countStyles[2].font);
  expect(countStyles[1].color).not.toBe(countStyles[2].color);
}

function engineLabel(engineId: AgentEngineId): string {
  return engineId === 'pi' ? 'ShenBi Mini' : 'ShenBi Max';
}

async function installLocodeApiMocks(page: Page, applicationId: string): Promise<void> {
  await page.route('**/apis/locode/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/apis/locode', '');
    if (path === `/app/info/${applicationId}`) {
      await json(route, {
        applicationId,
        appName: 'Subagent Squad E2E',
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
            applicationId,
            appName: 'Subagent Squad E2E',
            topUnit: TOP_UNIT,
            tenantName: 'E2E Tenant',
          },
        ],
      });
      return;
    }
    if (path === `/app/module/list/${applicationId}`) {
      await json(route, [
        module(`${applicationId}_files`, applicationId, '内部文件模块（勿删）'),
        module(`${applicationId}_flow`, applicationId, '内部流程模块（勿删）'),
        module(`${applicationId}_db`, applicationId, '内部资源模块（勿删）'),
      ]);
      return;
    }
    if (path === `/app/workspace/${applicationId}/snapshot`) {
      await json(route, emptyWorkspaceSnapshot(applicationId));
      return;
    }
    await json(route, {});
  });
}

async function installAgentApiMocks(
  page: Page,
  concurrency: { active: number; max: number; childRequests: number },
): Promise<void> {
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
            models: ['local-e2e-model', 'local-e2e-small'],
            defaultModel: 'local-e2e-model',
            contextWindowTokens: 200_000,
          },
        ],
      });
      return;
    }
    if (url.pathname.endsWith('/model/stream')) {
      const payload = route.request().postDataJSON() as {
        request?: {
          messages?: Array<{ role?: string; content?: unknown }>;
          metadata?: Record<string, unknown>;
        };
      };
      const request = payload.request ?? {};
      if (request.metadata?.subagent === true) {
        concurrency.childRequests += 1;
        concurrency.active += 1;
        concurrency.max = Math.max(concurrency.max, concurrency.active);
        try {
          await new Promise((resolve) => setTimeout(resolve, CHILD_DELAY_MS));
          await ndjson(route, [
            { type: 'message_start', messageId: `child-${concurrency.childRequests}` },
            { type: 'text_delta', text: '只读检查完成：未发现阻塞问题。' },
            {
              type: 'message_stop',
              stopReason: 'stop',
              usage: { input_tokens: 20, output_tokens: 8 },
            },
          ]);
        } finally {
          concurrency.active -= 1;
        }
        return;
      }
      if (request.messages?.some((message) => message.role === 'tool')) {
        await ndjson(route, [
          { type: 'message_start', messageId: 'parent-summary' },
          { type: 'text_delta', text: '三个只读检查均已完成。' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
        return;
      }
      await ndjson(route, [
        { type: 'message_start', messageId: 'parent-delegation' },
        ...CHILD_TASKS.map((task, index) => ({
          type: 'tool_use_delta',
          index,
          toolUseId: `agent-${index + 1}`,
          name: 'Agent',
          inputDelta: JSON.stringify({
            subagent_type: 'analyze',
            description: task.description,
            prompt: task.prompt,
            access: 'read',
          }),
        })),
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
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
      await json(route, { title: 'E2E subagent squad' });
      return;
    }
    if (url.pathname.endsWith('/health')) {
      await route.fulfill({ status: 503, body: '' });
      return;
    }
    await json(route, {});
  });
}

function module(moduleId: string, applicationId: string, moduleName: string) {
  return {
    moduleId,
    applicationId,
    moduleName,
    moduleType: 'C',
    topUnit: TOP_UNIT,
  };
}

function emptyWorkspaceSnapshot(applicationId: string) {
  const fileTree = {
    version: 1,
    applicationId,
    updatedAt: new Date(0).toISOString(),
    nodes: [],
    tombstones: [],
  };
  return {
    applicationId,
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

async function ndjson(route: Route, events: unknown[]): Promise<void> {
  await route.fulfill({
    status: 200,
    headers: { 'content-type': 'application/x-ndjson; charset=utf-8' },
    body: `${events.map((event) => JSON.stringify(event)).join('\n')}\n`,
  });
}

async function json(route: Route, body: unknown): Promise<void> {
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}
