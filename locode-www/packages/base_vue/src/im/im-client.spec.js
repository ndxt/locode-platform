import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ImClient } from './im-client'

function createMockStompClient() {
  const callbacks = {}
  const client = {
    active: false,
    connected: false,
    activate: vi.fn(() => {
      client.active = true
    }),
    deactivate: vi.fn(() => {
      client.active = false
      client.connected = false
    }),
    subscribe: vi.fn((destination, cb) => {
      callbacks[destination] = cb
      return { unsubscribe: vi.fn() }
    }),
    publish: vi.fn(),
  }
  return { client, callbacks }
}

describe('ImClient', () => {
  let addEventListener
  let removeEventListener

  beforeEach(() => {
    vi.useFakeTimers()
    addEventListener = vi.fn()
    removeEventListener = vi.fn()
    global.window = {
      location: { origin: 'http://localhost:8080' },
      addEventListener,
      removeEventListener,
    }
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    delete global.window
  })

  it('should connect with accessToken, subscribe channels, notify new message, reconnect and cleanup', () => {
    const notificationApi = {
      info: vi.fn(),
      error: vi.fn(),
    }
    const stompInstances = []
    const callbackInstances = []
    const clientFactory = vi.fn((config) => {
      const { client, callbacks } = createMockStompClient()
      client.__config = config
      stompInstances.push(client)
      callbackInstances.push(callbacks)
      return client
    })
    const sockJsFactory = vi.fn(() => ({}))
    const tokenProvider = vi.fn(() => 'test-access-token')
    const userCodeProvider = vi.fn(() => 'U0001')
    const imClient = new ImClient({
      endpoint: '/ws',
      reconnectDelay: 1000,
      maxReconnectDelay: 5000,
      notificationApi,
      clientFactory,
      sockJsFactory,
      tokenProvider,
      userCodeProvider,
    })

    imClient.connect()

    expect(clientFactory).toHaveBeenCalledTimes(1)
    expect(stompInstances[0].activate).toHaveBeenCalledTimes(1)
    const firstConfig = stompInstances[0].__config
    expect(firstConfig.connectHeaders.accessToken).toBe('test-access-token')
    expect(firstConfig.connectHeaders['x-auth-token']).toBe('test-access-token')
    expect(firstConfig.connectHeaders.Authorization).toBe('Bearer test-access-token')
    firstConfig.webSocketFactory()
    expect(sockJsFactory).toHaveBeenCalledWith('http://localhost:8080/ws?accessToken=test-access-token')
    expect(addEventListener).toHaveBeenCalledWith('beforeunload', expect.any(Function))

    stompInstances[0].connected = true
    firstConfig.onConnect()
    expect(stompInstances[0].subscribe).toHaveBeenCalledWith('/user/queue/messages', expect.any(Function))
    expect(stompInstances[0].subscribe).toHaveBeenCalledWith('/user/queue/errors', expect.any(Function))
    expect(stompInstances[0].subscribe).toHaveBeenCalledWith('/user/queue/receipts', expect.any(Function))
    expect(stompInstances[0].subscribe).toHaveBeenCalledWith('/topic/online', expect.any(Function))
    expect(stompInstances[0].publish).toHaveBeenCalledWith({
      destination: '/im/chat/online',
      body: JSON.stringify({ msgType: 'O', content: 'online' }),
    })

    callbackInstances[0]['/user/queue/messages']({
      body: JSON.stringify({
        msgType: 'C',
        sender: 'U0002',
        senderName: '张三',
        content: '你好',
      }),
    })
    expect(notificationApi.info).toHaveBeenCalledTimes(1)

    callbackInstances[0]['/user/queue/messages']({
      body: JSON.stringify({
        msgType: 'C',
        sender: 'U0001',
        senderName: '自己',
        content: '回显消息',
      }),
    })
    expect(notificationApi.info).toHaveBeenCalledTimes(1)

    firstConfig.onWebSocketClose()
    vi.advanceTimersByTime(1000)
    expect(clientFactory).toHaveBeenCalledTimes(2)

    const secondConfig = stompInstances[1].__config
    stompInstances[1].connected = true
    secondConfig.onConnect()
    imClient.sendPrivateMessage({ receiver: 'U0003', content: 'hello' })
    expect(stompInstances[1].publish).toHaveBeenCalledWith({
      destination: '/im/chat/send/U0003',
      body: JSON.stringify({
        msgType: 'C',
        receiver: 'U0003',
        content: 'hello',
        contentType: 'text',
        extraParams: '',
      }),
    })

    imClient.destroy()
    expect(stompInstances[1].publish).toHaveBeenCalledWith({
      destination: '/im/chat/offline',
      body: JSON.stringify({ msgType: 'F', content: 'offline' }),
    })
    expect(stompInstances[1].deactivate).toHaveBeenCalledTimes(1)
    expect(removeEventListener).toHaveBeenCalledWith('beforeunload', expect.any(Function))
  })
})
