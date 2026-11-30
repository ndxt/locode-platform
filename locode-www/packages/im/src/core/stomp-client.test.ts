import { describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({
  options: undefined as Record<string, unknown> | undefined,
  socket: undefined as unknown,
}));
vi.mock('@stomp/stompjs', () => ({
  Client: class {
    active = false;
    connected = false;
    connectHeaders = {};
    constructor(readonly options: Record<string, unknown>) {
      state.options = options;
    }
    activate() {
      this.active = true;
      (this.options.beforeConnect as () => void)();
      state.socket = (this.options.webSocketFactory as () => unknown)();
    }
    deactivate() {
      this.active = false;
    }
  },
}));
vi.mock('sockjs-client', () => {
  throw new Error('Native transport must never import SockJS');
});
import { StompClient } from './stomp-client';
describe('injected native STOMP transport', () => {
  it('uses the native socket factory with the current token without evaluating window or SockJS', async () => {
    let token = 'first';
    const socket = {} as WebSocket;
    const factory = vi.fn(() => socket);
    const client = new StompClient({
      endpoint: 'ws://backend/apis/ws/websocket',
      tokenProvider: () => token,
      webSocketFactory: factory,
      forceBinaryWSFrames: true,
      appendMissingNULLonIncoming: true,
    });
    token = 'rotated';
    await client.connect();
    expect(factory).toHaveBeenCalledWith('rotated');
    expect(state.socket).toBe(socket);
    expect(state.options?.heartbeatOutgoing).toBe(15000);
    expect(state.options?.connectionTimeout).toBe(10000);
    expect(state.options?.forceBinaryWSFrames).toBe(true);
    expect(state.options?.appendMissingNULLonIncoming).toBe(true);
    const listener = vi.fn();
    client.addListener(listener);
    (state.options?.onWebSocketError as () => void)();
    expect(listener).toHaveBeenCalledWith({
      type: 'error',
      payload: { msgType: 'E', content: expect.any(String) },
    });
    client.disconnect();
  });
});
