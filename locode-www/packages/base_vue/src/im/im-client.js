import SockJS from 'sockjs-client'
import { Client } from '@stomp/stompjs'
import { notification } from 'ant-design-vue'

const DEFAULT_OPTIONS = {
  endpoint: '/ws',
  heartbeatIncoming: 15000,
  heartbeatOutgoing: 15000,
  reconnectDelay: 2000,
  maxReconnectDelay: 20000,
}

const MESSAGE_DESTINATIONS = {
  privateSend: '/im/chat/send/',
  groupSend: '/im/chat/group/',
  read: '/im/chat/read',
  online: '/im/chat/online',
  offline: '/im/chat/offline',
}

function safeJsonParse(text) {
  if (!text) return {}
  try {
    return JSON.parse(text)
  } catch (e) {
    return { content: text, msgType: 'E' }
  }
}

function getWindow() {
  if (typeof window === 'undefined') return null
  return window
}

function getLocalStoreValue(key) {
  const win = getWindow()
  if (!win?.localStorage) return ''
  const raw = win.localStorage.getItem('locode2_store') || '{}'
  let cache = {}
  try {
    cache = JSON.parse(raw)
  } catch (e) {
    cache = {}
  }
  return key ? cache[key] : cache
}

export function resolveWsEndpoint(path = '/ws', token = '') {
  const safePath = path.startsWith('/') ? path : `/${path}`
  const wsUrl = new URL(safePath, getWindow()?.location?.origin || 'http://localhost')
  if (token) {
    wsUrl.searchParams.set('accessToken', token)
  }
  return wsUrl.toString()
}

export class ImClient {
  constructor(options = {}) {
    this.options = { ...DEFAULT_OPTIONS, ...options }
    this.stompClient = null
    this.shouldReconnect = true
    this.reconnectTimer = null
    this.currentReconnectDelay = this.options.reconnectDelay
    this.boundBeforeUnload = () => this.destroy()
    this.messageListeners = new Set()
    this.onMessage = this.options.onMessage || (() => null)
    this.onConnected = this.options.onConnected || (() => null)
    this.onDisconnected = this.options.onDisconnected || (() => null)
    this.notificationApi = this.options.notificationApi || notification
    this.clientFactory = this.options.clientFactory || ((config) => new Client(config))
    this.sockJsFactory = this.options.sockJsFactory || ((url) => new SockJS(url))
    this.tokenProvider = this.options.tokenProvider || (() => getLocalStoreValue('accessToken') || '')
    this.userCodeProvider =
      this.options.userCodeProvider || (() => getLocalStoreValue('userInfo')?.userCode || '')
  }

  getConnectHeaders(token = '') {
    return {
      accessToken: token,
      'x-auth-token': token,
      Authorization: token ? `Bearer ${token}` : '',
    }
  }

  connect() {
    if (this.stompClient?.active && this.stompClient?.connected) return
    const token = this.tokenProvider()
    if (!token) return

    const endpoint = this.options.endpoint
    const wsEndpoint = resolveWsEndpoint(endpoint, token)
    this.stompClient = this.clientFactory({
      webSocketFactory: () => this.sockJsFactory(wsEndpoint),
      connectHeaders: this.getConnectHeaders(token),
      heartbeatIncoming: this.options.heartbeatIncoming,
      heartbeatOutgoing: this.options.heartbeatOutgoing,
      reconnectDelay: 0,
      onConnect: () => this.handleConnect(),
      onStompError: (frame) => this.handleStompError(frame),
      onWebSocketClose: () => this.handleSocketClose(),
      onWebSocketError: () => this.handleSocketClose(),
    })

    this.stompClient.activate()
    getWindow()?.addEventListener('beforeunload', this.boundBeforeUnload)
  }

  handleConnect() {
    this.currentReconnectDelay = this.options.reconnectDelay
    this.subscribeChannels()
    this.notifyOnline()
    this.onConnected()
  }

