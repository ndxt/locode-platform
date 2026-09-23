import { expect, test, type Locator, type Page } from '@playwright/test';

// Exercise the actual host, Ant Modal, ChatPanel and STOMP client. Only the
// backend transports are replaced, so this fixture never sends real messages.
async function mockImBackend(page: Page) {
  const sent: Array<Record<string, unknown>> = [];
  const uploads: string[] = [];
  let connections = 0;
  let unread = 101;
  let sequence = 0;
  let deliverFrame: ((body: Record<string, unknown>) => void) | undefined;
  const group = { groupId: 'group1', groupName: '业务协作群', groupType: 'G' };
  await page.route('**/apis/locode/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/apis/locode', '');
    let data: unknown = {};
    if (path === '/ws/info')
      data = { websocket: true, cookie_needed: false, origins: ['*:*'], entropy: 1 };
    else if (path === '/sys/user')
      data = [
        { userCode: 'alice', userName: '小李' },
        { userCode: 'me', userName: '我' },
      ];
    else if (path === '/im/group/my')
      data = url.searchParams.get('groupType') === 'G' ? [group] : [];
    else if (path === '/im/group/group1') data = group;
    else if (path === '/im/group/group1/members')
      data = [
        { userCode: 'alice', userName: '小李' },
        { userCode: 'me', userName: '我' },
      ];
    else if (path === '/im/message/unread/count') data = { totalUnreadCount: unread };
    else if (path === '/im/message/conversations')
      data = [
        {
          conversationType: 'C',
          targetId: 'alice',
          targetName: '小李',
          unreadCount: unread,
          lastMsgContent: '之前的单聊消息',
        },
        {
          conversationType: 'G',
          targetId: 'group1',
          targetName: '业务协作群',
          unreadCount: 0,
          lastMsgContent: '之前的群聊消息',
        },
      ];
    else if (path.endsWith('/read')) unread = 0;
    else if (path === '/im/message/chat')
      data = [
        {
          msgId: 'history-c',
          msgType: 'C',
          sender: 'alice',
          receiver: 'me',
          content: '之前的单聊消息',
        },
      ];
    else if (path === '/im/message/group/group1')
      data = [
        {
          msgId: 'history-g',
          msgType: 'G',
          sender: 'alice',
          groupId: 'group1',
          content: '之前的群聊消息',
        },
      ];
    else if (path === '/file/upload/whole') {
      const name = url.searchParams.get('fileName')!;
      uploads.push(name);
      data = { fileId: `file-${uploads.length}`, fileName: name, url: `/e2e-upload/${name}` };
    } else throw new Error(`Unexpected IM request: ${path}`);
    await route.fulfill({ json: data });
  });
  await page.route('**/e2e-upload/**', (route) => route.fulfill({ body: 'test attachment' }));
  await page.routeWebSocket('**/ws/*/*/websocket*', (socket) => {
    connections += 1;
    const subscriptions = new Map<string, string>();
    const sendFrame = (frame: string) => socket.send(`a${JSON.stringify([frame])}`);
    deliverFrame = (body) => {
      const id = subscriptions.get('/user/queue/messages');
      if (id)
        sendFrame(
          `MESSAGE\nsubscription:${id}\nmessage-id:${++sequence}\n\n${JSON.stringify(body)}\0`,
        );
    };
    socket.onMessage((raw) => {
      const frames = JSON.parse(String(raw)) as string[];
      for (const frame of frames) {
        const [head, content = ''] = frame.split('\n\n');
        const [command, ...lines] = head!.split('\n');
        const headers = Object.fromEntries(
          lines.map((line) => {
            const colon = line.indexOf(':');
            return [line.slice(0, colon), line.slice(colon + 1)];
          }),
        );
        if (command === 'CONNECT') sendFrame('CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0');
        if (command === 'SUBSCRIBE') subscriptions.set(headers.destination!, headers.id!);
        if (command === 'SEND' && /^\/im\/chat\/(send|group)\//.test(headers.destination!)) {
          const body = JSON.parse(content.replace(/\0$/, '')) as Record<string, unknown>;
          sent.push(body);
          deliverFrame?.({ ...body, sender: 'me', msgId: `sent-${sent.length}` });
        }
        if (command === 'DISCONNECT' && headers.receipt)
          sendFrame(`RECEIPT\nreceipt-id:${headers.receipt}\n\n\0`);
      }
    });
    socket.send('o');
  });
  return {
    sent,
    uploads,
    get connections() {
      return connections;
    },
    deliver(body: Record<string, unknown>) {
      unread += 1;
      deliverFrame?.({
        sender: 'alice',
        senderName: '小李',
        msgId: `incoming-${++sequence}`,
        ...body,
      });
    },
  };
}

