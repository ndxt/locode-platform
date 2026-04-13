import { useCallback, useEffect, useRef, useState } from 'react';
import type { PluginPersistenceService } from '@shenbi/editor-plugin-api';
import type { ChatAttachmentRef } from '@shenbi/editor-plugin-ai-chat';
import type {
  AgentConfirmationRequestMessage,
  AgentDisplayMessage,
  AgentExecutionTask,
  AgentPlanTarget,
  AgentRuntimeRole,
  AgentStatusLogMessage,
  AgentSummaryFileChange,
  AgentThoughtTraceMessage,
  AgentTurnActivityEntry,
  AgentTurnActivityMessage,
  AgentTurnSummary,
  AgentTurnSummaryMessage,
  AgentWorkerRole,
} from '../agent/types';

const PERSISTENCE_NAMESPACE = 'ai-chat-agent';
const PERSISTENCE_KEY = 'session';

interface StoredSessionState {
  version?: 3;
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

function normalizeAttachmentRefs(value: unknown): ChatAttachmentRef[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') {
      return [];
    }
    const attachmentId = typeof (item as { attachmentId?: unknown }).attachmentId === 'string'
      ? (item as { attachmentId: string }).attachmentId
      : '';
    const kind = (item as { kind?: unknown }).kind;
    const name = typeof (item as { name?: unknown }).name === 'string'
      ? (item as { name: string }).name
      : '';
    const mimeType = typeof (item as { mimeType?: unknown }).mimeType === 'string'
      ? (item as { mimeType: string }).mimeType
      : '';
    const sizeBytes = (item as { sizeBytes?: unknown }).sizeBytes;
    const previewable = typeof (item as { previewable?: unknown }).previewable === 'boolean'
      ? (item as { previewable: boolean }).previewable
      : kind === 'image';
    if (!attachmentId || (kind !== 'image' && kind !== 'document') || !name || !mimeType || !Number.isFinite(sizeBytes)) {
      return [];
    }
    return [{
      attachmentId,
      kind,
      name,
      mimeType,
      sizeBytes: Number(sizeBytes),
      previewable,
    }];
  });
}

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
    const detail = typeof (item as { detail?: unknown }).detail === 'string'
      ? (item as { detail: string }).detail
      : undefined;
    if (!fileId || !name) {
      return [];
    }
    return [{
      fileId,
      name,
      docType: docType === 'page' || docType === 'api' || docType === 'model' ? docType : 'unknown',
      change: change === 'created' || change === 'modified' || change === 'deleted' ? change : 'modified',
      ...(detail ? { detail } : {}),
    }];
  });
}

function normalizePlanTargets(value: unknown): AgentPlanTarget[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') {
      return [];
    }
    const name = typeof (item as { name?: unknown }).name === 'string'
      ? (item as { name: string }).name
      : '';
    if (!name) {
      return [];
    }
    const docType = (item as { docType?: unknown }).docType;
    const change = (item as { change?: unknown }).change;
    const target: AgentPlanTarget = {
      name,
      docType: docType === 'page' || docType === 'api' || docType === 'model' ? docType : 'unknown',
      change: change === 'created' || change === 'modified' || change === 'deleted' ? change : 'modified',
      ...(typeof (item as { fileId?: unknown }).fileId === 'string'
        ? { fileId: (item as { fileId: string }).fileId }
        : {}),
      ...(typeof (item as { purpose?: unknown }).purpose === 'string'
        ? { purpose: (item as { purpose: string }).purpose }
        : {}),
      ...((item as { owner?: unknown }).owner === 'page-specialist'
        || (item as { owner?: unknown }).owner === 'api-specialist'
        || (item as { owner?: unknown }).owner === 'model-specialist'
        || (item as { owner?: unknown }).owner === 'cleanup-specialist'
        ? { owner: (item as { owner: AgentWorkerRole }).owner }
        : {}),
      ...(Array.isArray((item as { acceptanceCriteria?: unknown }).acceptanceCriteria)
        ? {
          acceptanceCriteria: (item as { acceptanceCriteria: unknown[] }).acceptanceCriteria.filter(
            (criterion): criterion is string => typeof criterion === 'string',
          ),
        }
        : {}),
    };
    return [target];
  });
}

function normalizeRuntimeRole(value: unknown): AgentRuntimeRole {
  return value === 'planner'
    || value === 'page-specialist'
    || value === 'api-specialist'
    || value === 'model-specialist'
    || value === 'cleanup-specialist'
    ? value
    : 'planner';
}

