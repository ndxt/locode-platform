import { imText } from '../i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import React from 'react';
import { createApi } from './api';
import { StompClient } from './stomp-client';
import {
  getConversationKey,
  getMessageAliases,
  getMessageClientId,
  getMessageTimestamp,
  uniqueMessages,
} from './message-utils';
import type {
  ConnectionProviderProps,
  Conversation,
  ConnectionContextValue,
  Message,
  SocketEvent,
} from '../types';

declare global {
  interface ImportMetaEnv {
    readonly VITE_IM_CONNECTION_ENABLED?: string;
  }

  interface ImportMeta {
    readonly env: ImportMetaEnv;
  }
}

const ConnectionContext = React.createContext<ConnectionContextValue | undefined>(undefined);
const SEND_CONFIRM_TIMEOUT = 8000;

function sendFeedbackKey({ groupId, receiver }: Message): string | undefined {
  if (groupId) return `G:${groupId}`;
  return receiver ? `C:${receiver}` : undefined;
}

function normalizeConversation(conversation: Conversation): Conversation {
  const raw = conversation as Record<string, unknown>;
  const field = (key: keyof Conversation) => raw[key] ?? raw[key.toLowerCase()];
  return {
    conversationType: String(field('conversationType') ?? ''),
    targetId: String(field('targetId') ?? ''),
    targetName: String(field('targetName') ?? ''),
    lastMsgContent: String(field('lastMsgContent') ?? ''),
    lastMsgTime: field('lastMsgTime') as Conversation['lastMsgTime'],
    lastMsgType: String(field('lastMsgType') ?? ''),
    unreadCount: Math.max(0, Number(field('unreadCount')) || 0),
  };
}

interface InboxState {
  messages: Message[];
  conversations: Conversation[];
  totalUnread: number;
}

/** A new login/tenant starts a fresh session, including in-flight callbacks and timers. */
export function ConnectionProvider(props: ConnectionProviderProps) {
  useCurrentLocale();
  const enabled = import.meta.env.VITE_IM_CONNECTION_ENABLED !== 'false' && props.enabled !== false;
  const identity = JSON.stringify([props.resetKey, props.currentUserCode, props.endpoint, enabled]);
  return <ConnectionSession key={identity} {...props} enabled={enabled} />;
}

