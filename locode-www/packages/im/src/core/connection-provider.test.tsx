import React, { StrictMode } from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConnectionProvider, useConnection } from './connection-provider';
import type { BackendRequest, ConnectionContextValue, Message, SocketEvent } from '../types';

const sockets = vi.hoisted(
  () =>
    [] as Array<{
      emit: (event: SocketEvent) => void;
      disconnect: ReturnType<typeof vi.fn>;
      sendPrivateMessage: ReturnType<typeof vi.fn>;
    }>,
);
vi.mock('./stomp-client', () => ({
  StompClient: class {
    listener: ((event: SocketEvent) => void) | undefined;
    constructor() {
      sockets.push(this);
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
    sendPrivateMessage = vi.fn(() => true);
    sendGroupMessage = vi.fn(() => true);
    markChatRead = vi.fn(() => true);
    markGroupRead = vi.fn(() => true);
  },
}));

let connection: ConnectionContextValue;
function Probe() {
  connection = useConnection();
  return <span>{connection.totalUnread}</span>;
}

const message: Message = {
  msgId: 'm1',
  msgType: 'C',
  sender: 'alice',
  receiver: 'me',
  content: 'hello',
  sendTime: '2026-09-22T10:00:00Z',
};
const request = vi.fn<BackendRequest>();
let serverUnread = 0;

beforeEach(() => {
  vi.stubEnv('VITE_IM_CONNECTION_ENABLED', undefined);
  sockets.length = 0;
  serverUnread = 0;
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  request.mockReset().mockImplementation(async <T,>(path: string) => {
    if (path.endsWith('/unread/count')) return { totalUnreadCount: serverUnread } as T;
    if (path.endsWith('/conversations'))
      return [{ conversationType: 'C', targetId: 'alice', unreadCount: serverUnread }] as T;
    if (path.endsWith('/read')) serverUnread = 0;
    return undefined as T;
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function session(user = 'me', enabled = true) {
  return (
    <ConnectionProvider
      request={request}
      currentUserCode={user}
      resetKey={`${user}:tenant`}
      enabled={enabled}
    >
      <Probe />
    </ConnectionProvider>
  );
}
async function mount() {
  const view = render(session());
  await waitFor(() => expect(connection.conversations).toHaveLength(1));
  return view;
}

describe('IM session', () => {
  it('connects and loads the inbox by default when the deployment switch is absent', async () => {
    serverUnread = 2;
    await mount();
    expect(connection.enabled).toBe(true);
    expect(sockets).toHaveLength(1);
    expect(connection.totalUnread).toBe(2);
    expect(request.mock.calls.some(([path]) => path.endsWith('/unread/count'))).toBe(true);
    act(() => sockets[0]!.emit({ type: 'connected' }));
    expect(connection.connected).toBe(true);
    let sent = false;
    act(() => {
      sent = connection.sendPrivateMessage('alice', 'reply');
    });
    expect(sent).toBe(true);
    expect(sockets[0]!.sendPrivateMessage).toHaveBeenCalled();
  });

  it('does not open a connection or load the inbox when the deployment explicitly disables IM', async () => {
    vi.stubEnv('VITE_IM_CONNECTION_ENABLED', 'false');
    render(session());
    expect(connection.enabled).toBe(false);
    expect(sockets).toHaveLength(0);
    await act(async () => connection.refreshConversations());
    act(() => window.dispatchEvent(new Event('focus')));
    expect(request).not.toHaveBeenCalled();
    expect(connection.sendPrivateMessage('alice', 'reply')).toBe(false);
  });

  it('disconnects and clears the session when the global switch is turned off', async () => {
    const view = await mount();
    const socket = sockets[0]!;
    vi.stubEnv('VITE_IM_CONNECTION_ENABLED', 'false');
    view.rerender(session());
    expect(socket.disconnect).toHaveBeenCalledTimes(1);
    expect(sockets).toHaveLength(1);
    expect(connection.enabled).toBe(false);
    expect(connection.conversations).toHaveLength(0);
    request.mockClear();
    act(() => window.dispatchEvent(new Event('focus')));
    await act(async () => connection.refreshConversations());
    expect(request).not.toHaveBeenCalled();
  });

  it.each([undefined, 'true'])(
    'keeps a host-disabled session offline with deployment value %s',
    async (value) => {
      vi.stubEnv('VITE_IM_CONNECTION_ENABLED', value);
      render(session('me', false));
      expect(connection.enabled).toBe(false);
      expect(sockets).toHaveLength(0);
      await act(async () => connection.refreshConversations());
      expect(request).not.toHaveBeenCalled();
    },
  );

  it('hydrates history without unread increments and deduplicates both message and client IDs', async () => {
    const notify = vi.fn();
    render(
      <ConnectionProvider request={request} currentUserCode="me" onIncomingMessage={notify}>
        <Probe />
      </ConnectionProvider>,
    );
    await waitFor(() => expect(connection.conversations).toHaveLength(1));
    act(() => connection.mergeMessages([message]));
    expect(connection.totalUnread).toBe(0);
    act(() => sockets[0]!.emit({ type: 'message', payload: message }));
    expect(notify).not.toHaveBeenCalled();
    const next = { ...message, msgId: 'm2', extraParams: '{"clientMsgId":"client2"}' };
    serverUnread = 1;
    act(() => {
      sockets[0]!.emit({ type: 'message', payload: next });
      sockets[0]!.emit({ type: 'message', payload: { ...next, extraParams: undefined } });
      sockets[0]!.emit({ type: 'receipt', payload: next });
    });
    expect(connection.messages).toHaveLength(2);
    expect(connection.totalUnread).toBe(1);
    expect(notify).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(
        request.mock.calls.filter(([path]) => path.endsWith('/unread/count')).length,
      ).toBeGreaterThan(1),
    );
    expect(connection.totalUnread).toBe(1);
  });

  it('keeps unread while hidden, marks read on return, and suppresses notifications in the visible active chat', async () => {
    const notify = vi.fn();
    render(
      <ConnectionProvider request={request} currentUserCode="me" onIncomingMessage={notify}>
        <Probe />
      </ConnectionProvider>,
    );
    await waitFor(() => expect(connection.conversations).toHaveLength(1));
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    act(() => connection.setActiveConversation('C:alice'));
    request.mockClear();
    serverUnread = 1;
    act(() => sockets[0]!.emit({ type: 'message', payload: message }));
    expect(connection.totalUnread).toBe(1);
    expect(request.mock.calls.some(([path]) => path.endsWith('/read'))).toBe(false);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    await waitFor(() => expect(connection.totalUnread).toBe(0));
    notify.mockClear();
    act(() => sockets[0]!.emit({ type: 'message', payload: { ...message, msgId: 'visible' } }));
    expect(notify).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(request.mock.calls.some(([path]) => path.endsWith('/read'))).toBe(true),
    );
    act(() => connection.setActiveConversation(undefined));
    serverUnread = 1;
    act(() => sockets[0]!.emit({ type: 'message', payload: { ...message, msgId: 'closed' } }));
    expect(connection.totalUnread).toBe(1);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('does not clear existing unread when the user sends a message', async () => {
    serverUnread = 3;
    await mount();
    act(() => {
      connection.sendPrivateMessage('alice', 'reply');
    });
    expect(connection.totalUnread).toBe(3);
    expect(connection.conversations[0]?.unreadCount).toBe(3);
    const pending = connection.messages[0]!;
    act(() =>
      sockets[0]!.emit({
        type: 'receipt',
        payload: {
          msgType: 'R',
          msgId: 'ack',
          sender: 'me',
          receiver: 'alice',
          extraParams: pending.extraParams,
        },
      }),
    );
    expect(connection.messages).toHaveLength(1);
    expect(connection.messages[0]).toMatchObject({ msgType: 'C', msgId: 'ack', pending: false });
  });

  it('settles correlated rejections and receipts independently and cancels their timeouts', async () => {
    await mount();
    vi.useFakeTimers();
    const socket = sockets[0]!;
    act(() => {
      connection.sendGroupMessage('project', 'rejected');
      connection.sendGroupMessage('project', 'accepted');
    });
    const [first, second] = connection.messages;
    const rejection: Message = {
      msgType: 'E',
      groupId: 'project',
      content: '您不是该群成员，无法发送消息',
      extraParams: first!.extraParams,
    };
    act(() =>
      socket.emit({ type: 'error', payload: { ...rejection, groupId: 'another-project' } }),
    );
    expect(connection.error).toBeUndefined();
    expect(connection.messages.every((row) => row.pending)).toBe(true);
    act(() => socket.emit({ type: 'error', payload: rejection }));
    expect(connection.error).toBe(rejection.content);
    expect(connection.messages.find((row) => row.content === 'rejected')).toMatchObject({
      pending: false,
      failed: true,
    });
    expect(connection.messages.find((row) => row.content === 'accepted')?.pending).toBe(true);

    act(() =>
      socket.emit({
        type: 'receipt',
        payload: {
          msgType: 'R',
          msgId: 'saved',
          sender: 'me',
          groupId: 'project',
          extraParams: second!.extraParams,
        },
      }),
    );
    expect(connection.messages.find((row) => row.content === 'accepted')).toMatchObject({
      msgType: 'G',
      msgId: 'saved',
      pending: false,
      failed: false,
    });
    await act(() => vi.advanceTimersByTimeAsync(8000));
    expect(connection.error).toBe(rejection.content);
    expect(connection.messages).toHaveLength(2);
  });

  it('discards previous account requests and disconnects on identity change', async () => {
    let resolveOld!: (rows: unknown) => void;
    const pending = new Promise((resolve) => {
      resolveOld = resolve;
    });
    request.mockImplementationOnce(() => pending as Promise<never>);
    const view = render(session());
    const oldSocket = sockets[0]!;
    view.rerender(session('other'));
    await waitFor(() => expect(connection.conversations).toHaveLength(1));
    await act(async () =>
      resolveOld([{ targetId: 'private-old-account', conversationType: 'C', unreadCount: 20 }]),
    );
    expect(connection.conversations[0]?.targetId).toBe('alice');
    expect(connection.totalUnread).toBe(0);
    expect(oldSocket.disconnect).toHaveBeenCalledTimes(1);
    view.unmount();
    expect(sockets[1]!.disconnect).toHaveBeenCalledTimes(1);
  });

  it('preserves a single active connection across ordinary renders and reconciles on reconnect', async () => {
    const view = await mount();
    view.rerender(session());
    expect(sockets).toHaveLength(1);
    serverUnread = 7;
    act(() => sockets[0]!.emit({ type: 'connected' }));
    await waitFor(() => expect(connection.totalUnread).toBe(7));
    expect(connection.connected).toBe(true);
  });

  it('cleans up StrictMode trial connections and accepts events from the active session', async () => {
    render(<StrictMode>{session()}</StrictMode>);
    await waitFor(() => expect(connection.conversations).toHaveLength(1));
    expect(sockets[0]!.disconnect).toHaveBeenCalledTimes(1);
    serverUnread = 1;
    act(() => sockets.at(-1)!.emit({ type: 'message', payload: message }));
    expect(connection.totalUnread).toBe(1);
  });
});
