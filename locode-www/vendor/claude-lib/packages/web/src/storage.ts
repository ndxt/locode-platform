import type {
  ListSessionsOptions,
  RuntimeMessage,
  StorageAdapter,
  StoredSessionSummary,
  TranscriptMetadata,
} from '@local/claude-code-agent-runtime/browser';
import type { ClaudeWebDatabase } from './database.js';
import { getDefaultClaudeWebDatabase } from './database.js';

export interface IndexedDbStorageAdapterOptions {
  db?: ClaudeWebDatabase;
}

export type IndexedDbStorageAdapter = StorageAdapter &
  Required<Pick<StorageAdapter, 'writeTranscript' | 'listSessions' | 'getLatestSession'>>;

export function createIndexedDbStorageAdapter(
  options: IndexedDbStorageAdapterOptions = {},
): IndexedDbStorageAdapter {
  const db = options.db ?? getDefaultClaudeWebDatabase();

  async function writeTranscript(
    sessionId: string,
    messages: RuntimeMessage[],
    metadata: TranscriptMetadata = {},
  ): Promise<void> {
    await db.transaction('rw', db.sessions, async () => {
      const existing = await db.sessions.get(sessionId);
      const nextMessages = cloneMessages(messages);
      const summary = buildSessionSummary(sessionId, nextMessages, metadata, existing);
      await db.sessions.put({
        ...summary,
        messages: nextMessages,
      });
    });
  }

  async function listSessions(options: ListSessionsOptions = {}): Promise<StoredSessionSummary[]> {
    const records = await db.sessions.toArray();
    return filterAndSortSessions(records, options);
  }

  return {
    writeTranscript,
    async appendTranscript(sessionId, messages) {
      const existing = await db.sessions.get(sessionId);
      await writeTranscript(
        sessionId,
        [...cloneMessages((existing?.messages ?? []).filter(isRuntimeMessage)), ...messages],
        existing ? transcriptMetadataFromSummary(existing) : undefined,
      );
    },
    async readTranscript(sessionId) {
      const record = await db.sessions.get(sessionId);
      return cloneMessages((record?.messages ?? []).filter(isRuntimeMessage));
    },
    listSessions,
    async getLatestSession(options = {}) {
      return (await listSessions(options))[0];
    },
    async appendSidechainTranscript(agentId, messages, parentUuid, sessionId) {
      const existing = await db.sidechains.get(agentId);
      await db.sidechains.put({
        agentId,
        sessionId,
        parentUuid,
        updatedAt: new Date().toISOString(),
        messages: [
          ...(existing?.messages ?? []).filter(isRuntimeMessage),
          ...cloneMessages(messages),
        ],
      });
    },
    async readSidechainTranscript(agentId) {
      const record = await db.sidechains.get(agentId);
      return cloneMessages((record?.messages ?? []).filter(isRuntimeMessage));
    },
    async writeAgentMetadata(agentId, metadata, sessionId) {
      await db.agentMetadata.put({
        agentId,
        sessionId,
        updatedAt: new Date().toISOString(),
        metadata: { ...metadata },
      });
    },
    async readAgentMetadata(agentId) {
      const record = await db.agentMetadata.get(agentId);
      return record?.metadata ? { ...record.metadata } : undefined;
    },
  };
}

function buildSessionSummary(
  sessionId: string,
  messages: RuntimeMessage[],
  metadata: TranscriptMetadata,
  existing?: StoredSessionSummary,
): StoredSessionSummary {
  const now = new Date().toISOString();
  const userPrompts = messages
    .filter(
      (message) =>
        message.role === 'user' &&
        message.metadata?.runtime !== 'max_output_tokens_recovery' &&
        message.metadata?.runtime !== 'tool_input_recovery',
    )
    .map((message) => trimPrompt(message.content))
    .filter(Boolean);
  const mergedMetadata: TranscriptMetadata = {
    ...(existing?.metadata ?? {}),
    ...metadata,
  };
  return {
    sessionId,
    engineId: agentEngineId(metadata.engineId) ?? agentEngineId(existing?.engineId) ?? 'claude',
    parentSessionId: stringValue(metadata.parentSessionId) ?? existing?.parentSessionId,
    visibility:
      sessionVisibility(metadata.visibility) ??
      sessionVisibility(existing?.visibility) ??
      'visible',
    cwd: stringValue(metadata.cwd) ?? existing?.cwd,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    firstPrompt: existing?.firstPrompt ?? userPrompts[0],
    lastPrompt: userPrompts[userPrompts.length - 1] ?? existing?.lastPrompt,
    messageCount: messages.length,
    model: stringValue(metadata.model) ?? existing?.model,
    provider: stringValue(metadata.provider) ?? existing?.provider,
    metadata: mergedMetadata,
  };
}

function transcriptMetadataFromSummary(summary: StoredSessionSummary): TranscriptMetadata {
  return {
    ...(summary.metadata ?? {}),
    cwd: summary.cwd,
    model: summary.model,
    provider: summary.provider,
    engineId: summary.engineId,
    parentSessionId: summary.parentSessionId,
    visibility: summary.visibility,
  };
}

function filterAndSortSessions(
  sessions: StoredSessionSummary[],
  options: ListSessionsOptions,
): StoredSessionSummary[] {
  const cwdKey = options.cwd ? normalizeWorkspaceKey(options.cwd) : undefined;
  return sessions
    .filter((session) => !cwdKey || (session.cwd && normalizeWorkspaceKey(session.cwd) === cwdKey))
    .filter((session) => !options.engineId || (session.engineId ?? 'claude') === options.engineId)
    .filter((session) => options.includeInternal === true || session.visibility !== 'internal')
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .map((session) => ({
      ...session,
      metadata: session.metadata ? { ...session.metadata } : undefined,
    }));
}

function cloneMessages(messages: RuntimeMessage[]): RuntimeMessage[] {
  return messages.map((message) => ({
    ...message,
    contentBlocks: message.contentBlocks?.map((block) => ({ ...block })),
    toolCalls: message.toolCalls?.map((call) => ({ ...call })),
    metadata: message.metadata ? { ...message.metadata } : undefined,
  }));
}

function isRuntimeMessage(value: unknown): value is RuntimeMessage {
  if (!value || typeof value !== 'object') return false;
  const message = value as Record<string, unknown>;
  return (
    typeof message.id === 'string' &&
    typeof message.role === 'string' &&
    typeof message.content === 'string'
  );
}

function trimPrompt(content: string): string {
  const normalized = content.replace(/\s+/g, ' ').trim();
  return normalized.length > 120 ? `${normalized.slice(0, 117)}...` : normalized;
}

function normalizeWorkspaceKey(value: string): string {
  return value.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase();
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function agentEngineId(value: unknown): 'claude' | 'pi' | undefined {
  return value === 'claude' || value === 'pi' ? value : undefined;
}

function sessionVisibility(value: unknown): 'visible' | 'internal' | undefined {
  return value === 'visible' || value === 'internal' ? value : undefined;
}
