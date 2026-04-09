import { useCallback, useEffect, useRef, useState } from 'react';
import type { PluginPersistenceService } from '@shenbi/editor-plugin-api';
import type { AgentDisplayMessage } from '../agent/types';

const PERSISTENCE_NAMESPACE = 'ai-chat-agent';
const PERSISTENCE_KEY = 'session';

interface StoredSessionState {
  messages?: AgentDisplayMessage[];
  conversationId?: string;
  thinkingEnabled?: boolean;
}

function createConversationId(): string {
  return `agent-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createMessageId(): string {
  return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function useAgentSession(persistence?: PluginPersistenceService) {
  const [messages, setMessages] = useState<AgentDisplayMessage[]>([]);
  const [conversationId, setConversationId] = useState(createConversationId());
  const [thinkingEnabled, setThinkingEnabled] = useState(false);
  const [hydrated, setHydrated] = useState(!persistence);
  const hasLocalChangesRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    if (!persistence) {
      setHydrated(true);
      return () => {
        cancelled = true;
      };
    }

    void persistence
      .getJSON<StoredSessionState>(PERSISTENCE_NAMESPACE, PERSISTENCE_KEY)
      .then((stored) => {
        if (cancelled || !stored || hasLocalChangesRef.current) {
          return;
        }
        setMessages(stored.messages ?? []);
        setConversationId(stored.conversationId ?? createConversationId());
        setThinkingEnabled(Boolean(stored.thinkingEnabled));
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) {
          setHydrated(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [persistence]);

  useEffect(() => {
    if (!persistence || !hydrated) {
      return;
    }
    void persistence
      .setJSON(PERSISTENCE_NAMESPACE, PERSISTENCE_KEY, {
        messages,
        conversationId,
        thinkingEnabled,
      } satisfies StoredSessionState)
      .catch(() => undefined);
  }, [conversationId, hydrated, messages, persistence, thinkingEnabled]);

  const addMessage = useCallback((message: Omit<AgentDisplayMessage, 'id' | 'timestamp'>) => {
    const id = createMessageId();
    hasLocalChangesRef.current = true;
    setMessages((previous) => [
      ...previous,
      {
        ...message,
        id,
        timestamp: Date.now(),
      },
    ]);
    return id;
  }, []);

  const updateMessage = useCallback(
    (id: string, updater: (previous: AgentDisplayMessage) => AgentDisplayMessage) => {
      hasLocalChangesRef.current = true;
      setMessages((previous) =>
        previous.map((message) => (message.id === id ? updater(message) : message)),
      );
    },
    [],
  );

  const updateThinkingEnabled = useCallback((next: boolean) => {
    hasLocalChangesRef.current = true;
    setThinkingEnabled(next);
  }, []);

  const clearSession = useCallback(() => {
    hasLocalChangesRef.current = true;
    setMessages([]);
    setConversationId(createConversationId());
  }, []);

  return {
    messages,
    conversationId,
    thinkingEnabled,
    setThinkingEnabled: updateThinkingEnabled,
    hydrated,
    addMessage,
    updateMessage,
    clearSession,
  };
}
