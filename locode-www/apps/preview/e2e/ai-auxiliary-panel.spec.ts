import { expect, test, type Locator, type Page } from '@playwright/test';

test.describe.configure({ timeout: 120_000 });

function workspaceId(testName: string): string {
  return `ai-float-${testName}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function openFixture(page: Page, id: string, ready = true, personal = false): Promise<void> {
  await page.route('**/api/agent*/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/health')) {
      await route.fulfill({ status: 503, body: '' });
      return;
    }
    const body = path.endsWith('/model/options')
      ? {
          defaultProvider: 'openai',
          defaultModel: 'local-e2e-model',
          providers: [
            {
              provider: 'openai',
              models: ['local-e2e-model'],
              defaultModel: 'local-e2e-model',
              contextWindowTokens: 200_000,
              ...(personal ? { source: 'TENANT' } : {}),
            },
            ...(personal
              ? [
                  {
                    provider: 'global',
                    models: ['global-e2e-model'],
                    defaultModel: 'global-e2e-model',
                    source: 'DEPLOYMENT',
                  },
                ]
              : []),
          ],
        }
      : path.endsWith('/config')
        ? { enabled: false }
        : path.endsWith('/skills') || path.endsWith('/mcp/skills')
          ? { skills: [] }
          : path.endsWith('/resources') || path.endsWith('/skill-resources')
            ? { resources: [] }
            : path.endsWith('/instructions')
              ? { instructions: [] }
              : {};
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
  });
  await page.goto(
    `/ai-auxiliary-panel-e2e.html?workspace=${encodeURIComponent(id)}&ready=${ready ? '1' : '0'}&personal=${personal ? '1' : '0'}`,
  );
  await expect(page.getByTestId('workspace-canvas')).toBeVisible();
  await expect(page.locator('.locode-agent-panel .composer textarea')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator('[data-auxiliary-panel-mode]')).toHaveAttribute(
    'data-auxiliary-panel-mode',
    'docked',
  );
}

test('个人模型直接配置，自动加密保存并在刷新后恢复', async ({ page }) => {
  const key = 'personal-test-key';
  await page.addInitScript(() => {
    localStorage.setItem('locode2_store', JSON.stringify({ accessToken: 'test-session' }));
  });
  await openFixture(page, workspaceId('personal-models'), true, true);
  page.setDefaultTimeout(15_000);
  const requests: string[] = [];
  await page.route('**/model/personal/*?applicationId=*', async (route) => {
    const operation = new URL(route.request().url()).pathname.split('/').at(-1)!;
    requests.push(operation);
    expect(route.request().headers()['x-auth-token']).toBe('test-session');
    const payload = route.request().postDataJSON();
    expect(payload.userCode).toBe('ai-auxiliary-panel-e2e-user');
    expect(payload.connection.apiKey).toBe(key);
    expect(payload.connection.baseUrl).toBe('https://api.openai.com/v1');
    if (operation === 'discover') {
      await route.fulfill({
        json: { models: [{ id: 'personal-test-model', name: 'Personal Test Model' }] },
      });
    } else if (operation === 'test') {
      expect(payload.model).toBe('personal-test-model');
      await route.fulfill({ json: { ok: true } });
    } else {
      expect(payload.request.model).toBe('personal-test-model');
      await route.fulfill({
        contentType: 'application/x-ndjson',
        body: [
          { type: 'text_delta', text: '个人模型回复' },
          { type: 'message_stop', stopReason: 'end_turn' },
        ]
          .map((event) => JSON.stringify(event) + '\n')
          .join(''),
      });
    }
  });

  const configure = page.getByRole('button', { name: '配置大模型' });
  const selector = page.locator('.model-selector-trigger');
  const composer = page.locator('.locode-agent-panel .composer textarea');
  await configure.click();
  const dialog = page.getByRole('dialog', { name: '个人模型设置' });
  await expect(dialog.getByText('供应商预设', { exact: true })).toBeVisible();
  const save = dialog.getByRole('button', { name: /^保\s*存$/ });
  await expect(save).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() =>
      dialog.locator('.ant-modal-body').evaluate((body) => body.scrollHeight - body.clientHeight),
    )
    .toBe(0);
  await expect(dialog.getByLabel('旧版口令', { exact: true })).toHaveCount(0);
  await dialog.getByRole('combobox', { name: '供应商预设' }).click();
  await page.locator('.ant-select-dropdown:visible').getByText('OpenAI', { exact: true }).click();
  await expect(dialog.getByPlaceholder('openai', { exact: true })).toHaveValue('openai');
  await expect(dialog.getByPlaceholder('https://api.openai.com/v1')).toHaveValue(
    'https://api.openai.com/v1',
  );
  const keyField = dialog.getByLabel('API Key');
  await keyField.fill(key);
  await dialog.getByRole('button', { name: '拉取模型' }).click();
  await dialog.getByRole('checkbox', { name: '勾选 personal-test-model' }).check();
  await expect(save).toBeInViewport({ ratio: 1 });
  await dialog.getByRole('button', { name: '测试调用 personal-test-model' }).click();
  await expect(dialog.getByText('调用成功')).toBeVisible();
  await save.click();
  await expect(dialog.getByText('已加密保存到本机')).toBeVisible();
  await expect(keyField).toHaveValue('');

  const stored = await page.evaluate(
    () =>
      new Promise<{ data: string; extractable: boolean }>((resolve, reject) => {
        const open = indexedDB.open('locode-personal-models');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const request = open.result
            .transaction('vaults')
            .objectStore('vaults')
            .get('ai-auxiliary-panel-e2e-user');
          request.onsuccess = () => {
            const { ciphertext, key: encryptionKey, ...metadata } = request.result;
            open.result.close();
            resolve({
              data: JSON.stringify(metadata) + new TextDecoder().decode(ciphertext),
              extractable: encryptionKey.extractable,
            });
          };
          request.onerror = () => reject(request.error);
        };
      }),
  );
  expect(stored.data).not.toContain(key);
  expect(stored.data).not.toContain('personal-test-model');
  expect(stored.extractable).toBe(false);
  await dialog.locator('.ant-modal-close').click();
  await expect(dialog).toBeHidden();
  await selector.click();
  await expect(page.locator('.model-selector-group-label')).toHaveText([
    '个人 · openai',
    '租户 · openai',
    '应用全局 · global',
  ]);
  await expect(page.getByRole('option', { name: /local-e2e-model/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.getByRole('option', { name: /Personal Test Model/ }).click();
  await expect(selector).toContainText('个人 · openai');
  await composer.fill('验证个人模型');
  await page.getByRole('button', { name: '发送消息', exact: true }).click();
  await expect(page.getByText('个人模型回复', { exact: true })).toBeVisible();
  expect(requests).toEqual(['discover', 'test', 'stream']);

  await page.reload();
  await expect(selector).toContainText('个人 · openai');
  await configure.click();
  await expect(dialog.getByLabel('旧版口令', { exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: /^openai/ }).click();
  await expect(dialog.getByText('已加密保存到本机')).toBeVisible();
  await dialog.locator('.ant-modal-close').click();
  await expect(dialog).toBeHidden();
  await expect(selector).toContainText('个人 · openai');

  await page.getByRole('button', { name: '新建会话', exact: true }).click();
  await expect(selector).toContainText('local-e2e-model');
  await page.locator('.agent-engine-selector select').selectOption('pi');
  await selector.click();
  await page.getByRole('option', { name: /Personal Test Model/ }).click();
  await expect(selector).toContainText('个人 · openai');
  await composer.fill('用 ShenBi Mini 验证个人模型');
  await page.getByRole('button', { name: '发送消息', exact: true }).click();
  await expect(page.getByText('个人模型回复', { exact: true })).toBeVisible();
  expect(requests).toEqual(['discover', 'test', 'stream', 'stream']);
});

test('旧版个人模型配置可用原口令导入一次并保留模型', async ({ page }) => {
  const passphrase = 'previous-local-passphrase';
  await openFixture(page, workspaceId('legacy-personal-models'), true, true);
  page.setDefaultTimeout(15_000);
  await page.evaluate(async (secret) => {
    const user = 'ai-auxiliary-panel-e2e-user';
    const encoder = new TextEncoder();
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const material = await crypto.subtle.importKey('raw', encoder.encode(secret), 'PBKDF2', false, [
      'deriveKey',
    ]);
    const key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600_000 },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt'],
    );
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: encoder.encode(`locode-personal-models:v1:${user}`) },
      key,
      encoder.encode(
        JSON.stringify([
          {
            id: 'legacy-provider',
            provider: 'legacy-provider',
            baseUrl: 'https://api.openai.com/v1',
            apiFormat: 'openai',
            apiKey: 'legacy-test-key',
            models: ['legacy-model'],
            defaultModel: 'legacy-model',
            defaultConfig: true,
          },
        ]),
      ),
    );
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('locode-personal-models', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('vaults');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction('vaults', 'readwrite');
        transaction.objectStore('vaults').put({ revision: 'legacy', salt, iv, ciphertext }, user);
        transaction.oncomplete = () => {
          db.close();
          resolve();
        };
        transaction.onabort = () => {
          db.close();
          reject(transaction.error);
        };
      };
    });
  }, passphrase);
  const configure = page.getByRole('button', { name: '配置大模型' });
  await configure.click();
  const dialog = page.getByRole('dialog', { name: '个人模型设置' });
  await dialog.getByLabel('旧版口令', { exact: true }).fill('wrong-passphrase');
  await dialog.getByRole('button', { name: '导入旧配置' }).click();
  await expect(dialog.getByText('口令不正确，或本机加密配置已损坏。')).toBeVisible();
  await dialog.getByLabel('旧版口令', { exact: true }).fill(passphrase);
  await dialog.getByRole('button', { name: '导入旧配置' }).click();
  await expect(dialog.getByRole('button', { name: /^legacy-provider/ })).toBeVisible();
  await page.reload();
  await configure.click();
  await expect(dialog.getByRole('button', { name: /^legacy-provider/ })).toBeVisible();
  await expect(dialog.getByLabel('旧版口令', { exact: true })).toHaveCount(0);
});

async function dragBy(
  page: Page,
  locator: Locator,
  deltaX: number,
  deltaY: number,
  startOffset = { x: 80, y: 16 },
): Promise<void> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Drag target has no bounding box');
  const startX = box.x + Math.min(startOffset.x, Math.max(2, box.width - 2));
  const startY = box.y + Math.min(startOffset.y, Math.max(2, box.height - 2));
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + deltaX, startY + deltaY, { steps: 8 });
  await page.mouse.up();
}

test('AI Agents 在弹出、拖动、缩放和恢复停靠中保持聊天草稿，画布立即收回宽度', async ({ page }) => {
  const id = workspaceId('interaction');
  await openFixture(page, id);

  const canvas = page.getByTestId('workspace-canvas');
  const composer = page.locator('.locode-agent-panel .composer textarea');
  const frame = page.locator('[data-auxiliary-panel-mode]');
  const draft = '先保留这段未发送的聊天内容';
  await composer.fill(draft);
  const originalComposer = await composer.elementHandle();
  if (!originalComposer) throw new Error('Composer did not mount');
  const assertComposerRetained = async () => {
    await expect(composer).toHaveValue(draft);
    expect(
      await composer.evaluate((element, original) => element === original, originalComposer),
    ).toBe(true);
  };

  const dockedCanvasBox = await canvas.boundingBox();
  if (!dockedCanvasBox) throw new Error('Docked canvas has no bounding box');

  await page.getByRole('button', { name: /弹出AI 智能助手|Pop out AI agents/ }).click();
  await expect(frame).toHaveAttribute('data-auxiliary-panel-mode', 'floating');
  await assertComposerRetained();
  await expect(page.locator('[data-auxiliary-panel-resize]')).toHaveCount(8);

  const floatingCanvasBox = await canvas.boundingBox();
  if (!floatingCanvasBox) throw new Error('Floating canvas has no bounding box');
  expect(floatingCanvasBox.width).toBeGreaterThan(dockedCanvasBox.width + 300);

  const beforeDrag = await frame.boundingBox();
  if (!beforeDrag) throw new Error('Floating frame has no bounding box');
  await dragBy(page, frame.locator('[data-auxiliary-panel-drag-handle="true"]'), -160, 36);
  await assertComposerRetained();
  const afterDrag = await frame.boundingBox();
  if (!afterDrag) throw new Error('Dragged frame has no bounding box');
  expect(afterDrag.x).toBeLessThan(beforeDrag.x - 100);

  const beforeResize = await frame.boundingBox();
  if (!beforeResize) throw new Error('Floating frame has no bounding box before resize');
  // Grab the exposed outer corner instead of the portion beneath the composer.
  await dragBy(page, frame.locator('[data-auxiliary-panel-resize="se"]'), -60, -80, {
    x: 18,
    y: 18,
  });
  await assertComposerRetained();
  const afterResize = await frame.boundingBox();
  if (!afterResize) throw new Error('Floating frame has no bounding box after resize');
  expect(afterResize.width).toBeLessThan(beforeResize.width);
  expect(afterResize.height).toBeLessThan(beforeResize.height);
  expect(afterResize.width).toBeGreaterThanOrEqual(360);
  expect(afterResize.height).toBeGreaterThanOrEqual(320);

  await page.getByRole('button', { name: /将AI 智能助手恢复停靠|Dock AI agents/ }).click();
  await expect(frame).toHaveAttribute('data-auxiliary-panel-mode', 'docked');
  await assertComposerRetained();
});

test('浮动模式在隐藏重开和页面刷新后保持', async ({ page }) => {
  const id = workspaceId('persistence');
  await openFixture(page, id);

  const panelToggle = page.getByRole('button', { name: 'AI 智能助手', exact: true });
  const composer = page.locator('.locode-agent-panel .composer textarea');
  const draft = '隐藏后仍需保留的聊天草稿';
  await composer.fill(draft);
  const originalComposer = await composer.elementHandle();
  if (!originalComposer) throw new Error('Composer did not mount');
  await page.getByRole('button', { name: /弹出AI 智能助手|Pop out AI agents/ }).click();
  await expect(page.locator('[data-auxiliary-panel-mode]')).toHaveAttribute(
    'data-auxiliary-panel-mode',
    'floating',
  );

  await panelToggle.click();
  await expect(page.locator('[data-auxiliary-panel-mode]')).toBeHidden();
  await expect(composer).toHaveValue(draft);
  expect(
    await composer.evaluate((element, original) => element === original, originalComposer),
  ).toBe(true);
  await panelToggle.click();
  await expect(page.locator('[data-auxiliary-panel-mode]')).toHaveAttribute(
    'data-auxiliary-panel-mode',
    'floating',
  );
  await expect(composer).toHaveValue(draft);
  expect(
    await composer.evaluate((element, original) => element === original, originalComposer),
  ).toBe(true);

  await page.waitForFunction(
    ({ workspace }) => {
      const raw = localStorage.getItem(`shenbi:workspace:${workspace}:layout:workbench`);
      if (!raw) return false;
      const state = JSON.parse(raw) as {
        showAssistantPanel?: boolean;
        auxiliaryPanelLayouts?: Record<string, { mode?: string }>;
      };
      return (
        state.showAssistantPanel === true &&
        state.auxiliaryPanelLayouts?.['locode-ai-agents']?.mode === 'floating'
      );
    },
    { workspace: id },
  );

  await page.reload();
  await expect(page.getByTestId('workspace-canvas')).toBeVisible();
  await expect(page.locator('[data-auxiliary-panel-mode]')).toHaveAttribute(
    'data-auxiliary-panel-mode',
    'floating',
  );
  await expect(page.locator('.locode-agent-panel .composer textarea')).toBeVisible();
});

test('停靠助手达到拖动上限后宽度保持不变，窗口缩小后发送按钮仍在可见面板内', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await openFixture(page, workspaceId('docked-width-boundary'));
  const frame = page.locator('[data-auxiliary-panel-mode="docked"]');
  const handle = frame.locator('[data-auxiliary-panel-docked-resize="true"]');
  const composer = frame.locator('.composer textarea');
  const send = frame.locator('.send-button');
  const draft = '拖动到边界时仍保留此未发送消息';
  await composer.fill(draft);

  await dragBy(page, handle, -1000, 0, { x: 2, y: 100 });
  const limit = await frame.boundingBox();
  if (!limit) throw new Error('Docked frame has no bounds at the drag limit');
  await dragBy(page, handle, -200, 0, { x: 2, y: 100 });
  const afterExtraDrag = await frame.boundingBox();
  if (!afterExtraDrag) throw new Error('Docked frame has no bounds after further dragging');
  expect(afterExtraDrag.x).toBeCloseTo(limit.x, 0);
  expect(afterExtraDrag.width).toBeCloseTo(limit.width, 0);

  const assertSendFits = async () => {
    const [panelBounds, sendBounds, containerBounds] = await Promise.all([
      frame.boundingBox(),
      send.boundingBox(),
      page.locator('[data-shenbi-main-container]').boundingBox(),
    ]);
    if (!panelBounds || !sendBounds || !containerBounds) throw new Error('Missing layout bounds');
    expect(panelBounds.x + panelBounds.width).toBeLessThanOrEqual(
      containerBounds.x + containerBounds.width + 1,
    );
    expect(sendBounds.x + sendBounds.width).toBeLessThanOrEqual(panelBounds.x + panelBounds.width);
    expect(sendBounds.y + sendBounds.height).toBeLessThanOrEqual(
      panelBounds.y + panelBounds.height,
    );
    await expect(send).toBeVisible();
    await expect(composer).toHaveValue(draft);
  };
  await assertSendFits();
  await page.setViewportSize({ width: 960, height: 900 });
  await expect
    .poll(async () => (await frame.boundingBox())?.width ?? Infinity)
    .toBeLessThan(limit.width);
  await assertSendFits();
});

const actionLabels = {
  'zh-CN': ['新建会话', '会话历史', '清空当前会话历史', 'Locode MCP 配置', '打开 Agent 调试'],
  'en-US': [
    'New session',
    'Session history',
    'Clear current session history',
    'Locode MCP Setup',
    'Open Agent debug',
  ],
} as const;

async function assertHeaderActionsFit(frame: Locator): Promise<void> {
  const actions = frame.locator('[data-auxiliary-panel-header-actions]');
  await expect(actions.getByRole('button')).toHaveCount(5);
  const header = actions.locator('..');
  const headerBounds = await header.boundingBox();
  if (!headerBounds) throw new Error('Panel header has no bounds');
  expect(headerBounds.height).toBe(32);
  const buttonBounds = await actions.getByRole('button').evaluateAll((buttons) =>
    buttons.map((button) => {
      const { x, y, width, height } = button.getBoundingClientRect();
      return { x, y, width, height };
    }),
  );
  for (const [index, bounds] of buttonBounds.entries()) {
    expect(bounds.width).toBeGreaterThanOrEqual(24);
    expect(bounds.y).toBeGreaterThanOrEqual(headerBounds.y);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(headerBounds.y + headerBounds.height);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(headerBounds.x + headerBounds.width);
    expect(bounds.y).toBeCloseTo(buttonBounds[0]!.y, 0);
    if (index > 0) {
      const previous = buttonBounds[index - 1]!;
      expect(bounds.x).toBeGreaterThanOrEqual(previous.x + previous.width);
    }
  }
}

async function assertActionTooltips(page: Page, frame: Locator, locale: keyof typeof actionLabels) {
  const actions = frame.locator('[data-auxiliary-panel-header-actions]');
  for (const label of actionLabels[locale]) {
    const button = actions.getByRole('button', { name: label, exact: true });
    await expect(button).toBeVisible();
    await ((await button.isDisabled()) ? button.locator('..') : button).hover();
    const tooltip = page.getByRole('tooltip', { name: label, exact: true });
    await expect(tooltip).toBeVisible();
    const bounds = await tooltip.boundingBox();
    if (!bounds) throw new Error(`Tooltip has no bounds: ${label}`);
    const viewport = page.viewportSize();
    if (!viewport) throw new Error('Viewport size is unavailable');
    expect(bounds.x, `${label} tooltip left edge`).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width, `${label} tooltip right edge`).toBeLessThanOrEqual(
      viewport.width,
    );
  }
  await page.mouse.move(10, 10);
}

test('五个会话操作移入32px标题栏，中英文提示完整，360px浮窗不遮挡且操作不会拖动面板', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openFixture(page, workspaceId('header-actions'));
  const frame = page.locator('[data-auxiliary-panel-mode]');
  const actions = frame.locator('[data-auxiliary-panel-header-actions]');
  await expect(actions.getByRole('button', { name: '新建会话', exact: true })).toBeEnabled();
  await assertHeaderActionsFit(frame);
  await expect(frame.locator('.chat-title-row')).toBeHidden();
  await expect(frame.locator('.chat-header .chat-header-actions')).toHaveCount(0);

  await page.getByRole('button', { name: /弹出AI 智能助手|Pop out AI agents/ }).click();
  await expect(frame).toHaveAttribute('data-auxiliary-panel-mode', 'floating');
  for (const locale of ['zh-CN', 'en-US'] as const) {
    if (locale === 'en-US') {
      await page.getByRole('button', { name: '语言', exact: true }).click();
      await page.getByRole('button', { name: 'English', exact: true }).click();
    }
    await assertActionTooltips(page, frame, locale);
    const beforeOperations = await frame.boundingBox();
    const historyLabel = actionLabels[locale][1];
    const history = actions.getByRole('button', { name: historyLabel, exact: true });
    const menu = frame.getByRole('menu', { name: historyLabel, exact: true });
    await history.click();
    await expect(menu).toBeVisible();
    await history.click();
    await expect(menu).toBeHidden();
    await history.click();
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await actions.getByRole('button', { name: actionLabels[locale][3], exact: true }).click();
    await actions.getByRole('button', { name: actionLabels[locale][4], exact: true }).click();
    const debug = frame.getByRole('dialog', {
      name: locale === 'zh-CN' ? 'Agent 调试' : 'Agent debug',
      exact: true,
    });
    await expect(debug).toBeVisible();
    await debug
      .getByRole('button', {
        name: locale === 'zh-CN' ? '关闭 Agent 调试' : 'Close agent debug',
        exact: true,
      })
      .click();
    await expect(debug).toBeHidden();
    expect(await frame.boundingBox()).toEqual(beforeOperations);
    await assertHeaderActionsFit(frame);
    await page.screenshot({ path: testInfo.outputPath(`assistant-titlebar-420-${locale}.png`) });
  }

  const width420 = await frame.boundingBox();
  if (!width420) throw new Error('Floating panel has no bounds');
  expect(width420.width).toBe(420);
  await dragBy(page, frame.locator('[data-auxiliary-panel-resize="se"]'), -60, 0, { x: 18, y: 18 });
  await expect.poll(async () => (await frame.boundingBox())?.width).toBe(360);
  await assertHeaderActionsFit(frame);
  await assertActionTooltips(page, frame, 'en-US');
  await page.screenshot({ path: testInfo.outputPath('assistant-titlebar-360-en.png') });
});

test('禁用的新建与清空按钮仍显示对应的中英文功能提示', async ({ page }) => {
  await openFixture(page, workspaceId('disabled-header-actions'), false);
  const frame = page.locator('[data-auxiliary-panel-mode]');
  const actions = frame.locator('[data-auxiliary-panel-header-actions]');
  for (const locale of ['zh-CN', 'en-US'] as const) {
    if (locale === 'en-US') {
      await page.getByRole('button', { name: '语言', exact: true }).click();
      await page.getByRole('button', { name: 'English', exact: true }).click();
    }
    for (const label of [actionLabels[locale][0], actionLabels[locale][2]]) {
      const button = actions.getByRole('button', { name: label, exact: true });
      await expect(button).toBeDisabled();
      await button.locator('..').hover();
      await expect(page.getByRole('tooltip', { name: label, exact: true })).toBeVisible();
    }
    await page.mouse.move(10, 10);
  }
});
