import type { RuntimeMessage } from '../protocol/events.js';
import type {
  ListSessionsOptions,
  StorageAdapter,
  StoredSessionSummary,
  TranscriptMetadata,
} from './types.js';

export function createMemoryStorageAdapter(): StorageAdapter {
  const transcripts = new Map<string, RuntimeMessage[]>();
  const sidechains = new Map<string, RuntimeMessage[]>();
  const metadata = new Map<string, Record<string, unknown>>();
  const summaries = new Map<string, StoredSessionSummary>();

  async function writeTranscript(
    sessionId: string,
    messages: RuntimeMessage[],
    value: TranscriptMetadata = {},
  ): Promise<void> {
    const nextMessages = cloneMessages(messages);
    transcripts.set(sessionId, nextMessages);
    summaries.set(
      sessionId,
      buildSessionSummary(sessionId, nextMessages, value, summaries.get(sessionId)),
    );
  }

  return {
    writeTranscript,
    async appendTranscript(sessionId, messages) {
      await writeTranscript(sessionId, [...(transcripts.get(sessionId) ?? []), ...messages]);
    },
    async readTranscript(sessionId) {
      return cloneMessages(transcripts.get(sessionId) ?? []);
    },
    async listSessions(options = {}) {
      return filterAndSortSessions([...summaries.values()], options);
    },
    async getLatestSession(options = {}) {
      return filterAndSortSessions([...summaries.values()], options)[0];
    },
    async appendSidechainTranscript(agentId, messages) {
      sidechains.set(agentId, [...(sidechains.get(agentId) ?? []), ...cloneMessages(messages)]);
    },
    async readSidechainTranscript(agentId) {
      return cloneMessages(sidechains.get(agentId) ?? []);
    },
    async writeAgentMetadata(agentId, value) {
      metadata.set(agentId, { ...value });
    },
    async readAgentMetadata(agentId) {
      const value = metadata.get(agentId);
      return value ? { ...value } : undefined;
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
        message.metadata?.runtime !== 'tool_input_rejected',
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

function cloneMessages(messages: RuntimeMessage[]): RuntimeMessage[] {
  return messages.map((message) => ({
    ...message,
    contentBlocks: message.contentBlocks?.map((block) => ({ ...block })),
    toolCalls: message.toolCalls?.map((call) => ({ ...call })),
    metadata: message.metadata ? { ...message.metadata } : undefined,
  }));
}

function trimPrompt(content: string): string {
  const normalized = content.replace(/\s+/g, ' ').trim();
  return normalized.length > 120 ? `${normalized.slice(0, 117)}...` : normalized;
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
