import { useCallback, useEffect, useRef, useState } from 'react';
import type { PluginPersistenceService } from '@shenbi/editor-plugin-api';
import type {
  AgentConfirmationRequestMessage,
  AgentDisplayMessage,
  AgentStatusLogMessage,
  AgentSummaryFileChange,
  AgentTurnSummary,
  AgentTurnSummaryMessage,
} from '../agent/types';

const PERSISTENCE_NAMESPACE = 'ai-chat-agent';
const PERSISTENCE_KEY = 'session';

interface StoredSessionState {
  version?: 2;
  messages?: AgentDisplayMessage[];
  conversationId?: string;
  thinkingEnabled?: boolean;
}

interface LegacyStoredMessage {
  id?: unknown;
  role?: unknown;
  content?: unknown;
  timestamp?: unknown;
  turnSummary?: unknown;
}

type AgentMessageDraft = {
  [K in AgentDisplayMessage['kind']]: Omit<Extract<AgentDisplayMessage, { kind: K }>, 'id' | 'timestamp'>;
}[AgentDisplayMessage['kind']];

function createConversationId(): string {
  return `agent-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createMessageId(): string {
  return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeTimestamp(timestamp: unknown): number {
  return typeof timestamp === 'number' && Number.isFinite(timestamp) ? timestamp : Date.now();
}

function normalizeFileChanges(value: unknown): AgentSummaryFileChange[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') {
      return [];
    }
    const fileId = typeof (item as { fileId?: unknown }).fileId === 'string'
      ? (item as { fileId: string }).fileId
      : '';
    const name = typeof (item as { name?: unknown }).name === 'string'
      ? (item as { name: string }).name
      : '';
    const docType = (item as { docType?: unknown }).docType;
    const change = (item as { change?: unknown }).change;
    if (!fileId || !name) {
      return [];
    }
    return [{
      fileId,
      name,
      docType: docType === 'page' || docType === 'api' || docType === 'model' ? docType : 'unknown',
      change: change === 'created' || change === 'modified' || change === 'deleted' ? change : 'modified',
    }];
  });
}

function normalizeTurnSummary(value: unknown): AgentTurnSummary | undefined {
  if (!value || typeof value !== 'object') {
    return undefined;
  }
  const status = (value as { status?: unknown }).status;
  const stageLabel = (value as { stageLabel?: unknown }).stageLabel;
  const outcome = (value as { outcome?: unknown }).outcome;
  const nextSuggestions = (value as { nextSuggestions?: unknown }).nextSuggestions;
  const notice = (value as { notice?: unknown }).notice;
  const debugLogName = (value as { debugLogName?: unknown }).debugLogName;

  return {
    status:
      status === 'completed'
      || status === 'completed_no_writes'
      || status === 'cancelled'
      || status === 'failed'
        ? status
        : 'completed_no_writes',
    stageLabel: typeof stageLabel === 'string' ? stageLabel : '处理中',
    outcome: typeof outcome === 'string' ? outcome : '',
    changedFiles: normalizeFileChanges((value as { changedFiles?: unknown }).changedFiles),
    nextSuggestions: Array.isArray(nextSuggestions)
      ? nextSuggestions.filter((item): item is string => typeof item === 'string')
      : [],
    notice: typeof notice === 'string' ? notice : '',
    ...(typeof debugLogName === 'string' ? { debugLogName } : {}),
  };
}

function normalizeNewMessage(message: AgentDisplayMessage): AgentDisplayMessage[] {
  switch (message.kind) {
    case 'user_text':
    case 'assistant_text':
      return typeof message.content === 'string'
        ? [message]
        : [];
    case 'status_log':
      return typeof message.content === 'string'
        ? [message as AgentStatusLogMessage]
        : [];
    case 'turn_summary':
      return message.summary ? [message as AgentTurnSummaryMessage] : [];
    case 'confirmation_request': {
      if (!Array.isArray(message.targets)) {
        return [];
      }
      const normalizedTargets = normalizeFileChanges(message.targets);
      return normalizedTargets.length > 0
        ? [{
          ...(message as AgentConfirmationRequestMessage),
          targets: normalizedTargets,
          state:
            message.state === 'confirmed'
            || message.state === 'cancelled'
              ? message.state
              : 'cancelled',
          ...(message.state === 'pending' && !message.resultMessage
            ? { resultMessage: '会话已恢复，如需删除请重新发起请求。' }
            : {}),
        }]
        : [];
    }
    default:
      return [];
  }
}

function normalizeLegacyMessage(message: LegacyStoredMessage): AgentDisplayMessage[] {
  const id = typeof message.id === 'string' ? message.id : createMessageId();
  const timestamp = normalizeTimestamp(message.timestamp);
  const content = typeof message.content === 'string' ? message.content : '';
  const summary = normalizeTurnSummary(message.turnSummary);
  if (summary) {
    const normalized: AgentDisplayMessage[] = [];
    if (message.role === 'assistant' && content) {
      normalized.push({
        id,
        kind: 'assistant_text',
        role: 'assistant',
        content,
        timestamp,
      });
    }
    normalized.push({
      id: message.role === 'assistant' && content ? createMessageId() : id,
      kind: 'turn_summary',
      summary,
      timestamp,
    });
    return normalized;
  }

  switch (message.role) {
    case 'user':
      return [{
        id,
        kind: 'user_text',
        role: 'user',
        content,
        timestamp,
      }];
    case 'assistant':
      return [{
        id,
        kind: 'assistant_text',
        role: 'assistant',
        content,
        timestamp,
      }];
    case 'system':
      return [{
        id,
        kind: 'status_log',
        level: 'info',
        content,
        timestamp,
      }];
    case 'summary':
      return summary ? [{
        id,
        kind: 'turn_summary',
        summary,
        timestamp,
      }] : [];
    default:
      return [];
  }
}

function normalizeStoredMessages(messages: unknown): AgentDisplayMessage[] {
  if (!Array.isArray(messages)) {
    return [];
  }
  return messages.flatMap((message) => {
    if (!message || typeof message !== 'object') {
      return [];
    }
    if (typeof (message as { kind?: unknown }).kind === 'string') {
      return normalizeNewMessage(message as AgentDisplayMessage);
    }
    return normalizeLegacyMessage(message as LegacyStoredMessage);
  });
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
        setMessages(normalizeStoredMessages(stored.messages));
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
        version: 2,
        messages,
        conversationId,
        thinkingEnabled,
      } satisfies StoredSessionState)
      .catch(() => undefined);
  }, [conversationId, hydrated, messages, persistence, thinkingEnabled]);

  const addMessage = useCallback((message: AgentMessageDraft) => {
    const id = createMessageId();
    const nextMessage = {
      ...message,
      id,
      timestamp: Date.now(),
    } as AgentDisplayMessage;
    hasLocalChangesRef.current = true;
    setMessages((previous) => [
      ...previous,
      nextMessage,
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
