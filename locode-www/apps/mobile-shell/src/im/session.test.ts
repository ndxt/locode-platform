import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BackendRequest, Message, SocketEvent, SocketListener } from '@shenbi/im/types';
import { NativeImSession, type NativeSocket } from './session';

class Socket implements NativeSocket {
  connected = false;
  listeners = new Set<SocketListener>();
  sent: Array<{ id: string; content: string; extra?: Record<string, unknown> }> = [];
  disconnect = vi.fn(() => {
    this.connected = false;
    this.listeners.clear();
  });
  addListener(listener: SocketListener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  async connect() {
    this.connected = true;
    this.emit({ type: 'connected' });
  }
  emit(event: SocketEvent) {
    this.listeners.forEach((listener) => listener(event));
  }
  sendPrivateMessage(id: string, content: string, _type?: string, extra?: Record<string, unknown>) {
    this.sent.push({ id, content, extra });
    return true;
  }
  sendGroupMessage = this.sendPrivateMessage;
  markChatRead = vi.fn(() => true);
  markGroupRead = vi.fn(() => true);
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const sessions: NativeImSession[] = [];
function setup(overrides?: (path: string, options?: Parameters<BackendRequest>[1]) => unknown) {
  const sockets: Socket[] = [];
  const request = vi.fn(async (path: string, options?: Parameters<BackendRequest>[1]) => {
    const overridden = overrides?.(path, options);
    if (overridden !== undefined) return await overridden;
    if (path === '/sys/auth/currentUser') return { userCode: 'me', userName: 'Me' };
    if (path.startsWith('/app/info/')) return { topUnit: 'tenant' };
    if (path === '/im/message/unread/count') return { totalUnreadCount: 0 };
    return [];
  }) as unknown as BackendRequest & ReturnType<typeof vi.fn>;
  const session = new NativeImSession({
    applicationId: 'app',
    request,
    createSocket: () => {
      const socket = new Socket();
      sockets.push(socket);
      return socket;
    },
  });
  sessions.push(session);
  return { session, sockets, request };
}
const target = { type: 'private' as const, id: 'other', title: 'Other' };
const incoming = (extra: Partial<Message> = {}): Message => ({
  msgId: 'm1',
  msgType: 'C',
  sender: 'other',
  receiver: 'me',
  contentType: 'text',
  content: 'hello',
  sendTime: 100,
  ...extra,
});
afterEach(() => {
  sessions.forEach((session) => session.dispose());
  sessions.length = 0;
  vi.useRealTimers();
});
describe('native IM session', () => {
  it.each(['tenant', ''])(
    'lists all member work groups with application tenant "%s"',
    async (topUnit) => {
      const workGroups = [
        { groupId: 'local-project', topUnit: 'tenant' },
        { groupId: 'other-project', topUnit: 'other-tenant' },
      ];
      const { session, request } = setup((path, options) => {
        if (path === '/app/info/app') return { topUnit };
        if (path === '/im/group/my' && options?.query?.groupType === 'W') return workGroups;
        return undefined;
      });
      await session.start();
      const queries = request.mock.calls
        .filter(([path]) => path === '/im/group/my')
        .map(([, options]) => options.query);
      expect(queries).toContainEqual({ groupType: 'W' });
      expect(session.getSnapshot().groups).toEqual(
        workGroups.map((group) => ({ ...group, groupType: 'W' })),
      );
      if (topUnit) {
        expect(queries).toContainEqual({ groupType: 'G', topUnit });
        expect(queries).toContainEqual({ groupType: 'U', topUnit });
      } else {
        expect(queries).toEqual([{ groupType: 'W' }]);
        expect(request.mock.calls.some(([path]) => path === '/sys/user')).toBe(false);
      }
    },
  );

  it('coalesces overlapping inbox refreshes from bootstrap, connection and tab focus', async () => {
    const inbox = deferred<unknown[]>();
    let hold = false;
    const { session, request } = setup((path) =>
      hold && path === '/im/message/conversations' ? inbox.promise : undefined,
    );
    await session.start();
    request.mockClear();
    hold = true;
    const refresh = session.refreshInbox();
    await session.refreshInbox();
    await session.refreshInbox();
    expect(
      request.mock.calls.filter((call) => call[0] === '/im/message/conversations'),
    ).toHaveLength(1);
    inbox.resolve([]);
    await refresh;
    expect(session.getSnapshot().inboxLoading).toBe(false);
  });
  it('retries identity bootstrap after its initial request fails', async () => {
    let failed = true;
    const { session, sockets } = setup((path) => {
      if (path === '/sys/auth/currentUser' && failed) throw new Error('Network unavailable');
      return undefined;
    });
    await session.start();
    expect(session.getSnapshot().userCode).toBe('');
    expect(sockets).toHaveLength(0);
    failed = false;
    session.reconnect();
    await vi.waitFor(() => expect(session.getSnapshot().status).toBe('connected'));
    expect(session.getSnapshot().userCode).toBe('me');
    expect(sockets).toHaveLength(1);
  });
  it('hydrates history without manufacturing unread messages and merges socket duplicates', async () => {
    const { session, sockets } = setup((path) =>
      path === '/im/message/chat' ? [incoming()] : undefined,
    );
    await session.start();
    await session.loadHistory(target);
    expect(session.getSnapshot().totalUnread).toBe(0);
    sockets[0]!.emit({ type: 'message', payload: incoming() });
    expect(session.getSnapshot().histories['C:other']?.items).toHaveLength(1);
    expect(session.getSnapshot().totalUnread).toBe(0);
  });
  it('confirms an optimistic send by both receipt and echo without duplicates', async () => {
    const { session, sockets } = setup();
    await session.start();
    expect(session.send(target, '你好😀')).toBe(true);
    const sent = sockets[0]!.sent[0]!;
    const id = JSON.parse(String(sent.extra?.extraParams)).clientMsgId;
    sockets[0]!.emit({
      type: 'receipt',
      payload: { msgType: 'R', msgId: 'saved', extraParams: JSON.stringify({ clientMsgId: id }) },
    });
    sockets[0]!.emit({
      type: 'message',
      payload: incoming({
        msgId: 'saved',
        sender: 'me',
        receiver: 'other',
        content: '你好😀',
        extraParams: JSON.stringify({ clientMsgId: id }),
      }),
    });
    expect(session.getSnapshot().histories['C:other']?.items).toHaveLength(1);
    expect(session.getSnapshot().histories['C:other']?.items[0]).toMatchObject({
      pending: false,
      failed: false,
      msgId: 'saved',
    });
  });
  it('shows unconfirmed sends after checking history and never automatically resends', async () => {
    vi.useFakeTimers();
    const { session, sockets, request } = setup();
    await session.start();
    session.send(target, 'hello');
    await vi.advanceTimersByTimeAsync(8001);
    expect(sockets[0]!.sent).toHaveLength(1);
    expect(request).toHaveBeenCalledWith('/im/message/chat', expect.anything());
    expect(session.getSnapshot().histories['C:other']?.items[0]).toMatchObject({
      pending: false,
      failed: true,
    });
  });
  it('reconciles a timed-out send found in history instead of offering a duplicate retry', async () => {
    vi.useFakeTimers();
    let saved: Message[] = [];
    const { session, sockets } = setup((path) => (path === '/im/message/chat' ? saved : undefined));
    await session.start();
    session.send(target, 'hello');
    const extraParams = String(sockets[0]!.sent[0]!.extra?.extraParams);
    saved = [incoming({ msgId: 'saved', sender: 'me', receiver: 'other', extraParams })];
    await vi.advanceTimersByTimeAsync(8001);
    const message = session.getSnapshot().histories['C:other']!.items[0]!;
    await session.retry(target, message);
    expect(sockets[0]!.sent).toHaveLength(1);
    expect(message.pending).toBe(false);
    expect(message.failed).toBe(false);
  });
  it('keeps the connection across active conversation changes, pauses in background and reconnects once', async () => {
    const { session, sockets } = setup();
    await session.start();
    session.setActive(target);
    session.setActive();
    session.setActive(target);
    expect(sockets).toHaveLength(1);
    session.setForeground(false);
    session.setForeground(false);
    expect(sockets[0]!.disconnect).toHaveBeenCalledTimes(1);
    session.setForeground(true);
    session.setForeground(true);
    expect(sockets).toHaveLength(2);
  });
  it('only marks a conversation read when foreground and visible', async () => {
    const { session, request } = setup();
    await session.start();
    request.mockClear();
    await session.markRead(target);
    expect(request).not.toHaveBeenCalled();
    session.setForeground(false);
    session.setActive(target);
    await session.markRead(target);
    expect(request).not.toHaveBeenCalled();
    session.setForeground(true);
    await vi.waitFor(() =>
      expect(request).toHaveBeenCalledWith('/im/message/chat/read', expect.anything()),
    );
  });
  it('preserves messages received while an older history page is in flight', async () => {
    const pending = deferred<Message[]>();
    const { session, sockets } = setup((path) =>
      path === '/im/message/chat' ? pending.promise : undefined,
    );
    await session.start();
    const loading = session.loadHistory(target);
    sockets[0]!.emit({ type: 'message', payload: incoming({ msgId: 'new', sendTime: 500 }) });
    pending.resolve([incoming({ msgId: 'old', sendTime: 100 })]);
    await loading;
    expect(session.getSnapshot().histories['C:other']?.items.map((row) => row.msgId)).toEqual([
      'old',
      'new',
    ]);
  });
  it('ignores late identity requests and socket events after logout', async () => {
    const pending = deferred<unknown>();
    const { session, sockets } = setup((path) =>
      path === '/sys/auth/currentUser' ? pending.promise : undefined,
    );
    const starting = session.start();
    session.dispose();
    pending.resolve({ userCode: 'old-user' });
    await starting;
    expect(session.getSnapshot().userCode).toBe('');
    expect(sockets).toHaveLength(0);
  });
  it('rejects empty/overlong text and disconnected sends without publishing', async () => {
    const { session, sockets } = setup();
    await session.start();
    expect(session.send(target, '')).toBe(false);
    expect(session.send(target, '😀'.repeat(4001))).toBe(false);
    session.setForeground(false);
    expect(session.send(target, 'hello')).toBe(false);
    expect(sockets[0]!.sent).toHaveLength(0);
  });
  it('keeps drafts per conversation and clears them with the identity', async () => {
    const { session } = setup();
    await session.start();
    session.setDraft(target, 'hello');
    session.setActive();
    expect(session.getSnapshot().drafts['C:other']).toBe('hello');
    session.dispose();
    expect(session.getSnapshot().drafts).toEqual({});
  });
  it('waits for the foreground connection after a system picker and cancels that wait on logout', async () => {
    const { session } = setup();
    await session.start();
    session.setForeground(false);
    const pending = session.waitUntilConnected();
    session.setForeground(true);
    await expect(pending).resolves.toBe(true);
    session.setForeground(false);
    const cancelled = session.waitUntilConnected();
    session.dispose();
    await expect(cancelled).resolves.toBe(false);
  });
  it('does not let an older inbox snapshot erase live unread updates', async () => {
    vi.useFakeTimers();
    let delayed = false,
      total = 0;
    const response = deferred<unknown>();
    const { session, sockets } = setup((path) => {
      if (path === '/im/message/conversations' && delayed) return response.promise;
      if (path === '/im/message/unread/count') return { totalUnreadCount: total };
      return undefined;
    });
    await session.start();
    delayed = true;
    const refreshing = session.refreshInbox();
    sockets[0]!.emit({ type: 'message', payload: incoming() });
    total = 1;
    response.resolve([]);
    await refreshing;
    expect(session.getSnapshot().totalUnread).toBe(1);
  });
  it('discards late directory searches and sends the backend supported grouped LIKE filters', async () => {
    const old = deferred<unknown>();
    const { session, request } = setup((path, options) => {
      if (path !== '/sys/user') return;
      if (options?.query?.g1_userName_lk === '%Anna%') return old.promise;
      if (options?.query?.g1_userName_lk === '%李%') return [{ userCode: 'li', userName: '李明' }];
      return [];
    });
    await session.start();
    const loadingOld = session.loadContacts('Anna');
    await session.loadContacts('李');
    old.resolve([{ userCode: 'anna', userName: 'Anna' }]);
    await loadingOld;
    expect(session.getSnapshot().contacts.map((row) => row.userCode)).toEqual(['li']);
    expect(request).toHaveBeenCalledWith(
      '/sys/user',
      expect.objectContaining({
        query: expect.objectContaining({
          topUnit: 'tenant',
          g1_userName_lk: '%李%',
          g1_loginName_lk: '%李%',
          pageSize: 50,
        }),
      }),
    );
  });
  it('handles backend bulk-read receipts without inventing a state for newer messages', async () => {
    let history: Message[] = [];
    const { session, sockets } = setup((path) =>
      path === '/im/message/chat' ? history : undefined,
    );
    await session.start();
    sockets[0]!.emit({
      type: 'message',
      payload: incoming({
        sender: 'me',
        receiver: 'other',
        msgId: 'old',
        sendTime: 100,
        msgState: 'U',
      }),
    });
    sockets[0]!.emit({
      type: 'message',
      payload: incoming({
        sender: 'me',
        receiver: 'other',
        msgId: 'new',
        sendTime: 300,
        msgState: 'U',
      }),
    });
    history = [
      incoming({ sender: 'me', receiver: 'other', msgId: 'old', sendTime: 100, msgState: 'R' }),
      incoming({ sender: 'me', receiver: 'other', msgId: 'new', sendTime: 300, msgState: 'U' }),
    ];
    sockets[0]!.emit({
      type: 'receipt',
      payload: { msgType: 'R', sender: 'me', receiver: 'other', content: '已读' },
    });
    await vi.waitFor(() =>
      expect(session.getSnapshot().histories['C:other']?.items[0]?.msgState).toBe('R'),
    );
    expect(session.getSnapshot().histories['C:other']?.items[1]?.msgState).toBe('U');
  });
  it('does not clear unread state when loading a visible conversation fails', async () => {
    const { session, request } = setup((path) =>
      path === '/im/message/chat' ? Promise.reject(new Error('offline')) : undefined,
    );
    await session.start();
    request.mockClear();
    session.setActive(target);
    await vi.waitFor(() =>
      expect(session.getSnapshot().histories['C:other']?.error).toBe('offline'),
    );
    expect(request.mock.calls.some((call: unknown[]) => call[0] === '/im/message/chat/read')).toBe(
      false,
    );
  });
});
