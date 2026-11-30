import { imText } from '../i18n';
import { Client, type IMessage, type StompHeaders, type StompSubscription } from '@stomp/stompjs';
import type {
  Message,
  SockJsFactory,
  SocketEvent,
  SocketListener,
  StompClientOptions,
} from '../types';

const DESTINATIONS = {
  privateSend: '/im/chat/send/',
  groupSend: '/im/chat/group/',
  read: '/im/chat/read',
  online: '/im/chat/online',
  offline: '/im/chat/offline',
};
const SOCKJS_TRANSPORTS = ['websocket']; // 降级策略 > 'xhr-streaming', 'xhr-polling'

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

function safeJsonParse(text?: string): Message {
  if (!text) {
    return { msgType: 'E', content: '' };
  }
  try {
    return JSON.parse(text) as Message;
  } catch {
    return { msgType: 'E', content: text };
  }
}

function resolveEndpoint(endpoint?: string, token?: string): string {
  const apiPrefix = endpoint?.trim() || '/apis/ws';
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

export class StompClient {
  private client: Client | null = null;
  private connectSeq = 0;
  private subscriptions: StompSubscription[] = [];
  private listeners = new Set<SocketListener>();

  constructor(private readonly options: StompClientOptions = {}) {}

  get connected(): boolean {
    return this.client?.connected === true;
  }

  addListener(listener: SocketListener): () => void {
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
    let SockJS: SockJsFactory | undefined;
    try {
      if (!this.options.webSocketFactory) SockJS = await loadSockJsFactory();
    } catch {
      this.emit({
        type: 'error',
        payload: {
          msgType: 'E',
          content: imText('theChatClientFailedToLoad'),
        },
      });
      return;
    }
    if (connectSeq !== this.connectSeq || this.client?.active) {
      return;
    }
    this.client = new Client({
      webSocketFactory: () => {
        if (this.options.webSocketFactory)
          return this.options.webSocketFactory(this.options.tokenProvider?.());
        if (!SockJS) throw new Error(imText('theChatClientFailedToLoad'));
        return new SockJS(
          resolveEndpoint(this.options.endpoint, this.options.tokenProvider?.()),
          undefined,
          { transports: SOCKJS_TRANSPORTS },
        );
      },
      beforeConnect: () => {
        if (this.client)
          this.client.connectHeaders = buildConnectHeaders(this.options.tokenProvider?.());
      },
      heartbeatIncoming: 15000,
      heartbeatOutgoing: 15000,
      connectionTimeout: 10000,
      forceBinaryWSFrames: this.options.forceBinaryWSFrames ?? false,
      appendMissingNULLonIncoming: this.options.appendMissingNULLonIncoming ?? false,
      reconnectDelay: 3000,
      onConnect: () => {
        this.subscribeChannels();
        this.publish(DESTINATIONS.online, { msgType: 'O' });
        this.emit({ type: 'connected' });
      },
      onDisconnect: () => this.emit({ type: 'disconnected' }),
      onWebSocketClose: () => this.emit({ type: 'disconnected' }),
      onWebSocketError: () =>
        this.emit({
          type: 'error',
          payload: { msgType: 'E', content: imText('theChatConnectionEncounteredAnError') },
        }),
      onStompError: (frame) => {
        this.emit({
          type: 'error',
          payload: {
            msgType: 'E',
            content: frame.headers.message || imText('theChatConnectionEncounteredAnError'),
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

  sendPrivateMessage(
    receiver: string,
    content: string,
    contentType = 'text',
    extra?: Record<string, unknown>,
  ): boolean {
    if (!receiver || !content.trim()) {
      return false;
    }
    return this.publish(`${DESTINATIONS.privateSend}${receiver}`, {
      msgType: 'C',
      receiver,
      content,
      contentType,
      ...extra,
    });
  }

  sendGroupMessage(
    groupId: string,
    content: string,
    contentType = 'text',
    extra?: Record<string, unknown>,
  ): boolean {
    if (!groupId || !content.trim()) {
      return false;
    }
    return this.publish(`${DESTINATIONS.groupSend}${groupId}`, {
      msgType: 'G',
      groupId,
      content,
      contentType,
      ...extra,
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
      console.warn('[IM STOMP] publish failed: client not connected, destination=', destination);
      return false;
    }

    this.client.publish({ destination, body: JSON.stringify(body) });
    return true;
  }

  private emit(event: SocketEvent): void {
    this.listeners.forEach((listener) => listener(event));
  }
}
