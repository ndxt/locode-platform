import { Client, type IMessage, type StompHeaders, type StompSubscription } from '@stomp/stompjs';
import { getAccessToken, resolveLocodeApiPrefix } from '../../../../locode-shell/src/locode/client';
import type { ImMessage } from './types';

export type ImSocketEvent =
  | { type: 'connected' }
  | { type: 'disconnected' }
  | { type: 'message'; payload: ImMessage }
  | { type: 'receipt'; payload: ImMessage }
  | { type: 'online'; payload: ImMessage }
  | { type: 'error'; payload: ImMessage };

type ImSocketListener = (event: ImSocketEvent) => void;
interface SockJsFactory {
  new (url: string, reserved?: unknown, options?: unknown): WebSocket;
  (url: string, reserved?: unknown, options?: unknown): WebSocket;
}

interface ImStompClientOptions {
  tokenProvider?: (() => string | undefined) | undefined;
  endpoint?: string | undefined;
}

const DESTINATIONS = {
  privateSend: '/im/chat/send/',
  groupSend: '/im/chat/group/',
  read: '/im/chat/read',
  online: '/im/chat/online',
  offline: '/im/chat/offline',
};
const SOCKJS_TRANSPORTS = ['xhr-streaming', 'xhr-polling'];

let sockJsFactoryPromise: Promise<SockJsFactory> | undefined;

function ensureSockJsBrowserGlobal(): void {
  const browserGlobal = globalThis as typeof globalThis & { global?: typeof globalThis };
  browserGlobal.global ??= globalThis;
}

function loadSockJsFactory(): Promise<SockJsFactory> {
  ensureSockJsBrowserGlobal();
  sockJsFactoryPromise ??= import('sockjs-client').then((module) => {
    const loaded = module as unknown as { default?: SockJsFactory } & SockJsFactory;
    return loaded.default ?? (loaded as SockJsFactory);
  });
  return sockJsFactoryPromise;
}

function safeJsonParse(text?: string): ImMessage {
  if (!text) {
    return { msgType: 'E', content: '' };
  }
  try {
    return JSON.parse(text) as ImMessage;
  } catch {
    return { msgType: 'E', content: text };
  }
}

function resolveEndpoint(endpoint?: string, token?: string): string {
  const apiPrefix = endpoint?.trim() || `${resolveLocodeApiPrefix()}/ws`;
  const url = new URL(apiPrefix, window.location.origin);
  if (token) {
    url.searchParams.set('accessToken', token);
  }
  return url.toString();
}

function buildConnectHeaders(token?: string): StompHeaders {
  if (!token) {
    return {};
  }
  return {
    accessToken: token,
    'x-auth-token': token,
    Authorization: `Bearer ${token}`,
  };
}

export class ImStompClient {
  private client: Client | null = null;
  private connectSeq = 0;
  private subscriptions: StompSubscription[] = [];
  private listeners = new Set<ImSocketListener>();

  constructor(private readonly options: ImStompClientOptions = {}) {}

  get connected(): boolean {
    return this.client?.connected === true;
  }

  addListener(listener: ImSocketListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async connect(): Promise<void> {
    if (this.client?.active) {
      return;
    }
    const connectSeq = ++this.connectSeq;
    const token = this.options.tokenProvider?.() ?? getAccessToken();
    const endpoint = resolveEndpoint(this.options.endpoint, token);
    let SockJS: SockJsFactory;
    try {
      SockJS = await loadSockJsFactory();
    } catch {
      this.emit({
        type: 'error',
        payload: {
          msgType: 'E',
          content: '即时通讯客户端加载失败',
        },
      });
      return;
    }
    if (connectSeq !== this.connectSeq || this.client?.active) {
      return;
    }
    this.client = new Client({
      webSocketFactory: () => new SockJS(endpoint, undefined, { transports: SOCKJS_TRANSPORTS }),
      connectHeaders: buildConnectHeaders(token),
      heartbeatIncoming: 15000,
      heartbeatOutgoing: 15000,
      reconnectDelay: 3000,
      onConnect: () => {
        this.subscribeChannels();
        this.publish(DESTINATIONS.online, { msgType: 'O' });
        this.emit({ type: 'connected' });
      },
      onDisconnect: () => this.emit({ type: 'disconnected' }),
      onWebSocketClose: () => this.emit({ type: 'disconnected' }),
      onStompError: (frame) => {
        this.emit({
          type: 'error',
          payload: {
            msgType: 'E',
            content: frame.headers.message || '即时通讯连接异常',
          },
        });
      },
    });
    this.client.activate();
  }

  disconnect(): void {
    this.connectSeq += 1;
    if (this.client?.connected) {
      this.publish(DESTINATIONS.offline, { msgType: 'F' });
    }
    this.subscriptions.forEach((subscription) => subscription.unsubscribe());
    this.subscriptions = [];
    void this.client?.deactivate();
    this.client = null;
    this.listeners.clear();
  }

  sendPrivateMessage(receiver: string, content: string, contentType = 'text'): boolean {
    if (!receiver || !content.trim()) {
      return false;
    }
    return this.publish(`${DESTINATIONS.privateSend}${receiver}`, {
      msgType: 'C',
      receiver,
      content,
      contentType,
    });
  }

  sendGroupMessage(groupId: string, content: string, contentType = 'text'): boolean {
    if (!groupId || !content.trim()) {
      return false;
    }
    return this.publish(`${DESTINATIONS.groupSend}${groupId}`, {
      msgType: 'G',
      groupId,
      content,
      contentType,
    });
  }

  markChatRead(sender: string): boolean {
    return this.publish(DESTINATIONS.read, { sender });
  }

  markGroupRead(groupId: string): boolean {
    return this.publish(DESTINATIONS.read, { groupId });
  }

  private subscribeChannels(): void {
    if (!this.client?.connected) {
      return;
    }
    this.subscriptions.forEach((subscription) => subscription.unsubscribe());
    this.subscriptions = [
      this.client.subscribe('/user/queue/messages', (frame: IMessage) => {
        this.emit({ type: 'message', payload: safeJsonParse(frame.body) });
      }),
      this.client.subscribe('/user/queue/receipts', (frame: IMessage) => {
        this.emit({ type: 'receipt', payload: safeJsonParse(frame.body) });
      }),
      this.client.subscribe('/user/queue/errors', (frame: IMessage) => {
        this.emit({ type: 'error', payload: safeJsonParse(frame.body) });
      }),
      this.client.subscribe('/topic/online', (frame: IMessage) => {
        this.emit({ type: 'online', payload: safeJsonParse(frame.body) });
      }),
    ];
  }

  private publish(destination: string, body: Record<string, unknown>): boolean {
    if (!this.client?.connected) {
      return false;
    }
    this.client.publish({ destination, body: JSON.stringify(body) });
    return true;
  }

  private emit(event: ImSocketEvent): void {
    this.listeners.forEach((listener) => listener(event));
  }
}
