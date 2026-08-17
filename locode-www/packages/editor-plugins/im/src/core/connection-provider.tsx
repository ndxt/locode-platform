import React from 'react';
import { createApi } from './api';
import { StompClient } from './stomp-client';
import { getConversationKey, getMessageClientId, uniqueMessages } from './message-utils';
import type {
  ConnectionProviderProps,
  Conversation,
  ConnectionContextValue,
  Message,
  SocketEvent,
} from '../types';

const ConnectionContext = React.createContext<ConnectionContextValue | undefined>(undefined);
const SEND_CONFIRM_TIMEOUT = 8000;

function getConversationTimestamp(value: Conversation['lastMsgTime']): number {
  if (value instanceof Date) {
    return value.getTime();
  }
  if (typeof value === 'number') {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function getConvField<K extends keyof Conversation>(
  conv: Conversation | undefined | null,
  camelKey: K,
  lowerKey: string,
): Conversation[K] | undefined {
  if (!conv) {
    return undefined;
  }
  const rec = conv as Record<string, unknown>;
  return (rec[camelKey] ?? rec[lowerKey]) as Conversation[K] | undefined;
}

function sortConversationsByLastMessage(conversations: Conversation[]): Conversation[] {
  return [...conversations].sort((left, right) => {
    const leftTime = getConversationTimestamp(
      getConvField(left, 'lastMsgTime', 'lastmsgtime') as Conversation['lastMsgTime'],
    );
    const rightTime = getConversationTimestamp(
      getConvField(right, 'lastMsgTime', 'lastmsgtime') as Conversation['lastMsgTime'],
    );
    const diff = rightTime - leftTime;
    if (diff !== 0) {
      return diff;
    }
    const leftKey = `${getConvField(left, 'conversationType', 'conversationtype') ?? ''}:${getConvField(left, 'targetId', 'targetid') ?? ''}`;
    const rightKey = `${getConvField(right, 'conversationType', 'conversationtype') ?? ''}:${getConvField(right, 'targetId', 'targetid') ?? ''}`;
    return rightKey.localeCompare(leftKey);
  });
}

export function ConnectionProvider({
  children,
  enabled = true,
  request,
  resetKey,
  currentUserCode,
  endpoint,
  tokenProvider,
  onIncomingMessage,
}: ConnectionProviderProps) {
  const socketRef = React.useRef<StompClient | null>(null);
  const activeConversationKeyRef = React.useRef<string | undefined>(undefined);
  const resolvedEnabled = enabled && Boolean(request);
  const api = React.useMemo(() => (request ? createApi(request) : undefined), [request]);
  const [connected, setConnected] = React.useState(false);
  const [error, setError] = React.useState<string | undefined>(undefined);
  const [messages, setMessages] = React.useState<Message[]>([]);
  const [conversations, setConversations] = React.useState<Conversation[]>([]);
  const [totalUnread, setTotalUnread] = React.useState(0);
  const messagesRef = React.useRef<Message[]>([]);
  const tokenProviderRef = React.useRef(tokenProvider);

  React.useEffect(() => {
    tokenProviderRef.current = tokenProvider;
  }, [tokenProvider]);

  React.useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const refreshConversations = React.useCallback(async () => {
    if (!api) {
      setConversations([]);
      setTotalUnread(0);
      return;
    }
    try {
      const [nextConversations, unreadCount] = await Promise.all([
        api.listConversations(),
        api.getUnreadCount(),
      ]);
      setConversations(nextConversations);
      const total =
        Number(unreadCount.totalUnreadCount) ||
        Number(unreadCount.chatUnreadCount) + Number(unreadCount.groupUnreadCount) ||
        0;
      setTotalUnread(Number.isFinite(total) ? total : 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : '即时通讯会话加载失败');
    }
  }, [api]);

  const mergeMessages = React.useCallback((nextMessages: Message[]) => {
    if (nextMessages.length === 0) {
      return;
    }
    setMessages((previous) => uniqueMessages([...previous, ...nextMessages]));
    setConversations((previous) => {
      let changed = false;
      const next = [...previous];
      const seenKeys = new Map<string, number>();
      // Pre-index existing conversations for dedup
      for (let i = 0; i < next.length; i++) {
        const convType = getConvField(next[i], 'conversationType', 'conversationtype') ?? '';
        const convTarget = getConvField(next[i], 'targetId', 'targetid') ?? '';
        const k = `${convType}:${convTarget}`;
        if (!seenKeys.has(k)) {
          seenKeys.set(k, i);
        }
      }
      for (const message of nextMessages) {
        const key = getConversationKey(message, currentUserCode);
        if (!key) {
          continue;
        }
        const [conversationType, targetId] = key.split(':', 2);
        const convKey = `${conversationType}:${targetId}`;
        // Use pre-built index for matching
        let index = seenKeys.get(convKey) ?? -1;
        // Fallback: search with getConvField in case key format differs
        if (index < 0) {
          index = next.findIndex(
            (conversation) => {
              const convType = getConvField(conversation, 'conversationType', 'conversationtype');
              const convTarget = getConvField(conversation, 'targetId', 'targetid');
              return convType === conversationType && convTarget === targetId;
            },
          );
        }
        const conversation = index >= 0 ? next[index] : undefined;
        const isSelf = message.sender === currentUserCode;
        const isActive = activeConversationKeyRef.current === key;
        const unreadCount = isSelf || isActive ? 0 : (conversation?.unreadCount ?? 0) + 1;
        const nextConversation: Conversation = {
          ...conversation,
          conversationType,
          targetId,
          ...(getConvField(conversation, 'targetName', 'targetname')?.trim()
            ? { targetName: getConvField(conversation, 'targetName', 'targetname')!.trim() }
            : isSelf
              ? {}
              : message.senderName?.trim()
                ? { targetName: message.senderName.trim() }
                : {}),
          lastMsgContent: message.content,
          lastMsgTime: message.sendTime,
          lastMsgType: message.contentType,
          unreadCount,
        };
        if (index >= 0) {
          next[index] = nextConversation;
        } else {
          next.push(nextConversation);
          seenKeys.set(convKey, next.length - 1);
        }
        changed = true;
      }
      return changed ? sortConversationsByLastMessage(next) : previous;
    });
    setTotalUnread((previous) => {
      const addCount = nextMessages.filter((message) => {
        const key = getConversationKey(message, currentUserCode);
        return (
          key &&
          key !== activeConversationKeyRef.current &&
          message.sender !== currentUserCode &&
          message.msgType !== 'R'
        );
      }).length;
      return previous + addCount;
    });
  }, [currentUserCode]);

  React.useEffect(() => {
    setMessages([]);
    setError(undefined);
    setConversations([]);
    setTotalUnread(0);
    activeConversationKeyRef.current = undefined;
  }, [resetKey]);

  const handleSocketEvent = React.useEffectEvent((event: SocketEvent) => {
    if (event.type === 'connected') {
      setConnected(true);
      setError(undefined);
      void refreshConversations();
      return;
    }
    if (event.type === 'disconnected') {
      setConnected(false);
      return;
    }
    if (event.type === 'error') {
      setError(event.payload.content || '即时通讯服务异常');
      return;
    }
    if (event.type !== 'message' && event.type !== 'receipt') {
      return;
    }
    if (event.type === 'receipt' && event.payload.msgType === 'R') {
      void refreshConversations();
      return;
    }
    if (
      event.type === 'message' &&
      event.payload.msgType !== 'R' &&
      event.payload.sender !== currentUserCode
    ) {
      onIncomingMessage?.(event.payload);
    }
    mergeMessages([event.payload]);
  });

  React.useEffect(() => {
    if (!resolvedEnabled) {
      setConnected(false);
      return;
    }

    const socket = new StompClient({
      endpoint,
      tokenProvider: () => tokenProviderRef.current?.(),
    });
    socketRef.current = socket;
    const unsubscribe = socket.addListener((event: SocketEvent) => {
      handleSocketEvent(event);
    });
    void socket.connect();

    return () => {
      unsubscribe();
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [
    endpoint,
    resolvedEnabled,
    resetKey,
  ]);

  const setActiveConversation = React.useCallback((conversationKey?: string | undefined) => {
    activeConversationKeyRef.current = conversationKey;
    if (!conversationKey) {
      return;
    }
    let clearedUnreadCount = 0;
    setConversations((previous) => {
      const next = previous.map((conversation) => {
        const convType = getConvField(conversation, 'conversationType', 'conversationtype');
        const convTarget = getConvField(conversation, 'targetId', 'targetid');
        const key = `${convType}:${convTarget}`;
        if (key !== conversationKey) {
          return conversation;
        }
        clearedUnreadCount = conversation.unreadCount ?? 0;
        return { ...conversation, unreadCount: 0 };
      });
      return next;
    });
    if (clearedUnreadCount > 0) {
      setTotalUnread((previous) => Math.max(0, previous - clearedUnreadCount));
    }
  }, []);

  const clearError = React.useCallback(() => {
    setError(undefined);
  }, []);

  const markChatRead = React.useCallback((sender: string) => {
    return socketRef.current?.markChatRead(sender) ?? false;
  }, []);

  const markGroupRead = React.useCallback((groupId: string) => {
    return socketRef.current?.markGroupRead(groupId) ?? false;
  }, []);

  const createLocalMessage = React.useCallback(
    (input: {
      msgType: 'C' | 'G';
      targetId: string;
      content: string;
      contentType: string;
      clientMsgId: string;
    }): Message => ({
      msgType: input.msgType,
      clientMsgId: input.clientMsgId,
      ...(input.msgType === 'G' ? { groupId: input.targetId } : { receiver: input.targetId }),
      ...(currentUserCode ? { sender: currentUserCode } : {}),
      content: input.content,
      contentType: input.contentType,
      sendTime: new Date().toISOString(),
      msgState: 'U',
      pending: true,
      extraParams: JSON.stringify({ clientMsgId: input.clientMsgId }),
    }),
    [currentUserCode],
  );

  const markUnconfirmedMessageFailed = React.useCallback((clientMsgId: string) => {
    window.setTimeout(() => {
      const hasPendingMessage = messagesRef.current.some(
        (message) => getMessageClientId(message) === clientMsgId && message.pending,
      );
      if (!hasPendingMessage) {
        return;
      }
      setMessages((previous) => {
        const next = previous.map((message) => {
          if (getMessageClientId(message) !== clientMsgId || !message.pending) {
            return message;
          }
          return {
            ...message,
            pending: false,
            failed: true,
          };
        });
        return next;
      });
      setError('消息未被服务端确认，请检查即时通讯连接后重试');
    }, SEND_CONFIRM_TIMEOUT);
  }, []);

  const sendPrivateMessage = React.useCallback(
    (receiver: string, content: string, contentType = 'text') => {
      const clientMsgId = `im-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const sent =
        socketRef.current?.sendPrivateMessage(receiver, content, contentType, {
          extraParams: JSON.stringify({ clientMsgId }),
        }) ?? false;
      if (sent) {
        mergeMessages([
          createLocalMessage({ msgType: 'C', targetId: receiver, content, contentType, clientMsgId }),
        ]);
        markUnconfirmedMessageFailed(clientMsgId);
      }
      return sent;
    },
    [createLocalMessage, markUnconfirmedMessageFailed, mergeMessages],
  );

  const sendGroupMessage = React.useCallback(
    (groupId: string, content: string, contentType = 'text') => {
      const clientMsgId = `im-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const sent =
        socketRef.current?.sendGroupMessage(groupId, content, contentType, {
          extraParams: JSON.stringify({ clientMsgId }),
        }) ?? false;
      if (sent) {
        mergeMessages([
          createLocalMessage({ msgType: 'G', targetId: groupId, content, contentType, clientMsgId }),
        ]);
        markUnconfirmedMessageFailed(clientMsgId);
      }
      return sent;
    },
    [createLocalMessage, markUnconfirmedMessageFailed, mergeMessages],
  );

  const value = React.useMemo<ConnectionContextValue>(
    () => ({
      ...(api ? { api } : {}),
      connected,
      enabled: resolvedEnabled,
      ...(error ? { error } : {}),
      conversations,
      messages,
      totalUnread,
      clearError,
      refreshConversations,
      mergeMessages,
      setActiveConversation,
      sendPrivateMessage,
      sendGroupMessage,
      markChatRead,
      markGroupRead,
    }),
    [
      api,
      clearError,
      connected,
      conversations,
      error,
      markChatRead,
      markGroupRead,
      messages,
      mergeMessages,
      refreshConversations,
      resolvedEnabled,
      sendGroupMessage,
      sendPrivateMessage,
      setActiveConversation,
      totalUnread,
    ],
  );

  return <ConnectionContext.Provider value={value}>{children}</ConnectionContext.Provider>;
}

export function useConnection(): ConnectionContextValue {
  const value = React.useContext(ConnectionContext);
  if (!value) {
    throw new Error('useConnection must be used within ConnectionProvider');
  }
  return value;
}

export function useOptionalConnection(): ConnectionContextValue | undefined {
  return React.useContext(ConnectionContext);
}
