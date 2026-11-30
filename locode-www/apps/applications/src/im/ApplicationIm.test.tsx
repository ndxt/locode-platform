import '@testing-library/jest-dom/vitest';
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SocketEvent } from '@shenbi/im';
import type { ApplicationImPlacement } from '@shenbi/im/config';
import ApplicationIm from './ApplicationIm';

let mobile = false;
const mediaListeners = new Set<() => void>();

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  sockets: [] as Array<{
    emit: (event: SocketEvent) => void;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }>,
}));
vi.mock('../../../locode-shell/src/locode/client', () => ({
  getAccessToken: () => 'test-token',
  resolveLocodeApiPrefix: () => '/apis/locode',
  LocodeApiClient: class {
    request = mocks.request;
  },
}));
vi.mock('../../../../packages/im/src/core/stomp-client', () => ({
  StompClient: class {
    listener: ((event: SocketEvent) => void) | undefined;
    constructor() {
      mocks.sockets.push(this);
    }
    emit = (event: SocketEvent) => this.listener?.(event);
    addListener = (listener: (event: SocketEvent) => void) => {
      this.listener = listener;
      return () => {
        this.listener = undefined;
      };
    };
    connect = vi.fn(async () => undefined);
    disconnect = vi.fn();
    markChatRead = vi.fn();
    markGroupRead = vi.fn();
  },
}));
vi.mock('../../../../packages/im/src/pc/Panel', () => ({
  Panel: (props: { activeTarget?: { id: string } }) => {
    const [draft, setDraft] = useState('');
    return (
      <div data-testid="chat-panel">
        {props.activeTarget?.id}
        <input
          aria-label="测试聊天草稿"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
      </div>
    );
  },
}));

beforeEach(() => {
  mobile = false;
  mediaListeners.clear();
  vi.stubEnv('VITE_IM_CONNECTION_ENABLED', undefined);
  mocks.sockets.length = 0;
  mocks.request
    .mockReset()
    .mockImplementation(async (path: string, options?: { query?: Record<string, unknown> }) => {
      if (path === '/sys/org/list/unit') {
        const topUnit = options?.query?.topUnit;
        return {
          objList: [
            {
              unitCode: `${topUnit}-engineering`,
              unitName: '研发部',
              topUnit,
              parentUnit: topUnit,
            },
          ],
        };
      }
      if (path === '/sys/user')
        return {
          objList: [
            { userCode: 'me', userName: '我' },
            { userCode: 'alice', userName: '小李' },
          ],
        };
      if (path === '/im/message/unread/count') return { totalUnreadCount: 101 };
      if (path === '/im/message/conversations')
        return [
          {
            conversationType: 'C',
            targetId: 'alice',
            targetName: '小李',
            unreadCount: 101,
            lastMsgContent: '已有消息',
          },
          { conversationType: 'G', targetId: 'group1', targetName: '业务协作群' },
        ];
      return {};
    });
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn((query: string) => ({
      get matches() {
        return query === '(max-width: 720px)' && mobile;
      },
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: (_: string, listener: () => void) => {
        if (query === '(max-width: 720px)') mediaListeners.add(listener);
      },
      removeEventListener: (_: string, listener: () => void) => mediaListeners.delete(listener),
    })),
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  const getStyle = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => getStyle(element));
});

function pointer(
  target: Element | Window,
  type: string,
  x: number,
  y: number,
  pointerType = 'mouse',
  button = 0,
) {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    button,
  });
  Object.defineProperties(event, {
    pointerId: { value: 1 },
    pointerType: { value: pointerType },
  });
  fireEvent(target, event);
}

function measure(element: HTMLElement, handle = element, anchor = new DOMRect(600, 100, 400, 500)) {
  vi.spyOn(element, 'getBoundingClientRect').mockImplementation(() => {
    const [x = 0, y = 0] = element.style.transform.match(/-?[\d.]+/g)?.map(Number) ?? [];
    return new DOMRect(anchor.x + x, anchor.y + y, anchor.width, anchor.height);
  });
  handle.setPointerCapture = vi.fn();
  handle.hasPointerCapture = () => true;
  handle.releasePointerCapture = vi.fn();
  return element;
}