const launcher = (page: Page) => page.getByRole('button', { name: /打开聊天/ });
const surface = (page: Page) => page.locator('.application-im-drag-surface');
const header = (page: Page) => surface(page).locator('.ant-modal-header');
const bounds = async (element: Locator) => (await element.boundingBox())!;
async function drag(page: Page, handle: Locator, dx: number, dy: number) {
  const box = await bounds(handle);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 12 });
  await page.mouse.up();
}
async function open(page: Page) {
  await launcher(page).click();
  await expect(header(page)).toHaveCSS('cursor', 'move');
  await expect(page.getByText('已连接', { exact: true })).toBeVisible();
}
async function insideViewport(page: Page, element: Locator) {
  await expect
    .poll(async () => {
      const box = await bounds(element);
      const viewport = page.viewportSize()!;
      return (
        box.x >= 7.5 &&
        box.y >= 7.5 &&
        box.x + box.width <= viewport.width - 7.5 &&
        box.y + box.height <= viewport.height - 7.5
      );
    })
    .toBe(true);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
});

test('button/badge and window drag independently, retain positions across pages and reset on reload', async ({
  page,
}, testInfo) => {
  const backend = await mockImBackend(page);
  await page.goto('/e2e/fixtures/application-im.html');
  await expect(launcher(page)).toHaveAccessibleName('打开聊天，101 条未读');
  const original = await bounds(launcher(page));
  const badge = page.locator('.application-im-launcher .ant-badge-count');
  await expect.poll(async () => (await bounds(badge)).height).toBe(20);
  const originalBadge = await bounds(badge);
  const ai = await bounds(page.getByRole('button', { name: '打开 AI 助手' }));
  expect(ai.y + ai.height).toBeLessThan(original.y);
  await drag(page, launcher(page), -150, -80);
  expect(await bounds(launcher(page))).toEqual({
    ...original,
    x: original.x - 150,
    y: original.y - 80,
  });
  expect(await bounds(badge)).toEqual({
    ...originalBadge,
    x: originalBadge.x - 150,
    y: originalBadge.y - 80,
  });
  await expect(surface(page)).toHaveCount(0);
  await open(page);
  const originalWindow = await bounds(surface(page));
  const movedButton = await bounds(launcher(page));
  await drag(page, header(page), -200, -40);
  await drag(page, header(page), -80, 20);
  const movedWindow = await bounds(surface(page));
  expect(movedWindow.x).toBeCloseTo(originalWindow.x - 280, 0);
  expect(movedWindow.y).toBeCloseTo(originalWindow.y - 20, 0);
  expect(await bounds(launcher(page))).toEqual(movedButton);
  await page.getByRole('button', { name: '业务操作 0' }).click();
  await expect(page.getByRole('button', { name: '业务操作 1' })).toBeVisible();
  await page.getByRole('button', { name: '切换业务页面' }).click();
  expect(await bounds(surface(page))).toEqual(movedWindow);
  await page.getByRole('button', { name: /close|关闭/i }).click();
  await expect(surface(page)).toHaveCount(0);
  await expect(launcher(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(header(page)).toHaveCSS('cursor', 'move');
  await expect(page.getByRole('dialog')).toHaveCSS('outline-style', 'none');
  await expect(surface(page)).toHaveCSS('outline-style', 'solid');
  expect(await bounds(surface(page))).toEqual(movedWindow);
  expect(await bounds(launcher(page))).toEqual(movedButton);
  expect(backend.connections).toBe(1);
  await page.screenshot({ path: testInfo.outputPath('im-independent-drag.png') });
  await page.reload();
  await expect(launcher(page)).toBeVisible();
  expect(await bounds(launcher(page))).toEqual(original);
  await open(page);
  expect(await bounds(surface(page))).toEqual(originalWindow);
});

test('small movements click, drags do not toggle, and all edges include the badge', async ({
  page,
}) => {
  await mockImBackend(page);
  await page.goto('/e2e/fixtures/application-im.html');
  await expect(launcher(page)).toBeVisible();
  await drag(page, launcher(page), -2, -1);
  await expect(header(page)).toHaveCSS('cursor', 'move');
  const originalWindow = await bounds(surface(page));
  await drag(page, launcher(page), -2400, -1800);
  await insideViewport(page, page.locator('.application-im-launcher'));
  await insideViewport(page, page.locator('.application-im-launcher .ant-badge-count'));
  expect(await bounds(surface(page))).toEqual(originalWindow);
  await drag(page, launcher(page), 2400, 1800);
  await insideViewport(page, page.locator('.application-im-launcher .ant-badge-count'));
  await launcher(page).focus();
  await page.keyboard.press('Space');
  await expect(surface(page)).toHaveCount(0);
});

test('window stays reachable in short viewports and mobile resets offsets without reconnecting', async ({
  page,
}, testInfo) => {
  const backend = await mockImBackend(page);
  await page.goto('/e2e/fixtures/application-im.html');
  await open(page);
  await drag(page, header(page), -2400, -1800);
  await insideViewport(page, surface(page));
  await drag(page, header(page), 2400, 1800);
  await page.setViewportSize({ width: 820, height: 320 });
  await insideViewport(page, surface(page));
  await expect(page.getByRole('button', { name: /close|关闭/i })).toBeInViewport();
  await page.setViewportSize({ width: 390, height: 740 });
  await expect(surface(page)).toHaveCSS('transform', 'none');
  await expect(launcher(page)).toBeHidden();
  await expect.poll(async () => Math.round((await bounds(surface(page))).height)).toBe(740);
  await page.getByRole('button', { name: '打开小李的会话' }).click();
  await expect(page.getByPlaceholder('输入消息')).toBeInViewport();
  await page.getByPlaceholder('输入消息').fill('手机输入');
  await page.setViewportSize({ width: 390, height: 420 });
  await expect(page.getByPlaceholder('输入消息')).toBeInViewport();
  await page.getByRole('button', { name: '返回会话列表' }).click();
  await expect(page.getByRole('button', { name: '打开业务协作群的会话' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('im-mobile-list.png') });
  await page.setViewportSize({ width: 1360, height: 900 });
  await expect(header(page)).toHaveCSS('cursor', 'move');
  await expect(surface(page)).toHaveCSS('transform', 'none');
  expect(backend.connections).toBe(1);
});

test('dragged window supports private/group messages, file drop, controls and notification navigation', async ({
  page,
}) => {
  const backend = await mockImBackend(page);
  await page.goto('/e2e/fixtures/application-im.html');
  await open(page);
  await drag(page, header(page), -200, -40);
  const moved = await bounds(surface(page));
  await page.getByRole('button', { name: '打开小李的会话' }).click();
  const input = page.getByPlaceholder('输入消息');
  await expect(input).toBeVisible();
  await drag(page, input, 50, 0);
  expect(await bounds(surface(page))).toEqual(moved);
  await input.fill('拖动后的单聊');
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await expect.poll(() => backend.sent.some((body) => body.content === '拖动后的单聊')).toBe(true);
  await page.getByText('我的群聊', { exact: true }).click();
  await page.getByRole('button', { name: '打开业务协作群的会话' }).click();
  await expect(
    page.locator('.chat-panel').getByText('之前的群聊消息', { exact: true }),
  ).toBeVisible();
  await input.fill('拖动后的群聊');
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await expect
    .poll(() =>
      backend.sent.some((body) => body.groupId === 'group1' && body.content === '拖动后的群聊'),
    )
    .toBe(true);
  const transfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(['attachment'], '拖动回归.txt', { type: 'text/plain' }));
    return data;
  });
  await page.locator('.chat-panel__chat').dispatchEvent('drop', { dataTransfer: transfer });
  await expect.poll(() => backend.uploads).toEqual(['拖动回归.txt']);
  await expect.poll(() => backend.sent.some((body) => body.contentType === 'file')).toBe(true);
  expect(await bounds(surface(page))).toEqual(moved);
  await page.getByRole('button', { name: /close|关闭/i }).click();
  await expect(surface(page)).toHaveCount(0);
  backend.deliver({ msgType: 'G', groupId: 'group1', content: '新的群聊提醒' });
  await page.getByText('新的群聊提醒', { exact: true }).click();
  await expect(header(page)).toHaveCSS('cursor', 'move');
  await expect(
    page.locator('.chat-panel').getByText('新的群聊提醒', { exact: true }),
  ).toBeVisible();
  expect(await bounds(surface(page))).toEqual(moved);
  expect(backend.connections).toBe(1);
  await transfer.dispose();
});

test('application/identity changes and remount reset positions', async ({ page }) => {
  const backend = await mockImBackend(page);
  await page.goto('/e2e/fixtures/application-im.html');
  await expect(launcher(page)).toBeVisible();
  const original = await bounds(launcher(page));
  for (const label of ['切换应用', '切换账号', '切换租户']) {
    await drag(page, launcher(page), -100, -80);
    await page.getByRole('button', { name: label, exact: true }).click();
    await expect.poll(() => bounds(launcher(page))).toEqual(original);
  }
  await expect.poll(() => backend.connections).toBe(3);
  await drag(page, launcher(page), -100, -80);
  await page.getByRole('button', { name: '切换 IM 挂载' }).click();
  await expect(launcher(page)).toHaveCount(0);
  await page.getByRole('button', { name: '切换 IM 挂载' }).click();
  expect(await bounds(launcher(page))).toEqual(original);
});
