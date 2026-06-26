import React from 'react';
import { createImApi, type BackendRequest, type ImApi } from './im-api';
import { ImStompClient, type ImSocketEvent } from './im-stomp-client';
import { uniqueImMessages } from './message-utils';
import type { ImMessage } from './types';

interface ImConnectionContextValue {
  api?: ImApi | undefined;
  connected: boolean;
  enabled: boolean;
  error?: string | undefined;
  messages: ImMessage[];
  clearError: () => void;
  mergeMessages: (messages: ImMessage[]) => void;
  sendPrivateMessage: (receiver: string, content: string, contentType?: string) => boolean;
  sendGroupMessage: (groupId: string, content: string, contentType?: string) => boolean;
  markChatRead: (sender: string) => boolean;
  markGroupRead: (groupId: string) => boolean;
}

interface ImConnectionProviderProps {
  children: React.ReactNode;
  enabled?: boolean | undefined;
  request?: BackendRequest | undefined;
  resetKey?: string | undefined;
}

const ImConnectionContext = React.createContext<ImConnectionContextValue | undefined>(undefined);

export function ImConnectionProvider({
  children,
  enabled = true,
  request,
  resetKey,
}: ImConnectionProviderProps) {
  const socketRef = React.useRef<ImStompClient | null>(null);
  const resolvedEnabled = enabled && Boolean(request);
  const api = React.useMemo(() => (request ? createImApi(request) : undefined), [request]);
  const [connected, setConnected] = React.useState(false);
  const [error, setError] = React.useState<string | undefined>(undefined);
  const [messages, setMessages] = React.useState<ImMessage[]>([]);

  const mergeMessages = React.useCallback((nextMessages: ImMessage[]) => {
    if (nextMessages.length === 0) {
      return;
    }
    setMessages((previous) => uniqueImMessages([...previous, ...nextMessages]));
  }, []);

  React.useEffect(() => {
    setMessages([]);
    setError(undefined);
  }, [resetKey]);

  React.useEffect(() => {
    if (!resolvedEnabled) {
      setConnected(false);
      return;
    }

    const socket = new ImStompClient();
    socketRef.current = socket;
    const unsubscribe = socket.addListener((event: ImSocketEvent) => {
      if (event.type === 'connected') {
        setConnected(true);
        setError(undefined);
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
      if (event.type !== 'message') {
        return;
      }
      mergeMessages([event.payload]);
    });
    void socket.connect();

    return () => {
      unsubscribe();
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [mergeMessages, resolvedEnabled, resetKey]);

  const value = React.useMemo<ImConnectionContextValue>(
    () => ({
      ...(api ? { api } : {}),
      connected,
      enabled: resolvedEnabled,
      ...(error ? { error } : {}),
      messages,
      clearError: () => setError(undefined),
      mergeMessages,
      sendPrivateMessage: (receiver, content, contentType) =>
        socketRef.current?.sendPrivateMessage(receiver, content, contentType) ?? false,
      sendGroupMessage: (groupId, content, contentType) =>
        socketRef.current?.sendGroupMessage(groupId, content, contentType) ?? false,
      markChatRead: (sender) => socketRef.current?.markChatRead(sender) ?? false,
      markGroupRead: (groupId) => socketRef.current?.markGroupRead(groupId) ?? false,
    }),
    [api, connected, error, messages, mergeMessages, resolvedEnabled],
  );

  return <ImConnectionContext.Provider value={value}>{children}</ImConnectionContext.Provider>;
}

export function useImConnection(): ImConnectionContextValue {
  const value = React.useContext(ImConnectionContext);
  if (!value) {
    throw new Error('useImConnection must be used within ImConnectionProvider');
  }
  return value;
}