function ConnectionSession({
  children,
  enabled = true,
  request,
  currentUserCode,
  endpoint,
  tokenProvider,
  onIncomingMessage,
  fileUrlResolver,
}: ConnectionProviderProps) {
  useCurrentLocale();
  const resolvedEnabled = enabled && Boolean(request) && Boolean(currentUserCode);
  const api = React.useMemo(
    () => (request ? createApi(request, fileUrlResolver) : undefined),
    [request, fileUrlResolver],
  );
  const [connected, setConnected] = React.useState(false);
  const [error, setError] = React.useState<string>();
  const [state, setState] = React.useState<InboxState>({
    messages: [],
    conversations: [],
    totalUnread: 0,
  });
  const stateRef = React.useRef(state);
  const socketRef = React.useRef<StompClient | null>(null);
  const activeKeyRef = React.useRef<string | undefined>(undefined);
  const seenRef = React.useRef(new Set<string>());
  const epochRef = React.useRef(0);
  const aliveRef = React.useRef(false);
  const revisionRef = React.useRef(0);
  const refreshIdRef = React.useRef(0);
  const pendingSendsRef = React.useRef(
    new Map<string, { conversationKey: string; timer: ReturnType<typeof setTimeout> }>(),
  );
  const readRequestsRef = React.useRef(new Set<string>());
  const readAgainRef = React.useRef(new Set<string>());
  const reconcileTimerRef = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const update = React.useCallback((change: (previous: InboxState) => InboxState) => {
    if (!aliveRef.current) return;
    stateRef.current = change(stateRef.current);
    setState(stateRef.current);
  }, []);
  const isReading = React.useCallback(
    (key: string) => activeKeyRef.current === key && document.visibilityState !== 'hidden',
    [],
  );

  const refreshConversations = React.useCallback(async () => {
    if (!api || !resolvedEnabled || !aliveRef.current) return;
    const epoch = epochRef.current;
    const requestId = ++refreshIdRef.current;
    const revision = revisionRef.current;
    try {
      const [rows, unread] = await Promise.all([api.listConversations(), api.getUnreadCount()]);
      if (!aliveRef.current || epoch !== epochRef.current || requestId !== refreshIdRef.current)
        return;
      // A snapshot requested before a live/read event must not overwrite the newer state.
      if (revision !== revisionRef.current) {
        void refreshConversations();
        return;
      }
      const total = Number(
        unread.totalUnreadCount ??
          Number(unread.chatUnreadCount ?? 0) + Number(unread.groupUnreadCount ?? 0),
      );
      update((previous) => ({
        ...previous,
        conversations: rows.map(normalizeConversation),
        totalUnread: Number.isFinite(total) ? Math.max(0, total) : 0,
      }));
    } catch (reason) {
      if (aliveRef.current && epoch === epochRef.current && requestId === refreshIdRef.current) {
        setError(
          reason instanceof Error ? reason.message : imText('chatConversationsFailedToLoad'),
        );
      }
    }
  }, [api, resolvedEnabled, update]);

  const markRead = React.useCallback(
    (key: string): boolean => {
      if (!api || !aliveRef.current || !isReading(key)) return false;
      if (readRequestsRef.current.has(key)) {
        readAgainRef.current.add(key);
        return true;
      }
      readRequestsRef.current.add(key);
      const epoch = epochRef.current;
      const type = key.slice(0, 1);
      const targetId = key.slice(2);
      const unreadAtStart =
        stateRef.current.conversations.find(
          (conversation) => `${conversation.conversationType}:${conversation.targetId}` === key,
        )?.unreadCount ?? 0;
      const operation = type === 'G' ? api.markGroupRead(targetId) : api.markChatRead(targetId);
      void operation
        .then(() => {
          if (!aliveRef.current || epoch !== epochRef.current) return;
          revisionRef.current += 1;
          update((previous) => {
            let cleared = 0;
            const conversations = previous.conversations.map((conversation) => {
              if (`${conversation.conversationType}:${conversation.targetId}` !== key)
                return conversation;
              cleared = Math.min(conversation.unreadCount ?? 0, unreadAtStart);
              return {
                ...conversation,
                unreadCount: Math.max(0, (conversation.unreadCount ?? 0) - cleared),
              };
            });
            return {
              ...previous,
              conversations,
              totalUnread: Math.max(0, previous.totalUnread - cleared),
            };
          });
          // Publish the read event as well so other online clients receive the receipt.
          if (isReading(key)) {
            if (type === 'G') socketRef.current?.markGroupRead(targetId);
            else socketRef.current?.markChatRead(targetId);
          }
          void refreshConversations();
        })
        .catch((reason) => {
          if (aliveRef.current && epoch === epochRef.current) {
            setError(
              reason instanceof Error ? reason.message : imText('theReadStatusCouldNotBeUpdated'),
            );
          }
        })
        .finally(() => {
          if (!aliveRef.current || epoch !== epochRef.current) return;
          readRequestsRef.current.delete(key);
          if (readAgainRef.current.delete(key)) markRead(key);
        });
      return true;
    },
    [api, isReading, refreshConversations, update],
  );

  const setActiveConversation = React.useCallback(
    (key?: string) => {
      activeKeyRef.current = key;
      if (key) markRead(key);
    },
    [markRead],
  );

  const takePendingSend = React.useCallback(
    (message: Message, conversationKey: string | undefined) => {
      const clientMsgId = getMessageClientId(message);
      if (!clientMsgId || !conversationKey) return undefined;
      const pending = pendingSendsRef.current.get(clientMsgId);
      if (pending?.conversationKey !== conversationKey) return undefined;
      clearTimeout(pending.timer);
      pendingSendsRef.current.delete(clientMsgId);
      return clientMsgId;
    },
    [],
  );

  const finishSend = React.useCallback(
    (clientMsgId: string, msgId?: string) => {
      update((previous) => {
        const pending = previous.messages.find(
          (message) => message.pending && getMessageClientId(message) === clientMsgId,
        );
        if (!pending) return previous;
        return {
          ...previous,
          messages: uniqueMessages([
            ...previous.messages,
            { ...pending, ...(msgId ? { msgId } : {}), pending: false, failed: !msgId },
          ]),
        };
      });
    },
    [update],
  );

  // Only history hydration calls this public method. It never changes unread counts.
  const mergeMessages = React.useCallback(
    (messages: Message[]) => {
      if (!aliveRef.current) return;
      for (const message of messages) {
        if (message.sender === currentUserCode)
          takePendingSend(message, getConversationKey(message, currentUserCode));
        for (const alias of getMessageAliases(message)) seenRef.current.add(alias);
      }
      update((previous) => ({
        ...previous,
        messages: uniqueMessages([...previous.messages, ...messages]),
      }));
    },
    [currentUserCode, takePendingSend, update],
  );

  const receiveMessage = React.useCallback(
    (message: Message, notify: boolean) => {
      if (!aliveRef.current) return;
      const key = getConversationKey(message, currentUserCode);
      if (!key) return;
      const aliases = getMessageAliases(message);
      const duplicate = aliases.some((alias) => seenRef.current.has(alias));
      aliases.forEach((alias) => seenRef.current.add(alias));
      const self = message.sender === currentUserCode;
      if (self && !message.pending) takePendingSend(message, key);
      const reading = isReading(key);
      const increment = !duplicate && !self && !reading ? 1 : 0;
      revisionRef.current += 1;
      update((previous) => {
        const conversations = [...previous.conversations];
        const index = conversations.findIndex(
          (conversation) => `${conversation.conversationType}:${conversation.targetId}` === key,
        );
        const existing = index >= 0 ? conversations[index] : undefined;
        const newer =
          !existing ||
          (getMessageTimestamp(message) ?? 0) >=
            (getMessageTimestamp({ sendTime: existing.lastMsgTime }) ?? 0);
        const conversation: Conversation = {
          ...existing,
          conversationType: key.slice(0, 1),
          targetId: key.slice(2),
          targetName:
            existing?.targetName ||
            (!self && message.msgType === 'C' ? message.senderName : undefined),
          ...(newer
            ? {
                lastMsgContent: message.content,
                lastMsgTime: message.sendTime,
                lastMsgType: message.contentType,
              }
            : {}),
          unreadCount: (existing?.unreadCount ?? 0) + increment,
        };
        if (index >= 0) conversations[index] = conversation;
        else conversations.push(conversation);
        conversations.sort(
          (a, b) =>
            (getMessageTimestamp({ sendTime: b.lastMsgTime }) ?? 0) -
            (getMessageTimestamp({ sendTime: a.lastMsgTime }) ?? 0),
        );
        return {
          messages: uniqueMessages([...previous.messages, message]),
          conversations,
          totalUnread: previous.totalUnread + increment,
        };
      });
      if (!duplicate && !self && reading) markRead(key);
      if (!duplicate && !self && !reading && notify) onIncomingMessage?.(message);
      // Reconcile bursts with the server, including messages already counted by a snapshot.
      clearTimeout(reconcileTimerRef.current);
      reconcileTimerRef.current = setTimeout(() => {
        void refreshConversations();
      }, 200);
    },
    [
      currentUserCode,
      isReading,
      markRead,
      onIncomingMessage,
      refreshConversations,
      takePendingSend,
      update,
    ],
  );

  const handleSocketEvent = React.useEffectEvent((event: SocketEvent) => {
    if (event.type === 'connected') {
      setConnected(true);
      setError(undefined);
      void refreshConversations();
      if (activeKeyRef.current) markRead(activeKeyRef.current);
    } else if (event.type === 'disconnected') {
      setConnected(false);
    } else if (event.type === 'error') {
      const reason = event.payload.content || imText('theChatServiceEncounteredAnError');
      if (!getMessageClientId(event.payload)) {
        setError(reason);
      } else {
        const clientMsgId = takePendingSend(event.payload, sendFeedbackKey(event.payload));
        if (clientMsgId) {
          finishSend(clientMsgId);
          setError(reason);
        }
      }
    } else if (event.type === 'message' || event.type === 'receipt') {
      if (event.payload.msgType === 'R') {
        const msgId = event.payload.msgId;
        if (msgId) {
          const clientMsgId = takePendingSend(event.payload, sendFeedbackKey(event.payload));
          if (clientMsgId) finishSend(clientMsgId, msgId);
        }
        void refreshConversations();
      } else {
        receiveMessage(event.payload, event.type === 'message');
      }
    }
  });
  const getToken = React.useEffectEvent(() => tokenProvider?.());
  const onVisible = React.useEffectEvent(() => {
    if (document.visibilityState === 'hidden') return;
    void refreshConversations();
    if (activeKeyRef.current) markRead(activeKeyRef.current);
  });

  React.useEffect(() => {
    aliveRef.current = true;
    const epoch = ++epochRef.current;
    if (!resolvedEnabled)
      return () => {
        aliveRef.current = false;
      };
    const socket = new StompClient({ endpoint, tokenProvider: () => getToken() });
    socketRef.current = socket;
    const unsubscribe = socket.addListener((event) => {
      if (aliveRef.current && epoch === epochRef.current) handleSocketEvent(event);
    });
    void refreshConversations();
    void socket.connect();
    const visible = () => onVisible();
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('focus', visible);
    return () => {
      aliveRef.current = false;
      epochRef.current += 1;
      unsubscribe();
      socket.disconnect();
      socketRef.current = null;
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('focus', visible);
      pendingSendsRef.current.forEach(({ timer }) => clearTimeout(timer));
      pendingSendsRef.current.clear();
      clearTimeout(reconcileTimerRef.current);
      readRequestsRef.current.clear();
      readAgainRef.current.clear();
    };
  }, [endpoint, resolvedEnabled, refreshConversations]);

  const send = React.useCallback(
    (type: 'C' | 'G', target: string, content: string, contentType = 'text') => {
      if (!aliveRef.current) return false;
      const clientMsgId = `im-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const extraParams = JSON.stringify({ clientMsgId });
      const sent =
        type === 'G'
          ? socketRef.current?.sendGroupMessage(target, content, contentType, { extraParams })
          : socketRef.current?.sendPrivateMessage(target, content, contentType, { extraParams });
      if (!sent) return false;
      receiveMessage(
        {
          msgType: type,
          clientMsgId,
          sender: currentUserCode,
          ...(type === 'G' ? { groupId: target } : { receiver: target }),
          content,
          contentType,
          sendTime: new Date().toISOString(),
          msgState: 'U',
          pending: true,
          extraParams,
        },
        false,
      );
      const timer = setTimeout(() => {
        pendingSendsRef.current.delete(clientMsgId);
        if (
          !aliveRef.current ||
          !stateRef.current.messages.some(
            (message) => getMessageClientId(message) === clientMsgId && message.pending,
          )
        )
          return;
        finishSend(clientMsgId);
        setError(imText('theServerDidNotConfirmTheMessage'));
      }, SEND_CONFIRM_TIMEOUT);
      pendingSendsRef.current.set(clientMsgId, { conversationKey: `${type}:${target}`, timer });
      return true;
    },
    [currentUserCode, finishSend, receiveMessage],
  );
  const sendPrivateMessage = React.useCallback(
    (target: string, content: string, contentType?: string) =>
      send('C', target, content, contentType),
    [send],
  );
  const sendGroupMessage = React.useCallback(
    (target: string, content: string, contentType?: string) =>
      send('G', target, content, contentType),
    [send],
  );
  const markChatRead = React.useCallback((target: string) => markRead(`C:${target}`), [markRead]);
  const markGroupRead = React.useCallback((target: string) => markRead(`G:${target}`), [markRead]);
  const clearError = React.useCallback(() => setError(undefined), []);
  const value = React.useMemo<ConnectionContextValue>(
    () => ({
      ...state,
      api,
      connected,
      enabled: resolvedEnabled,
      error,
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
      state,
      api,
      connected,
      resolvedEnabled,
      error,
      clearError,
      refreshConversations,
      mergeMessages,
      setActiveConversation,
      sendPrivateMessage,
      sendGroupMessage,
      markChatRead,
      markGroupRead,
    ],
  );
  return <ConnectionContext.Provider value={value}>{children}</ConnectionContext.Provider>;
}

export function useConnection(): ConnectionContextValue {
  const value = React.useContext(ConnectionContext);
  if (!value) throw new Error('IM ConnectionProvider is required');
  return value;
}

export function useOptionalConnection(): ConnectionContextValue | undefined {
  return React.useContext(ConnectionContext);
}
