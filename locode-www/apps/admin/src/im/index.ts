import { Client, type IMessage, type StompHeaders } from '@stomp/stompjs';
import { notification } from 'antd';
import SockJS from 'sockjs-client';

const DEFAULT_OPTIONS = {
  endpoint: '/apis/ws',
  heartbeatIncoming: 15000,
  heartbeatOutgoing: 15000,
  reconnectDelay: 2000,
  maxReconnectDelay: 20000,
};

const MESSAGE_DESTINATIONS = {
  privateSend: '/im/chat/send/',
  groupSend: '/im/chat/group/',
  read: '/im/chat/read',
  online: '/im/chat/online',
  offline: '/im/chat/offline',
};

type MessageEvent = {
  type: string;
  payload?: Record<string, unknown>;
};

type ImClientOptions = Partial<typeof DEFAULT_OPTIONS> & {
  onMessage?: (event: MessageEvent) => void;
  onConnected?: () => void;
  onDisconnected?: () => void;
  notificationApi?: typeof notification;
  tokenProvider?: () => string;
  userCodeProvider?: () => string;
};

type MessageListener = (event: MessageEvent) => void;

function safeJsonParse(text?: string): Record<string, unknown> {
  if (!text) return {};
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { content: text, msgType: 'E' };
  }
}

function getCacheValue<T = unknown>(key: string): T | undefined {
  const raw = window.localStorage.getItem('locode2_store') || '{}';
  try {
    return (JSON.parse(raw) as Record<string, T>)[key];
  } catch {
    return undefined;
  }
}

function resolveWsEndpoint(path = '/apis/ws', token = ''): string {
  const safePath = path.startsWith('/') ? path : `/${path}`;
  const wsUrl = new URL(safePath, window.location.origin);
  if (token) {
    wsUrl.searchParams.set('accessToken', token);
  }
  return wsUrl.toString();
}

export class ImClient {
  options: typeof DEFAULT_OPTIONS & ImClientOptions;
  stompClient: Client | null = null;
  shouldReconnect = true;
  reconnectTimer: number | null = null;
  currentReconnectDelay: number;
  messageListeners = new Set<MessageListener>();
  onMessage: (event: MessageEvent) => void;
  onConnected: () => void;
  onDisconnected: () => void;
  notificationApi: typeof notification;
  tokenProvider: () => string;
  userCodeProvider: () => string;
  boundBeforeUnload: () => void;

