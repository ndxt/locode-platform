import { createApi, type Api } from '@shenbi/im/api';
import {
  getConversationKey,
  getMessageClientId,
  getMessageTimestamp,
} from '@shenbi/im/message-utils';
import type {
  BackendRequest,
  ChatTarget,
  Message,
  SocketEvent,
  SocketListener,
  Conversation,
} from '@shenbi/im/types';
import {
  applyIncoming,
  conversationTarget,
  emptyState,
  mergeHistory,
  newHistory,
  normalizeConversation,
  rows,
  targetKey,
  type NativeImState,
} from './model';
import { chatText } from './strings';

export interface NativeSocket {
  readonly connected: boolean;
  addListener(listener: SocketListener): () => void;
  connect(): Promise<void>;
  disconnect(): void;
  sendPrivateMessage(
    id: string,
    content: string,
    type?: string,
    extra?: Record<string, unknown>,
  ): boolean;
  sendGroupMessage(
    id: string,
    content: string,
    type?: string,
    extra?: Record<string, unknown>,
  ): boolean;
  markChatRead(id: string): boolean;
  markGroupRead(id: string): boolean;
}
export interface ImSessionOptions {
  request: BackendRequest;
  applicationId: string;
  createSocket: () => NativeSocket;
  disposeRequest?: () => void;
  onAuthRequired?: () => void;
}