async function launcherElements() {
  const button = await screen.findByRole('button', { name: /打开聊天/ });
  const container = measure(
    button.closest<HTMLElement>('.application-im-launcher')!,
    button,
    new DOMRect(900, 650, 72, 68),
  );
  return { button, container };
}

async function openDialog(button: HTMLElement) {
  fireEvent.click(button);
  const dialog = await screen.findByRole('dialog');
  const header = dialog.querySelector<HTMLElement>('.ant-modal-header')!;
  await waitFor(() => expect(header.style.cursor).toBe('move'));
  const surface = measure(dialog.querySelector<HTMLElement>('.application-im-drag-surface')!);
  return { surface, header };
}

describe('application IM dragging', () => {
  it('distinguishes clicks from drags and moves the badge container independently', async () => {
    render(<ApplicationIm applicationId="app" topUnit="tenant" currentUserCode="me" />);
    const { button, container } = await launcherElements();
    pointer(button.querySelector('svg')!, 'pointerdown', 920, 680);
    pointer(window, 'pointermove', 720, 480);
    pointer(window, 'pointerup', 720, 480);
    fireEvent.click(button, { detail: 1 });
    expect(container.style.transform).toBe('translate(-200px, -200px)');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(button.style.cursor).toBe('grab');

    pointer(button, 'pointerdown', 720, 480);
    pointer(window, 'pointermove', 722, 481);
    pointer(window, 'pointerup', 722, 481);
    fireEvent.click(button, { detail: 1 });
    const dialog = await screen.findByRole('dialog');
    expect(dialog.querySelector<HTMLElement>('.application-im-drag-surface')!.style.transform).toBe(
      '',
    );
    expect(container.style.transform).toBe('translate(-200px, -200px)');
    expect(container.querySelector('.ant-badge-count')).toHaveTextContent('99+');
  });

  it('keeps independent offsets through close/reopen and host rerenders, then resets for another app', async () => {
    const view = render(
      <ApplicationIm applicationId="app" topUnit="tenant" currentUserCode="me" />,
    );
    const { button, container } = await launcherElements();
    const { surface, header } = await openDialog(button);
    pointer(header, 'pointerdown', 700, 120);
    pointer(window, 'pointermove', 600, 160);
    pointer(window, 'pointerup', 600, 160);
    pointer(header, 'pointerdown', 600, 160);
    pointer(window, 'pointermove', 550, 190);
    pointer(window, 'pointerup', 550, 190);
    expect(surface.style.transform).toBe('translate(-150px, 70px)');
    expect(container.style.transform).toBe('');

    pointer(button, 'pointerdown', 920, 680);
    pointer(window, 'pointermove', 720, 580);
    pointer(window, 'pointerup', 720, 580);
    fireEvent.click(button, { detail: 1 });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(surface.style.transform).toBe('translate(-150px, 70px)');
    view.rerender(<ApplicationIm applicationId="app" topUnit="tenant" currentUserCode="me" />);
    expect(surface.style.transform).toBe('translate(-150px, 70px)');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(button).toHaveFocus();
    const reopened = await openDialog(button);
    expect(reopened.surface.style.transform).toBe('translate(-150px, 70px)');
    expect(container.style.transform).toBe('translate(-200px, -100px)');
    expect(mocks.sockets).toHaveLength(1);

    view.rerender(
      <ApplicationIm applicationId="other-app" topUnit="tenant" currentUserCode="me" />,
    );
    expect(reopened.surface.style.transform).toBe('');
    expect(container.style.transform).toBe('');
    expect(mocks.sockets).toHaveLength(1);
  });

  it('constrains both surfaces and releases capture on cancel, blur, close and unmount', async () => {
    const view = render(
      <ApplicationIm applicationId="app" topUnit="tenant" currentUserCode="me" />,
    );
    const { button, container } = await launcherElements();
    pointer(button, 'pointerdown', 920, 680);
    pointer(window, 'pointermove', -2000, -2000);
    expect(container.getBoundingClientRect().left).toBe(8);
    expect(container.getBoundingClientRect().top).toBe(8);
    pointer(window, 'pointermove', 3000, 3000);
    expect(container.getBoundingClientRect().right).toBe(window.innerWidth - 8);
    expect(container.getBoundingClientRect().bottom).toBe(window.innerHeight - 8);
    pointer(window, 'pointercancel', 3000, 3000);
    expect(button.releasePointerCapture).toHaveBeenCalled();
    // Keyboard clicks must still work after cancellation.
    const { surface, header } = await openDialog(button);
    pointer(header, 'pointerdown', 700, 120);
    pointer(window, 'pointermove', -2000, -2000);
    expect(surface.getBoundingClientRect().left).toBe(8);
    expect(surface.getBoundingClientRect().top).toBe(8);
    fireEvent.blur(window);
    expect(surface.releasePointerCapture).toHaveBeenCalled();
    const stopped = surface.style.transform;
    pointer(window, 'pointermove', 600, 400);
    expect(surface.style.transform).toBe(stopped);
    pointer(header, 'pointerdown', 20, 20);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(surface.releasePointerCapture).toHaveBeenCalledTimes(2);
    pointer(button, 'pointerdown', 940, 680);
    view.unmount();
    expect(button.releasePointerCapture).toHaveBeenCalledTimes(2);
  });

  it('leaves controls, body, touch and secondary buttons alone and clears offsets on mobile', async () => {
    render(<ApplicationIm applicationId="app" topUnit="tenant" currentUserCode="me" />);
    const { button, container } = await launcherElements();
    const { surface, header } = await openDialog(button);
    for (const target of [
      screen.getByRole('button', { name: 'Close' }),
      screen.getByRole('textbox', { name: '搜索联系人或群组' }),
      screen.getByLabelText('聊天目录'),
      screen.getByRole('button', { name: '刷新会话' }),
    ]) {
      pointer(target, 'pointerdown', 700, 120);
      pointer(window, 'pointermove', 550, 180);
      pointer(window, 'pointerup', 550, 180);
    }
    for (const [pointerType, buttonIndex] of [
      ['touch', 0],
      ['mouse', 2],
    ] as const) {
      pointer(header, 'pointerdown', 700, 120, pointerType, buttonIndex);
      pointer(window, 'pointermove', 550, 180, pointerType, buttonIndex);
      pointer(window, 'pointerup', 550, 180, pointerType, buttonIndex);
    }
    expect(surface.style.transform).toBe('');
    expect(surface.setPointerCapture).not.toHaveBeenCalled();
    pointer(header, 'pointerdown', 700, 120);
    pointer(window, 'pointermove', 600, 180);
    pointer(window, 'pointerup', 600, 180);
    pointer(button, 'pointerdown', 920, 680);
    pointer(window, 'pointermove', 720, 580);
    pointer(window, 'pointerup', 720, 580);
    act(() => {
      mobile = true;
      mediaListeners.forEach((listener) => listener());
    });
    expect(surface.style.transform).toBe('');
    expect(container.style.transform).toBe('');
    expect(header.style.cursor).toBe('');
    pointer(header, 'pointerdown', 700, 120);
    pointer(window, 'pointermove', 600, 180);
    pointer(window, 'pointerup', 600, 180);
    expect(surface.style.transform).toBe('');
    act(() => {
      mobile = false;
      mediaListeners.forEach((listener) => listener());
    });
    expect(surface.style.transform).toBe('');
    expect(mocks.sockets).toHaveLength(1);
  });

  it.each([
    { currentUserCode: 'another', topUnit: 'tenant' },
    { currentUserCode: 'me', topUnit: 'other' },
  ])('resets the launcher for a new identity and on remount (%j)', async (identity) => {
    const view = render(
      <ApplicationIm applicationId="app" topUnit="tenant" currentUserCode="me" />,
    );
    const { button, container } = await launcherElements();
    pointer(button, 'pointerdown', 920, 680);
    pointer(window, 'pointermove', 720, 480);
    pointer(window, 'pointerup', 720, 480);
    view.rerender(<ApplicationIm applicationId="app" {...identity} />);
    expect((await launcherElements()).container.style.transform).toBe('');
    expect(mocks.sockets[0]!.disconnect).toHaveBeenCalled();
    view.unmount();
    render(<ApplicationIm applicationId="app" topUnit="tenant" currentUserCode="me" />);
    expect((await launcherElements()).container.style.transform).toBe('');
    expect(container.style.transform).toBe('translate(-200px, -200px)');
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('application IM entry', () => {
  it('keeps the selected draft through a placement change and clears it when switching conversations', async () => {
    const baseRequest = mocks.request.getMockImplementation()!;
    mocks.request.mockImplementation(async (path, options) =>
      path === '/im/message/conversations'
        ? [
            ...(await baseRequest(path, options)),
            { conversationType: 'C', targetId: 'bob', targetName: '小王' },
          ]
        : baseRequest(path, options),
    );
    const view = render(
      <ApplicationIm applicationId="app" topUnit="tenant" currentUserCode="me" />,
    );
    fireEvent.click(await screen.findByRole('button', { name: /打开聊天/ }));
    fireEvent.click(await screen.findByRole('button', { name: '打开与小李的会话' }));
    fireEvent.change(screen.getByRole('textbox', { name: '测试聊天草稿' }), {
      target: { value: '只准备发给小李的草稿' },
    });
    view.rerender(
      <ApplicationIm
        applicationId="app"
        topUnit="tenant"
        currentUserCode="me"
        placement="left-bottom"
      />,
    );
    expect(screen.getByRole('textbox', { name: '测试聊天草稿' })).toHaveValue(
      '只准备发给小李的草稿',
    );
    fireEvent.click(await screen.findByRole('button', { name: '打开与小王的会话' }));
    expect(screen.getByTestId('chat-panel')).toHaveTextContent('bob');
    expect(screen.getByRole('textbox', { name: '测试聊天草稿' })).toHaveValue('');
    fireEvent.change(screen.getByRole('textbox', { name: '测试聊天草稿' }), {
      target: { value: '尚未发送给小王' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /打开聊天/ }));
    expect(await screen.findByTestId('chat-panel')).toHaveTextContent('bob');
    expect(screen.getByRole('textbox', { name: '测试聊天草稿' })).toHaveValue('');
    expect(mocks.sockets).toHaveLength(1);
  });

  it('starts the shared connection and account inbox without a deployment opt-in', async () => {
    render(<ApplicationIm applicationId="app" topUnit="tenant" currentUserCode="me" />);
    await screen.findByRole('button', { name: '打开聊天，101 条未读' });
    expect(mocks.sockets).toHaveLength(1);
    expect(mocks.sockets[0]!.connect).toHaveBeenCalled();
    expect(mocks.request).toHaveBeenCalledWith(
      '/im/message/conversations',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(mocks.request).toHaveBeenCalledWith(
      '/im/message/unread/count',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(mocks.request.mock.calls.some(([path]) => path === '/sys/user')).toBe(false);
  });

  it('moves one entry through all placements without losing the conversation or reconnecting', async () => {
    function Host({ placement }: { placement: ApplicationImPlacement }) {
      const [slot, setSlot] = useState<HTMLElement | null>(null);
      return (
        <>
          <header ref={setSlot} data-testid="im-header" />
          <ApplicationIm
            applicationId="app"
            topUnit="tenant"
            currentUserCode="me"
            placement={placement}
            headerContainer={slot}
          />
        </>
      );
    }
    const view = render(<Host placement="right-bottom" />);
    const { button, container } = await launcherElements();
    pointer(button, 'pointerdown', 920, 680);
    pointer(window, 'pointermove', 720, 480);
    pointer(window, 'pointerup', 720, 480);
    const { surface, header } = await openDialog(button);
    pointer(header, 'pointerdown', 700, 120);
    pointer(window, 'pointermove', 550, 100);
    pointer(window, 'pointerup', 550, 100);
    expect(container.style.transform).toBe('translate(-200px, -200px)');
    fireEvent.click(await screen.findByRole('button', { name: '打开与小李的会话' }));
    expect(await screen.findByTestId('chat-panel')).toHaveTextContent('alice');
    const slot = screen.getByTestId('im-header');
    vi.spyOn(slot, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1024, 56));

    view.rerender(<Host placement="header" />);
    const headerButton = await screen.findByRole('button', { name: /打开聊天/ });
    expect(slot).toContainElement(headerButton);
    expect(screen.getAllByRole('button', { name: /打开聊天/ })).toHaveLength(1);
    expect(document.querySelector('.application-im-launcher')).toBeNull();
    expect(surface.style.transform).toBe('');
    expect(screen.getByTestId('chat-panel')).toHaveTextContent('alice');
    expect(screen.getByRole('dialog').style.getPropertyValue('--im-header-top')).toBe('64px');
    pointer(headerButton, 'pointerdown', 850, 20);
    pointer(window, 'pointermove', 650, 220);
    pointer(window, 'pointerup', 650, 220);
    expect(
      slot.querySelector<HTMLElement>('.application-im-header-launcher')!.style.transform,
    ).toBe('');
    fireEvent.click(headerButton);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(headerButton).toHaveFocus());

    view.rerender(<Host placement="left-bottom" />);
    const leftButton = screen.getByRole('button', { name: /打开聊天/ });
    expect(slot).not.toContainElement(leftButton);
    expect(leftButton.closest('.application-im-launcher')).toHaveAttribute(
      'data-placement',
      'left-bottom',
    );
    expect(leftButton.closest<HTMLElement>('.application-im-launcher')!.style.transform).toBe('');
    fireEvent.click(leftButton);
    expect(await screen.findByTestId('chat-panel')).toHaveTextContent('alice');
    expect(document.querySelector('.application-im-modal--left-bottom')).toBeInTheDocument();
    expect(mocks.sockets).toHaveLength(1);
    expect(mocks.sockets[0]!.disconnect).not.toHaveBeenCalled();
  });

  it('honors an explicit deployment opt-out for a positioned entry', async () => {
    vi.stubEnv('VITE_IM_CONNECTION_ENABLED', 'false');
    render(
      <ApplicationIm
        applicationId="app"
        topUnit="tenant"
        currentUserCode="me"
        placement="left-bottom"
      />,
    );
    expect(await screen.findByRole('button', { name: '打开聊天' })).toBeInTheDocument();
    expect(mocks.sockets).toHaveLength(0);
    expect(mocks.request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '打开聊天' }));
    expect(await screen.findByText('即时通讯连接未启用')).toBeInTheDocument();
    expect(screen.queryByText('重连中')).not.toBeInTheDocument();
    expect(mocks.sockets).toHaveLength(0);
    expect(mocks.request.mock.calls.some(([path]) => path === '/im/message/conversations')).toBe(
      false,
    );
  });

  it('shows 99+, opens account chats, and keeps the connection when closing', async () => {
    const view = render(
      <ApplicationIm applicationId="app" topUnit="tenant" currentUserCode="me" />,
    );
    const launcher = await screen.findByRole('button', { name: '打开聊天，101 条未读' });
    expect(screen.getByText('99+')).toBeInTheDocument();
    expect(mocks.request.mock.calls.some(([path]) => path === '/sys/user')).toBe(false);
    fireEvent.click(launcher);
    await screen.findByRole('dialog', { name: /IM 即时通讯/ });
    expect(screen.getByRole('button', { name: '消息' })).toHaveAttribute('aria-pressed', 'true');
    const privateChat = await screen.findByRole('button', { name: '打开与小李的会话' });
    expect(privateChat).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(privateChat);
    expect(await screen.findByTestId('chat-panel')).toHaveTextContent('alice');
    fireEvent.click(screen.getByRole('button', { name: '返回会话列表' }));
    expect(await screen.findAllByRole('button', { name: '打开与业务协作群的会话' })).toHaveLength(
      1,
    );
    expect(
      mocks.request.mock.calls.some(([path]) => /application|\/app\/|project|developer/.test(path)),
    ).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(mocks.sockets).toHaveLength(1);
    expect(mocks.sockets[0]!.disconnect).not.toHaveBeenCalled();
    const signal = mocks.request.mock.calls[0]![1].signal as AbortSignal;
    view.unmount();
    expect(signal.aborted).toBe(true);
    expect(mocks.sockets[0]!.disconnect).toHaveBeenCalledTimes(1);
  });

  it.each([
    { msgType: 'C', groupId: undefined, targetId: 'alice' },
    { msgType: 'G', groupId: 'project-work-group', targetId: 'project-work-group' },
  ])('opens a $msgType notification target in Messages', async ({ msgType, groupId, targetId }) => {
    render(<ApplicationIm applicationId="app" topUnit="tenant" currentUserCode="me" />);
    await screen.findByRole('button', { name: '打开聊天，101 条未读' });
    act(() =>
      mocks.sockets[0]!.emit({
        type: 'message',
        payload: {
          msgType,
          groupId,
          msgId: 'new',
          sender: 'alice',
          receiver: 'me',
          senderName: '小李',
          content: '点击此消息打开聊天',
        },
      }),
    );
    const toast = await screen.findByText('点击此消息打开聊天');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(toast);
    expect(await screen.findByTestId('chat-panel')).toHaveTextContent(targetId);
    const rail = screen.getByRole('navigation', { name: '聊天目录' });
    expect(within(rail).getByRole('button', { name: '消息' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(rail).queryByRole('button', { name: '工作组' })).not.toBeInTheDocument();
  });

  it('does not toast while the document is hidden', async () => {
    render(<ApplicationIm applicationId="app" topUnit="tenant" currentUserCode="me" />);
    await screen.findByRole('button', { name: '打开聊天，101 条未读' });
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    act(() =>
      mocks.sockets[0]!.emit({
        type: 'message',
        payload: {
          msgType: 'C',
          msgId: 'hidden',
          sender: 'alice',
          receiver: 'me',
          content: '后台消息',
        },
      }),
    );
    expect(screen.queryByText('后台消息')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '打开聊天，102 条未读' })).toBeInTheDocument();
  });

  it('keeps cross-tenant work-group history available without loading or showing the work-group directory', async () => {
    const baseRequest = mocks.request.getMockImplementation()!;
    mocks.request.mockImplementation(async (path, options) =>
      path === '/im/message/conversations'
        ? [
            ...(await baseRequest(path, options)),
            { conversationType: 'G', targetId: 'work-outside-app', targetName: '其他租户工作组' },
          ]
        : baseRequest(path, options),
    );
    render(<ApplicationIm applicationId="app" topUnit="tenant" currentUserCode="me" />);
    fireEvent.click(await screen.findByRole('button', { name: /打开聊天/ }));
    const rail = await screen.findByRole('navigation', { name: '聊天目录' });
    expect(within(rail).getAllByRole('button')).toHaveLength(2);
    expect(within(rail).queryByRole('button', { name: '工作组' })).not.toBeInTheDocument();
    expect(within(rail).queryByRole('button', { name: '通讯录' })).not.toBeInTheDocument();
    expect(within(rail).queryByRole('button', { name: '群聊' })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: '打开与其他租户工作组的会话' }));
    expect(screen.getByTestId('chat-panel')).toHaveTextContent('work-outside-app');
    const accountQuery = mocks.request.mock.calls.find(
      ([path]) => path === '/im/message/conversations',
    )?.[1]?.query;
    expect(accountQuery).not.toHaveProperty('topUnit');
    expect(accountQuery).not.toHaveProperty('applicationId');
    fireEvent.click(within(rail).getByRole('button', { name: '组织/机构' }));
    expect(await screen.findByText('研发部', { exact: true })).toBeInTheDocument();
    expect(mocks.request.mock.calls.filter(([path]) => path === '/im/group/my')).toHaveLength(0);
  });

  it('loads older account conversations and includes them in message search', async () => {
    const baseRequest = mocks.request.getMockImplementation()!;
    const history = Array.from({ length: 51 }, (_, index) => ({
      conversationType: 'C',
      targetId: `contact-${index}`,
      targetName: `历史联系人${index}`,
      lastMsgContent: `历史消息${index}`,
    }));
    mocks.request.mockImplementation(async (path, options) =>
      path === '/im/message/conversations'
        ? history.slice((options.query.currentPage - 1) * 50, options.query.currentPage * 50)
        : baseRequest(path, options),
    );
    render(<ApplicationIm applicationId="app" topUnit="tenant" currentUserCode="me" />);
    fireEvent.click(await screen.findByRole('button', { name: /打开聊天/ }));
    expect(
      await screen.findByRole('button', { name: '打开与历史联系人49的会话' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^打开与历史联系人/ })).toHaveLength(50);
    expect(
      screen.queryByRole('button', { name: '打开与历史联系人50的会话' }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '加载更多会话' }));
    expect(
      await screen.findByRole('button', { name: '打开与历史联系人50的会话' }),
    ).toBeInTheDocument();
    expect(mocks.request).toHaveBeenCalledWith(
      '/im/message/conversations',
      expect.objectContaining({ query: { currentPage: 2, pageSize: 50 } }),
    );
    fireEvent.change(screen.getByRole('textbox', { name: '搜索联系人或群组' }), {
      target: { value: 'contact-50' },
    });
    expect(screen.getAllByRole('button', { name: /^打开与历史联系人/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: '打开与历史联系人50的会话' }));
    expect(screen.getByTestId('chat-panel')).toHaveTextContent('contact-50');
  });

  it('keeps tenant organization contacts usable when account conversations fail to load', async () => {
    const baseRequest = mocks.request.getMockImplementation()!;
    mocks.request.mockImplementation((path, options) =>
      path === '/im/message/conversations'
        ? Promise.reject(new Error('账号会话加载失败'))
        : baseRequest(path, options),
    );
    render(<ApplicationIm applicationId="app" topUnit="tenant" currentUserCode="me" />);
    fireEvent.click(await screen.findByRole('button', { name: /打开聊天/ }));
    expect(await screen.findByText('账号会话加载失败')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '组织/机构' }));
    fireEvent.click(await screen.findByText('研发部', { exact: true }));
    fireEvent.click(await screen.findByRole('button', { name: '打开与小李的会话' }));
    await waitFor(() => expect(screen.getByTestId('chat-panel')).toHaveTextContent('alice'));
  });

  it('aborts an old tenant directory and clears its target before showing the next identity', async () => {
    let finishOldDirectory!: (value: unknown) => void;
    const baseRequest = mocks.request.getMockImplementation()!;
    mocks.request.mockImplementation((path, options) =>
      path === '/sys/org/list/unit' && options.query.topUnit === 'tenant'
        ? new Promise((resolve) => {
            finishOldDirectory = resolve;
          })
        : baseRequest(path, options),
    );
    const view = render(
      <ApplicationIm applicationId="app" topUnit="tenant" currentUserCode="me" />,
    );
    fireEvent.click(await screen.findByRole('button', { name: /打开聊天/ }));
    fireEvent.click(await screen.findByRole('button', { name: '打开与小李的会话' }));
    await screen.findByTestId('chat-panel');
    fireEvent.click(screen.getByRole('button', { name: '组织/机构' }));
    await waitFor(() => expect(finishOldDirectory).toBeTypeOf('function'));
    const oldSignal = mocks.request.mock.calls.find(([path]) => path === '/sys/org/list/unit')![1]
      .signal as AbortSignal;
    view.rerender(
      <ApplicationIm applicationId="app" topUnit="new-tenant" currentUserCode="other" />,
    );
    expect(oldSignal.aborted).toBe(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: /打开聊天/ }));
    fireEvent.click(screen.getByRole('button', { name: '组织/机构' }));
    await screen.findByText('研发部', { exact: true });
    await act(async () =>
      finishOldDirectory({
        objList: [
          { unitCode: 'old', unitName: '旧租户机构', topUnit: 'tenant', parentUnit: 'tenant' },
        ],
      }),
    );
    expect(screen.queryByText('旧租户机构', { exact: true })).not.toBeInTheDocument();
    expect(screen.getByTestId('chat-panel')).not.toHaveTextContent('alice');
    expect(mocks.sockets[0]!.disconnect).toHaveBeenCalledTimes(1);
  });
});