  constructor(options: ImClientOptions = {}) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
    this.currentReconnectDelay = this.options.reconnectDelay;
    this.onMessage = options.onMessage || (() => null);
    this.onConnected = options.onConnected || (() => null);
    this.onDisconnected = options.onDisconnected || (() => null);
    this.notificationApi = options.notificationApi || notification;
    this.tokenProvider =
      options.tokenProvider || (() => getCacheValue<string>('accessToken') || '');
    this.userCodeProvider =
      options.userCodeProvider ||
      (() => getCacheValue<{ userCode?: string }>('userInfo')?.userCode || '');
    this.boundBeforeUnload = () => this.destroy();
  }

  getConnectHeaders(token = ''): StompHeaders {
    return {
      accessToken: token,
      'x-auth-token': token,
      Authorization: token ? `Bearer ${token}` : '',
    };
  }

  connect(): void {
    if (this.stompClient?.active && this.stompClient?.connected) return;
    const token = this.tokenProvider();
    if (!token) return;

    const wsEndpoint = resolveWsEndpoint(this.options.endpoint, token);
    this.shouldReconnect = true;
    this.stompClient = new Client({
      webSocketFactory: () => new SockJS(wsEndpoint),
      connectHeaders: this.getConnectHeaders(token),
      heartbeatIncoming: this.options.heartbeatIncoming,
      heartbeatOutgoing: this.options.heartbeatOutgoing,
      reconnectDelay: 0,
      onConnect: () => this.handleConnect(),
      onStompError: (frame) => this.handleStompError(frame),
      onWebSocketClose: () => this.handleSocketClose(),
      onWebSocketError: () => this.handleSocketClose(),
    });

    this.stompClient.activate();
    window.addEventListener('beforeunload', this.boundBeforeUnload);
  }

  handleConnect(): void {
    this.currentReconnectDelay = this.options.reconnectDelay;
    this.subscribeChannels();
    this.notifyOnline();
    this.onConnected();
  }

  handleStompError(frame: { headers?: Record<string, string> }): void {
    this.notificationApi.error({
      message: '即时通讯连接异常',
      description: frame?.headers?.message || 'IM 连接错误',
    });
  }

  handleSocketClose(): void {
    this.stompClient = null;
    this.onDisconnected();
    if (!this.shouldReconnect || this.reconnectTimer) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
      this.currentReconnectDelay = Math.min(
        this.currentReconnectDelay * 2,
        this.options.maxReconnectDelay,
      );
    }, this.currentReconnectDelay);
  }

  subscribeChannels(): void {
    if (!this.stompClient?.connected) return;
    this.stompClient.subscribe('/user/queue/messages', (frame: IMessage) => {
      this.handleIncomingMessage(safeJsonParse(frame.body));
    });
    this.stompClient.subscribe('/user/queue/errors', (frame: IMessage) => {
      const payload = safeJsonParse(frame.body);
      this.notificationApi.error({
        message: '即时通讯错误',
        description: String(payload.content || '未知错误'),
      });
    });
    this.stompClient.subscribe('/user/queue/receipts', (frame: IMessage) => {
      this.emitMessageEvent({ type: 'receipt', payload: safeJsonParse(frame.body) });
    });
    this.stompClient.subscribe('/topic/online', (frame: IMessage) => {
      this.emitMessageEvent({ type: 'online', payload: safeJsonParse(frame.body) });
    });
  }

  handleIncomingMessage(payload: Record<string, unknown> = {}): void {
    const currentUserCode = this.userCodeProvider();
    const sender = String(payload.sender ?? '');
    const msgType = String(payload.msgType ?? 'C');
    const isSelfMessage = sender && sender === currentUserCode;
    if (!isSelfMessage && ['C', 'G', 'S'].includes(msgType)) {
      this.notificationApi.info({
        message: `${String(payload.senderName || sender || '系统')} 发来新消息`,
        description: String(payload.content || ''),
      });
    }
    this.emitMessageEvent({ type: 'message', payload });
  }

  emitMessageEvent(event: MessageEvent): void {
    this.onMessage(event);
    this.messageListeners.forEach((listener) => listener(event));
  }

  addMessageListener(listener: MessageListener): () => void {
    this.messageListeners.add(listener);
    return () => this.removeMessageListener(listener);
  }

  removeMessageListener(listener: MessageListener): void {
    this.messageListeners.delete(listener);
  }

  publish(destination: string, body: Record<string, unknown> = {}): boolean {
    if (!this.stompClient?.connected) return false;
    this.stompClient.publish({ destination, body: JSON.stringify(body) });
    return true;
  }

  sendPrivateMessage({
    receiver,
    content,
    contentType = 'text',
    extraParams = '',
  }: Record<string, string> = {}): boolean {
    if (!receiver || !content) return false;
    return this.publish(`${MESSAGE_DESTINATIONS.privateSend}${receiver}`, {
      msgType: 'C',
      receiver,
      content,
      contentType,
      extraParams,
    });
  }

  sendGroupMessage({
    groupId,
    content,
    contentType = 'text',
    extraParams = '',
  }: Record<string, string> = {}): boolean {
    if (!groupId || !content) return false;
    return this.publish(`${MESSAGE_DESTINATIONS.groupSend}${groupId}`, {
      msgType: 'G',
      groupId,
      content,
      contentType,
      extraParams,
    });
  }

  markAsRead({ sender = '', groupId = '' }: Record<string, string> = {}): boolean {
    return this.publish(MESSAGE_DESTINATIONS.read, { sender, groupId });
  }

  notifyOnline(): void {
    this.publish(MESSAGE_DESTINATIONS.online, { msgType: 'O', content: 'online' });
  }

  notifyOffline(): void {
    this.publish(MESSAGE_DESTINATIONS.offline, { msgType: 'F', content: 'offline' });
  }

  disconnect(): void {
    this.shouldReconnect = false;
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.stompClient?.connected) {
      this.notifyOffline();
    }
    void this.stompClient?.deactivate();
    this.stompClient = null;
    this.messageListeners.clear();
    window.removeEventListener('beforeunload', this.boundBeforeUnload);
  }

  destroy(): void {
    this.disconnect();
  }
}

let client: ImClient | null = null;

export function initImClient(options?: ImClientOptions): ImClient {
  client = client ?? new ImClient(options);
  return client;
}

export function getImClient(): ImClient | null {
  return client;
}

export function destroyImClient(): void {
  client?.destroy();
  client = null;
}