function normalizeExecutionTasks(value: unknown): AgentExecutionTask[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') {
      return [];
    }
    const id = typeof (item as { id?: unknown }).id === 'string' ? (item as { id: string }).id : '';
    const owner = (item as { owner?: unknown }).owner;
    const action = (item as { action?: unknown }).action;
    const docType = (item as { docType?: unknown }).docType;
    const fileName = typeof (item as { fileName?: unknown }).fileName === 'string'
      ? (item as { fileName: string }).fileName
      : '';
    const acceptanceCriteria = Array.isArray((item as { acceptanceCriteria?: unknown }).acceptanceCriteria)
      ? (item as { acceptanceCriteria: unknown[] }).acceptanceCriteria.filter(
        (criterion): criterion is string => typeof criterion === 'string',
      )
      : [];
    if (
      !id
      || (owner !== 'page-specialist' && owner !== 'api-specialist' && owner !== 'model-specialist' && owner !== 'cleanup-specialist')
      || (action !== 'create' && action !== 'modify' && action !== 'delete')
      || (docType !== 'page' && docType !== 'api' && docType !== 'model')
      || !fileName
      || acceptanceCriteria.length === 0
    ) {
      return [];
    }
    return [{
      id,
      owner,
      action,
      docType,
      fileName,
      ...(typeof (item as { targetDatabaseFileId?: unknown }).targetDatabaseFileId === 'string'
        ? { targetDatabaseFileId: (item as { targetDatabaseFileId: string }).targetDatabaseFileId }
        : {}),
      ...(typeof (item as { targetDatabaseName?: unknown }).targetDatabaseName === 'string'
        ? { targetDatabaseName: (item as { targetDatabaseName: string }).targetDatabaseName }
        : {}),
      acceptanceCriteria,
      ...(typeof (item as { purpose?: unknown }).purpose === 'string'
        ? { purpose: (item as { purpose: string }).purpose }
        : {}),
      ...(Array.isArray((item as { dependsOn?: unknown }).dependsOn)
        ? {
          dependsOn: (item as { dependsOn: unknown[] }).dependsOn.filter(
            (dependency): dependency is string => typeof dependency === 'string',
          ),
        }
        : {}),
      ...(Array.isArray((item as { contextHints?: unknown }).contextHints)
        ? {
          contextHints: (item as { contextHints: unknown[] }).contextHints.filter(
            (hint): hint is string => typeof hint === 'string',
          ),
        }
        : {}),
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

function normalizeThoughtTraceMessage(message: AgentDisplayMessage): AgentThoughtTraceMessage[] {
  if (typeof (message as { content?: unknown }).content !== 'string') {
    return [];
  }
  return [{
    ...(message as AgentThoughtTraceMessage),
    agentRole:
      message.kind === 'thought_trace'
        ? normalizeRuntimeRole((message as { agentRole?: unknown }).agentRole)
        : 'planner',
    ...(typeof (message as { taskId?: unknown }).taskId === 'string'
      ? { taskId: (message as { taskId: string }).taskId }
      : {}),
    title:
      typeof (message as { title?: unknown }).title === 'string'
        ? (message as { title: string }).title
        : '思考过程',
    phase: message.kind === 'thought_trace' && message.phase === 'streaming' ? 'streaming' : 'completed',
    summary:
      typeof (message as { summary?: unknown }).summary === 'string'
        ? (message as { summary: string }).summary
        : '已完成思考过程，点击查看',
    collapsed:
      typeof (message as { collapsed?: unknown }).collapsed === 'boolean'
        ? (message as { collapsed: boolean }).collapsed
        : true,
  }];
}

function normalizeActivityEntries(value: unknown): AgentTurnActivityEntry[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') {
      return [];
    }
    const id = typeof (entry as { id?: unknown }).id === 'string'
      ? (entry as { id: string }).id
      : createMessageId();
    const label = typeof (entry as { label?: unknown }).label === 'string'
      ? (entry as { label: string }).label
      : '';
    const detail = typeof (entry as { detail?: unknown }).detail === 'string'
      ? (entry as { detail: string }).detail
      : '';
    if (!label || !detail) {
      return [];
    }
    return [{
      id,
      label,
      detail,
      kind:
        (entry as { kind?: unknown }).kind === 'status' || (entry as { kind?: unknown }).kind === 'tool'
          ? (entry as { kind: AgentTurnActivityEntry['kind'] }).kind
          : 'tool',
      status:
        (entry as { status?: unknown }).status === 'running'
        || (entry as { status?: unknown }).status === 'failed'
          ? (entry as { status: AgentTurnActivityEntry['status'] }).status
          : 'completed',
    }];
  });
}