  handleStompError(frame) {
    const content = frame?.headers?.message || 'IM 连接错误'
    this.notificationApi.error({
      message: '即时通讯连接异常',
      description: content,
    })
  }

  handleSocketClose() {
    this.stompClient = null
    this.onDisconnected()
    if (!this.shouldReconnect) return
    if (this.reconnectTimer) return
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.connect()
      this.currentReconnectDelay = Math.min(
        this.currentReconnectDelay * 2,
        this.options.maxReconnectDelay,
      )
    }, this.currentReconnectDelay)
  }

  subscribeChannels() {
    if (!this.stompClient?.connected) return
    this.stompClient.subscribe('/user/queue/messages', (frame) => {
      const payload = safeJsonParse(frame.body)
      this.handleIncomingMessage(payload)
    })
    this.stompClient.subscribe('/user/queue/errors', (frame) => {
      const payload = safeJsonParse(frame.body)
      this.notificationApi.error({
        message: '即时通讯错误',
        description: payload.content || '未知错误',
      })
    })
    this.stompClient.subscribe('/user/queue/receipts', (frame) => {
      const payload = safeJsonParse(frame.body)
      this.emitMessageEvent({ type: 'receipt', payload })
    })
    this.stompClient.subscribe('/topic/online', (frame) => {
      const payload = safeJsonParse(frame.body)
      this.emitMessageEvent({ type: 'online', payload })
    })
  }

  handleIncomingMessage(payload = {}) {
    const currentUserCode = this.userCodeProvider()
    const { sender, senderName, content, msgType = 'C' } = payload
    const isSelfMessage = sender && sender === currentUserCode
    if (!isSelfMessage && ['C', 'G', 'S'].includes(msgType)) {
      this.notificationApi.info({
        message: `${senderName || sender || '系统'} 发来新消息`,
        description: content || '',
      })
    }
    this.emitMessageEvent({ type: 'message', payload })
  }

  emitMessageEvent(event) {
    this.onMessage(event)
    this.messageListeners.forEach((listener) => {
      listener(event)
    })
  }

  addMessageListener(listener) {
    if (typeof listener !== 'function') return () => null
    this.messageListeners.add(listener)
    return () => this.removeMessageListener(listener)
  }

  removeMessageListener(listener) {
    this.messageListeners.delete(listener)
  }

  publish(destination, body = {}) {
    if (!this.stompClient?.connected) return false
    this.stompClient.publish({
      destination,
      body: JSON.stringify(body),
    })
    return true
  }

  sendPrivateMessage({ receiver, content, contentType = 'text', extraParams = '' } = {}) {
    if (!receiver || !content) return false
    return this.publish(`${MESSAGE_DESTINATIONS.privateSend}${receiver}`, {
      msgType: 'C',
      receiver,
      content,
      contentType,
      extraParams,
    })
  }

  sendGroupMessage({ groupId, content, contentType = 'text', extraParams = '' } = {}) {
    if (!groupId || !content) return false
    return this.publish(`${MESSAGE_DESTINATIONS.groupSend}${groupId}`, {
      msgType: 'G',
      groupId,
      content,
      contentType,
      extraParams,
    })
  }

  markAsRead({ sender = '', groupId = '' } = {}) {
    return this.publish(MESSAGE_DESTINATIONS.read, { sender, groupId })
  }

  notifyOnline() {
    this.publish(MESSAGE_DESTINATIONS.online, { msgType: 'O', content: 'online' })
  }

  notifyOffline() {
    this.publish(MESSAGE_DESTINATIONS.offline, { msgType: 'F', content: 'offline' })
  }

  disconnect() {
    this.shouldReconnect = false
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.stompClient?.connected) {
      this.notifyOffline()
    }
    this.stompClient?.deactivate()
    this.stompClient = null
    this.messageListeners.clear()
    getWindow()?.removeEventListener('beforeunload', this.boundBeforeUnload)
  }

  destroy() {
    this.disconnect()
  }
}
