import SockJS from 'sockjs-client';
import { Client, IMessage } from '@stomp/stompjs';
import type { ImMessage } from '../types/im';

type MessageHandler = (msg: ImMessage) => void;
type OnlineHandler = (msg: ImMessage) => void;

const MAX_RECONNECT = 10;

class ImClient {
  private client: Client;
  private reconnectCount = 0;
  private onMessageHandler?: MessageHandler;
  private onReceiptHandler?: MessageHandler;
  private onErrorHandler?: MessageHandler;
  private onOnlineHandler?: OnlineHandler;

  constructor(private baseUrl: string, private token?: string) {
    this.client = this.createClient();
  }

  private createClient(): Client {
    const wsUrl = this.token
      ? `${this.baseUrl}/apis/im/ws?accessToken=${encodeURIComponent(this.token)}`
      : `${this.baseUrl}/apis/im/ws`;
    return new Client({
      webSocketFactory: () => new SockJS(wsUrl),
      reconnectDelay: 0, // 手动控制重连
      onConnect: this.onConnected.bind(this),
      onDisconnect: this.onDisconnected.bind(this),
      onStompError: (frame) => {
        console.error('[IM] STOMP error:', frame);
      },
    });
  }

  private onConnected() {
    console.log('[IM] 连接成功');
    this.reconnectCount = 0;

    this.client.subscribe('/user/queue/messages', (frame: IMessage) => {
      const msg: ImMessage = JSON.parse(frame.body) as ImMessage;
      this.onMessageHandler?.(msg);
    });

    this.client.subscribe('/user/queue/receipts', (frame: IMessage) => {
      const msg: ImMessage = JSON.parse(frame.body) as ImMessage;
      this.onReceiptHandler?.(msg);
    });

    this.client.subscribe('/user/queue/errors', (frame: IMessage) => {
      const msg: ImMessage = JSON.parse(frame.body) as ImMessage;
      console.error('[IM] 服务端错误:', msg.content);
      this.onErrorHandler?.(msg);
    });

    this.client.subscribe('/topic/online', (frame: IMessage) => {
      const msg: ImMessage = JSON.parse(frame.body) as ImMessage;
      this.onOnlineHandler?.(msg);
    });

    this.client.publish({
      destination: '/im/chat/online',
      body: JSON.stringify({ msgType: 'O' }),
    });
  }

  private onDisconnected() {
    console.log('[IM] 连接断开');
    this.scheduleReconnect();
  }

  private scheduleReconnect() {
    if (this.reconnectCount >= MAX_RECONNECT) {
      console.warn('[IM] 已达最大重连次数，停止重连');
      return;
    }
    this.reconnectCount++;
    const delay = Math.min(1000 * 2 ** (this.reconnectCount - 1), 30000);
    console.log(`[IM] ${delay}ms 后进行第 ${this.reconnectCount} 次重连...`);
    setTimeout(() => {
      if (!this.client.active) {
        this.client.activate();
      }
    }, delay);
  }

  connect() {
    this.client.activate();
  }

  disconnect() {
    if (this.client.connected) {
      this.client.publish({
        destination: '/im/chat/offline',
        body: JSON.stringify({ msgType: 'F' }),
      });
    }
    this.reconnectCount = MAX_RECONNECT; // 阻止自动重连
    void this.client.deactivate();
  }

  sendChatMessage(receiver: string, content: string, contentType = 'text') {
    this.client.publish({
      destination: `/im/chat/send/${receiver}`,
      body: JSON.stringify({ msgType: 'C', contentType, content }),
    });
  }

  onMessage(handler: MessageHandler) {
    this.onMessageHandler = handler;
  }

  onReceipt(handler: MessageHandler) {
    this.onReceiptHandler = handler;
  }

  onError(handler: MessageHandler) {
    this.onErrorHandler = handler;
  }

  onOnline(handler: OnlineHandler) {
    this.onOnlineHandler = handler;
  }

  get connected() {
    return this.client.connected;
  }
}

export function createImClient(token?: string) {
  return new ImClient(window.location.origin, token);
}