function normalizeTurnActivityMessage(message: AgentDisplayMessage): AgentTurnActivityMessage[] {
  const entries = normalizeActivityEntries((message as { entries?: unknown }).entries);
  return [{
    ...(message as AgentTurnActivityMessage),
    agentRole:
      message.kind === 'turn_activity'
        ? normalizeRuntimeRole((message as { agentRole?: unknown }).agentRole)
        : 'planner',
    ...(typeof (message as { taskId?: unknown }).taskId === 'string'
      ? { taskId: (message as { taskId: string }).taskId }
      : {}),
    title:
      typeof (message as { title?: unknown }).title === 'string'
        ? (message as { title: string }).title
        : '执行过程',
    status:
      message.kind === 'turn_activity'
      && (
        message.status === 'running'
        || message.status === 'waiting'
        || message.status === 'completed'
        || message.status === 'failed'
        || message.status === 'cancelled'
      )
        ? message.status
        : 'completed',
    summary:
      typeof (message as { summary?: unknown }).summary === 'string'
        ? (message as { summary: string }).summary
        : '',
    entries,
    collapsed:
      typeof (message as { collapsed?: unknown }).collapsed === 'boolean'
        ? (message as { collapsed: boolean }).collapsed
        : true,
  }];
}

function normalizeNewMessage(message: AgentDisplayMessage): AgentDisplayMessage[] {
  switch (message.kind) {
    case 'user_text':
      return typeof message.content === 'string' && (message.content.trim().length > 0 || normalizeAttachmentRefs((message as { attachments?: unknown }).attachments).length > 0)
        ? [{
          ...(message as AgentDisplayMessage & { kind: 'user_text' }),
          attachments: normalizeAttachmentRefs((message as { attachments?: unknown }).attachments),
          ...(typeof (message as { requestContent?: unknown }).requestContent === 'string'
            ? { requestContent: (message as { requestContent: string }).requestContent }
            : {}),
        }]
        : [];
    case 'assistant_text':
      return typeof message.content === 'string' && message.content.trim().length > 0
        ? [message]
        : [];
    case 'status_log':
      return typeof message.content === 'string'
        ? [message as AgentStatusLogMessage]
        : [];
    case 'thought_trace':
      return normalizeThoughtTraceMessage(message);
    case 'turn_activity':
      return normalizeTurnActivityMessage(message);
    case 'turn_summary':
      return message.summary ? [message as AgentTurnSummaryMessage] : [];
    case 'confirmation_request': {
      const normalizedTargets = normalizePlanTargets(message.targets);
      if (normalizedTargets.length === 0) {
        return [];
      }
      return [{
        ...(message as AgentConfirmationRequestMessage),
        targets: normalizedTargets,
        requestType:
          message.requestType === 'execution_plan'
          || message.requestType === 'delete_shadow_docs'
          || message.requestType === 'database_selection'
            ? message.requestType
            : 'execution_plan',
        state:
          message.state === 'confirmed'
          || message.state === 'cancelled'
            ? message.state
            : 'cancelled',
        ...(typeof message.note === 'string' ? { note: message.note } : {}),
        ...(typeof (message as { selectedTargetFileId?: unknown }).selectedTargetFileId === 'string'
          ? {
            selectedTargetFileId: (message as { selectedTargetFileId: string }).selectedTargetFileId,
          }
          : {}),
        ...(message.state === 'pending' && !message.resultMessage
          ? { resultMessage: '会话已恢复，如需重新执行，请再次发起。' }
          : {}),
        ...(Array.isArray((message as { tasks?: unknown }).tasks)
          ? { tasks: normalizeExecutionTasks((message as { tasks: unknown[] }).tasks) }
          : {}),
      }];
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
        version: 3,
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

  const removeMessage = useCallback((id: string) => {
    hasLocalChangesRef.current = true;
    setMessages((previous) => previous.filter((message) => message.id !== id));
  }, []);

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
    removeMessage,
    clearSession,
  };
}
