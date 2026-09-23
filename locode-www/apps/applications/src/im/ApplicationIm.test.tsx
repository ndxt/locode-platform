import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SocketEvent } from '@shenbi/im';
import ApplicationIm from './ApplicationIm';

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  sockets: [] as Array<{
    emit: (event: SocketEvent) => void;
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
vi.mock('@shenbi/im/panel', () => ({
  Panel: (props: { activeTarget: { id: string }; allowGroupManagement: boolean }) => (
    <div data-testid="chat-panel" data-management={String(props.allowGroupManagement)}>
      {props.activeTarget.id}
    </div>
  ),
}));

beforeEach(() => {
  mocks.sockets.length = 0;
  mocks.request.mockReset().mockImplementation(async (path: string) => {
    if (path === '/sys/user')
      return {
        objList: [
          { userCode: 'me', userName: '我' },
          { userCode: 'alice', userName: '小李' },
        ],
      };
    if (path === '/im/group/my') return [{ groupId: 'group1', groupName: '业务协作群' }];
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
      ];
    return {};
  });
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn(() => ({
      matches: false,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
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
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('application IM entry', () => {
  it('shows 99+, loads tenant contacts/joined groups on demand, and keeps the connection when closing', async () => {
    const view = render(
      <ApplicationIm applicationId="app" topUnit="tenant" currentUserCode="me" />,
    );
    const launcher = await screen.findByRole('button', { name: '打开聊天，101 条未读' });
    expect(screen.getByText('99+')).toBeInTheDocument();
    expect(mocks.request.mock.calls.some(([path]) => path === '/sys/user')).toBe(false);
    fireEvent.click(launcher);
    await screen.findByRole('dialog');
    await waitFor(() =>
      expect(mocks.request).toHaveBeenCalledWith(
        '/sys/user',
        expect.objectContaining({ query: { topUnit: 'tenant', pageSize: -1 } }),
      ),
    );
    fireEvent.click(screen.getByText('通讯录'));
    fireEvent.click(await screen.findByRole('button', { name: '打开小李的会话' }));
    expect(await screen.findByTestId('chat-panel')).toHaveTextContent('alice');
    expect(screen.getByTestId('chat-panel')).toHaveAttribute('data-management', 'false');
    fireEvent.click(screen.getByRole('button', { name: '返回会话列表' }));
    fireEvent.click(screen.getByText('我的群聊'));
    expect(await screen.findAllByRole('button', { name: '打开业务协作群的会话' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(mocks.sockets).toHaveLength(1);
    expect(mocks.sockets[0]!.disconnect).not.toHaveBeenCalled();
    const signal = mocks.request.mock.calls[0]![1].signal as AbortSignal;
    view.unmount();
    expect(signal.aborted).toBe(true);
    expect(mocks.sockets[0]!.disconnect).toHaveBeenCalledTimes(1);
  });

  it('notifies without opening the window, and clicking the notification selects the conversation', async () => {
    render(<ApplicationIm applicationId="app" topUnit="tenant" currentUserCode="me" />);
    await screen.findByRole('button', { name: '打开聊天，101 条未读' });
    act(() =>
      mocks.sockets[0]!.emit({
        type: 'message',
        payload: {
          msgType: 'C',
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
    expect(await screen.findByTestId('chat-panel')).toHaveTextContent('alice');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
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
});