/** Owns one login's inbox, optimistic sends and paging, independently of native screens. */
export class NativeImSession {
  private state = emptyState();
  private listeners = new Set<() => void>();
  private alive = true;
  private foreground = true;
  private activeKey?: string;
  private socket?: NativeSocket;
  private readPending = new Set<string>();
  private readAgain = new Set<string>();
  private historyRequests = new Map<string, Promise<void>>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private inboxRevision = 0;
  private inboxSequence = 0;
  private contactSequence = 0;
  private directorySequence = 0;
  private initialized = false;
  private sendSequence = 0;
  readonly api: Api;
  constructor(readonly options: ImSessionOptions) {
    this.api = createApi(options.request);
  }
  getSnapshot = (): NativeImState => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private update(change: (state: NativeImState) => NativeImState) {
    if (!this.alive) return;
    this.state = change(this.state);
    this.listeners.forEach((listener) => listener());
  }
  setError(error?: string) {
    this.update((state) => ({ ...state, error }));
  }
  clearNotification() {
    this.update((state) => ({ ...state, notification: undefined }));
  }
  private later(callback: () => void, ms: number) {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      if (this.alive) callback();
    }, ms);
    this.timers.add(timer);
  }
  async start() {
    try {
      const profile = await this.options.request<Record<string, unknown>>('/sys/auth/currentUser');
      if (!this.alive) return;
      const user = (profile.userInfo || profile) as Record<string, unknown>;
      if (!user.userCode) throw new Error(chatText('loadFailed'));
      this.update((state) => ({
        ...state,
        userCode: String(user.userCode),
        userName: String(user.userName || user.loginName || user.userCode),
      }));
      this.initialized = true;
      this.connect();
      await Promise.all([this.refreshInbox(), this.loadDirectoryContext()]);
    } catch (error) {
      this.update((state) => ({ ...state, status: 'disconnected', error: errorMessage(error) }));
    }
  }
  private async loadDirectoryContext() {
    try {
      const application = await this.options.request<Record<string, unknown>>(
        '/app/info/' + encodeURIComponent(this.options.applicationId),
      );
      if (!this.alive) return;
      const topUnit = String(application.topUnit || '');
      if (!topUnit) throw new Error(chatText('contextFailed'));
      this.update((state) => ({ ...state, topUnit, directoryError: undefined }));
    } catch (error) {
      this.update((state) => ({ ...state, directoryError: errorMessage(error) }));
    }
    await Promise.all([this.loadContacts('', false), this.loadGroups()]);
  }
  async retryDirectory() {
    await this.loadDirectoryContext();
  }
  private connect() {
    if (!this.alive || !this.foreground || !this.initialized || this.socket) return;
    const socket = this.options.createSocket();
    this.socket = socket;
    this.update((state) => ({ ...state, status: 'connecting' }));
    socket.addListener((event) => {
      if (this.socket === socket && this.alive) this.receive(event);
    });
    void socket.connect().catch((error) => {
      if (this.socket === socket) this.setError(errorMessage(error));
    });
  }
  reconnect() {
    this.socket?.disconnect();
    this.socket = undefined;
    if (!this.initialized) {
      void this.start();
      return;
    }
    if (this.foreground) this.connect();
  }
  waitUntilConnected(timeout = 8000): Promise<boolean> {
    if (this.socket?.connected) return Promise.resolve(true);
    if (!this.alive) return Promise.resolve(false);
    return new Promise((resolve) => {
      let finished = false;
      const finish = (connected: boolean) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        this.timers.delete(timer);
        unsubscribe();
        resolve(connected);
      };
      const unsubscribe = this.subscribe(() => {
        if (!this.alive || this.socket?.connected)
          finish(Boolean(this.alive && this.socket?.connected));
      });
      const timer = setTimeout(() => finish(false), timeout);
      this.timers.add(timer);
    });
  }
  setForeground(active: boolean) {
    if (active === this.foreground) return;
    this.foreground = active;
    if (active) {
      this.connect();
      if (this.initialized) void this.refreshInbox();
      this.refreshActive();
    } else {
      this.socket?.disconnect();
      this.socket = undefined;
      this.update((state) => ({ ...state, status: 'disconnected', notification: undefined }));
    }
  }
  private refreshActive() {
    if (!this.activeKey) return;
    const row = this.state.conversations.find(
      (value) => targetKey(conversationTarget(value)) === this.activeKey,
    );
    const target: ChatTarget = row
      ? conversationTarget(row)
      : {
          type: this.activeKey.startsWith('G:') ? 'group' : 'private',
          id: this.activeKey.slice(2),
          title: '',
        };
    void this.loadHistory(target).then(() => this.markRead(target));
  }
  private receive(event: SocketEvent) {
    if (event.type === 'connected') {
      this.update((state) => ({ ...state, status: 'connected' }));
      if (this.state.topUnit) void this.loadGroups();
      void this.refreshInbox();
      this.refreshActive();
      return;
    }
    if (event.type === 'disconnected') {
      this.update((state) => ({ ...state, status: 'disconnected' }));
      return;
    }
    if (event.type === 'error') {
      const id = getMessageClientId(event.payload);
      this.update((state) => ({
        ...state,
        error: event.payload.content || chatText('sendFailed'),
        histories: Object.fromEntries(
          Object.entries(state.histories).map(([key, history]) => [
            key,
            {
              ...history,
              items: history.items.map((message) =>
                id && getMessageClientId(message) === id
                  ? { ...message, failed: true, pending: false }
                  : message,
              ),
            },
          ]),
        ),
      }));
      return;
    }
    if (event.type === 'receipt') {
      this.applyReceipt(event.payload);
      return;
    }
    if (event.type !== 'message') return;
    if (event.payload.msgType !== 'C' && event.payload.msgType !== 'G') return;
    this.inboxRevision++;
    const key = getConversationKey(event.payload, this.state.userCode);
    this.update((state) =>
      applyIncoming(
        state,
        { ...event.payload, pending: false, failed: false },
        this.foreground ? this.activeKey : undefined,
      ),
    );
    if (key === this.activeKey && this.foreground) {
      const target = this.state.conversations.find(
        (row) => targetKey(conversationTarget(row)) === key,
      );
      if (target) void this.markRead(conversationTarget(target));
    }
    const notification = this.state.notification;
    if (notification)
      this.later(() => {
        if (this.state.notification === notification) this.clearNotification();
      }, 4500);
    const revision = this.inboxRevision;
    this.later(() => {
      if (this.inboxRevision === revision && this.foreground) void this.refreshInbox();
    }, 250);
  }
  private applyReceipt(receipt: Message) {
    const clientId = getMessageClientId(receipt);
    // Backend bulk-read receipts have no msgState/time. Reconcile with stored history.
    if (
      !clientId &&
      !receipt.msgId &&
      receipt.sender === this.state.userCode &&
      receipt.receiver &&
      !receipt.groupId
    ) {
      const target: ChatTarget = { type: 'private', id: receipt.receiver, title: receipt.receiver };
      void this.loadHistory(target).then(() => {
        const key = targetKey(target);
        const history = this.state.histories[key];
        if (!this.alive || !history || history.error) return;
        const cutoff = Math.max(
          0,
          ...history.items
            .filter((row) => row.sender === this.state.userCode && row.msgState === 'R')
            .map((row) => getMessageTimestamp(row) || 0),
        );
        if (cutoff)
          this.update((state) => ({
            ...state,
            histories: {
              ...state.histories,
              [key]: {
                ...state.histories[key]!,
                items: state.histories[key]!.items.map((row) =>
                  row.msgId &&
                  !row.pending &&
                  !row.failed &&
                  row.sender === state.userCode &&
                  (getMessageTimestamp(row) || Infinity) <= cutoff
                    ? { ...row, msgState: 'R' }
                    : row,
                ),
              },
            },
          }));
      });
      return;
    }
    this.update((state) => ({
      ...state,
      histories: Object.fromEntries(
        Object.entries(state.histories).map(([key, history]) => [
          key,
          {
            ...history,
            items: mergeHistory(
              [],
              history.items.map((message) => {
                if (clientId && getMessageClientId(message) === clientId)
                  return {
                    ...message,
                    msgId: receipt.msgId || message.msgId,
                    pending: false,
                    failed: false,
                  };
                if (
                  !clientId &&
                  receipt.msgState === 'R' &&
                  message.sender === state.userCode &&
                  (receipt.groupId
                    ? message.groupId === receipt.groupId
                    : message.receiver === receipt.receiver)
                )
                  return { ...message, msgState: 'R', readTime: receipt.readTime };
                return message;
              }),
            ),
          },
        ]),
      ),
    }));
  }
  async refreshInbox(more = false) {
    if (!this.alive || !this.initialized) return;
    // Bootstrap, socket connection and tab focus can all request the same inbox.
    if (this.state.inboxLoading || (more && !this.state.inboxMore)) return;
    const sequence = ++this.inboxSequence;
    const revision = this.inboxRevision;
    const page = more ? this.state.inboxPage + 1 : 1;
    this.update((state) => ({ ...state, inboxLoading: true }));
    try {
      const [data, unread] = await Promise.all([
        this.api.listConversations({ currentPage: page, pageSize: 50 }),
        this.api.getUnreadCount(),
      ]);
      if (!this.alive || sequence !== this.inboxSequence) return;
      if (revision !== this.inboxRevision) {
        this.later(() => {
          void this.refreshInbox();
        }, 100);
        return;
      }
      const list = data
        .map(normalizeConversation)
        .filter(
          (row) => row.targetId && (row.conversationType === 'C' || row.conversationType === 'G'),
        );
      this.update((state) => {
        const merged = new Map<string, Conversation>();
        // Refresh the first page without dropping already paged conversations.
        state.conversations.forEach((row) => merged.set(targetKey(conversationTarget(row)), row));
        list.forEach((row) => merged.set(targetKey(conversationTarget(row)), row));
        return {
          ...state,
          conversations: [...merged.values()].sort(
            (a, b) =>
              (getMessageTimestamp({ sendTime: b.lastMsgTime }) || 0) -
              (getMessageTimestamp({ sendTime: a.lastMsgTime }) || 0),
          ),
          inboxPage: more ? page : Math.max(1, state.inboxPage),
          inboxMore: more || state.inboxPage <= 1 ? data.length >= 50 : state.inboxMore,
          totalUnread: Math.max(0, Number(unread.totalUnreadCount) || 0),
        };
      });
    } catch (error) {
      this.setError(errorMessage(error));
    } finally {
      if (sequence === this.inboxSequence)
        this.update((state) => ({ ...state, inboxLoading: false }));
    }
  }
  async loadContacts(search = this.state.contactSearch, more = false) {
    if (!this.state.topUnit || !this.alive) return;
    const append = more && search === this.state.contactSearch;
    if (append && (this.state.contactsLoading || !this.state.contactsMore)) return;
    const sequence = ++this.contactSequence;
    const page = append ? this.state.contactPage + 1 : 1;
    this.update((state) => ({
      ...state,
      contactsLoading: true,
      contactSearch: search,
      ...(append ? {} : { contacts: [], contactPage: 0, contactsMore: true }),
    }));
    try {
      const data = await this.options.request<unknown>('/sys/user', {
        query: {
          topUnit: this.state.topUnit,
          currentPage: page,
          pageSize: 50,
          ...(search.trim()
            ? {
                g1_userName_lk: '%' + search.trim() + '%',
                g1_loginName_lk: '%' + search.trim() + '%',
              }
            : {}),
        },
      });
      if (!this.alive || sequence !== this.contactSequence) return;
      const contacts = rows<Record<string, unknown>>(data)
        .filter((row) => row.userCode && String(row.userCode) !== this.state.userCode)
        .map((row) => ({
          userCode: String(row.userCode),
          userName: String(row.userName || row.loginName || row.userCode),
          loginName: String(row.loginName || row.userCode),
          ...(typeof row.avatar === 'string' ? { avatar: row.avatar } : {}),
        }));
      this.update((state) => ({
        ...state,
        contacts: [
          ...new Map(
            [...(append ? state.contacts : []), ...contacts].map((row) => [row.userCode, row]),
          ).values(),
        ],
        contactPage: page,
        contactsMore: rows(data).length >= 50,
        directoryError: undefined,
      }));
    } catch (error) {
      if (sequence === this.contactSequence)
        this.update((state) => ({ ...state, directoryError: errorMessage(error) }));
    } finally {
      if (sequence === this.contactSequence)
        this.update((state) => ({ ...state, contactsLoading: false }));
    }
  }
  async loadGroups() {
    if (!this.alive || !this.state.userCode) return;
    const sequence = ++this.directorySequence;
    const { topUnit } = this.state;
    const queries: Parameters<Api['getMyGroups']>[0][] = [{ groupType: 'W' }];
    if (topUnit) queries.push({ groupType: 'G', topUnit }, { groupType: 'U', topUnit });
    try {
      const list = await Promise.all(
        queries.map(async (query) =>
          (await this.api.getMyGroups(query)).map((group) => ({
            ...group,
            groupType: query.groupType,
          })),
        ),
      );
      if (sequence === this.directorySequence)
        this.update((state) => ({ ...state, groups: list.flat() }));
    } catch (error) {
      if (sequence === this.directorySequence)
        this.update((state) => ({ ...state, directoryError: errorMessage(error) }));
    }
  }
  setDraft(target: ChatTarget, draft: string) {
    this.update((state) => ({ ...state, drafts: { ...state.drafts, [targetKey(target)]: draft } }));
  }
  setActive(target?: ChatTarget) {
    this.activeKey = target ? targetKey(target) : undefined;
    if (target && this.foreground) {
      this.clearNotification();
      void this.loadHistory(target).then(() => this.markRead(target));
    }
  }
  async loadHistory(target: ChatTarget, older = false): Promise<void> {
    const key = targetKey(target),
      history = this.state.histories[key] || newHistory();
    if (!this.alive || (older && !history.hasMore)) return;
    if (history.loading) {
      await this.historyRequests.get(key);
      if (!older && this.alive) return this.loadHistory(target);
      return;
    }
    let finish!: () => void;
    this.historyRequests.set(
      key,
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    const page = older ? history.page + 1 : 1;
    this.update((state) => ({
      ...state,
      histories: { ...state.histories, [key]: { ...history, loading: true, error: undefined } },
    }));
    try {
      const list = await (target.type === 'group'
        ? this.api.listGroupMessages(target.id, { currentPage: page, pageSize: 50 })
        : this.api.listChatMessages(target.id, { currentPage: page, pageSize: 50 }));
      this.update((state) => {
        const latest = state.histories[key] || newHistory();
        return {
          ...state,
          histories: {
            ...state.histories,
            [key]: {
              ...latest,
              items: mergeHistory(latest.items, list),
              loading: false,
              page: older ? page : Math.max(1, latest.page),
              hasMore: older || latest.page <= 1 ? list.length >= 50 : latest.hasMore,
              error: undefined,
            },
          },
        };
      });
    } catch (error) {
      this.update((state) => ({
        ...state,
        histories: {
          ...state.histories,
          [key]: {
            ...(state.histories[key] || newHistory()),
            loading: false,
            error: errorMessage(error),
          },
        },
      }));
    } finally {
      this.historyRequests.delete(key);
      finish();
    }
  }
  async markRead(target: ChatTarget) {
    const key = targetKey(target);
    const history = this.state.histories[key];
    if (!history?.page || history.error) return;
    if (!this.foreground || this.activeKey !== key || !this.alive) return;
    if (this.readPending.has(key)) {
      this.readAgain.add(key);
      return;
    }
    this.readPending.add(key);
    try {
      await (target.type === 'group'
        ? this.api.markGroupRead(target.id)
        : this.api.markChatRead(target.id));
      if (!this.alive) return;
      if (target.type === 'group') this.socket?.markGroupRead(target.id);
      else this.socket?.markChatRead(target.id);
      this.inboxRevision++;
      this.update((state) => {
        const count =
          state.conversations.find((row) => targetKey(conversationTarget(row)) === key)
            ?.unreadCount || 0;
        return {
          ...state,
          totalUnread: Math.max(0, state.totalUnread - count),
          conversations: state.conversations.map((row) =>
            targetKey(conversationTarget(row)) === key ? { ...row, unreadCount: 0 } : row,
          ),
        };
      });
    } catch (error) {
      this.setError(errorMessage(error));
    } finally {
      this.readPending.delete(key);
      if (this.readAgain.delete(key)) void this.markRead(target);
    }
  }
  send(target: ChatTarget, content: string, contentType = 'text', clientId?: string): boolean {
    if (!this.alive || !this.socket?.connected) {
      this.setError(chatText('offlineSend'));
      return false;
    }
    if (!content.trim() || (contentType === 'text' && Array.from(content).length > 4000)) {
      if (content.trim()) this.setError(chatText('textLimit'));
      return false;
    }
    const id =
      clientId ||
      Date.now().toString(36) +
        '-' +
        ++this.sendSequence +
        '-' +
        Math.random().toString(36).slice(2);
    const extraParams = JSON.stringify({ clientMsgId: id });
    const success =
      target.type === 'group'
        ? this.socket.sendGroupMessage(target.id, content, contentType, { extraParams })
        : this.socket.sendPrivateMessage(target.id, content, contentType, { extraParams });
    if (!success) {
      this.setError(chatText('offlineSend'));
      return false;
    }
    const message: Message = {
      msgType: target.type === 'group' ? 'G' : 'C',
      sender: this.state.userCode,
      senderName: this.state.userName,
      receiver: target.type === 'private' ? target.id : this.state.userCode,
      ...(target.type === 'group' ? { groupId: target.id } : {}),
      content,
      contentType,
      clientMsgId: id,
      extraParams,
      sendTime: Date.now(),
      pending: true,
      failed: false,
    };
    this.inboxRevision++;
    this.update((state) => {
      const key = targetKey(target);
      const withTarget = state.conversations.some(
        (row) => targetKey(conversationTarget(row)) === key,
      )
        ? state
        : {
            ...state,
            conversations: [
              ...state.conversations,
              {
                conversationType: message.msgType,
                targetId: target.id,
                targetName: target.title,
                unreadCount: 0,
              },
            ],
          };
      return applyIncoming(withTarget, message, this.activeKey);
    });
    if (contentType === 'text') this.setDraft(target, '');
    this.later(() => {
      void this.checkUnconfirmed(target, id);
    }, 8000);
    return true;
  }
  private async checkUnconfirmed(target: ChatTarget, id: string) {
    const key = targetKey(target);
    if (
      !this.state.histories[key]?.items.some((row) => getMessageClientId(row) === id && row.pending)
    )
      return;
    if (this.foreground) await this.loadHistory(target);
    this.update((state) => ({
      ...state,
      histories: {
        ...state.histories,
        [key]: {
          ...(state.histories[key] || newHistory()),
          items: (state.histories[key]?.items || []).map((row) =>
            getMessageClientId(row) === id && row.pending
              ? { ...row, pending: false, failed: true }
              : row,
          ),
        },
      },
    }));
  }
  async retry(target: ChatTarget, message: Message) {
    await this.loadHistory(target);
    const id = getMessageClientId(message);
    const latest = this.state.histories[targetKey(target)]?.items.find(
      (row) => getMessageClientId(row) === id,
    );
    if (latest?.msgId && !latest.failed) return;
    if (this.state.histories[targetKey(target)]?.error) {
      this.setError(chatText('loadFailed'));
      return;
    }
    this.send(target, message.content || '', message.contentType, id);
  }
  async removeGroup(groupId: string, dissolve: boolean) {
    await (dissolve ? this.api.deleteGroup(groupId) : this.api.leaveGroup(groupId));
    this.inboxRevision++;
    this.update((state) => ({
      ...state,
      groups: state.groups.filter((group) => group.groupId !== groupId),
      conversations: state.conversations.filter(
        (row) => !(row.conversationType === 'G' && row.targetId === groupId),
      ),
    }));
    await this.refreshInbox();
  }
  dispose() {
    if (!this.alive) return;
    this.alive = false;
    this.activeKey = undefined;
    this.socket?.disconnect();
    this.socket = undefined;
    this.timers.forEach(clearTimeout);
    this.timers.clear();
    this.options.disposeRequest?.();
    this.state = emptyState();
    this.listeners.forEach((listener) => listener());
    this.listeners.clear();
  }
}
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : chatText('operationFailed');
}
