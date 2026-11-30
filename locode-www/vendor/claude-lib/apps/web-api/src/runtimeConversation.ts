import type { AgentAnalysisView } from '@shenbi/schema';
import type { SessionStateAdapter } from '@local/claude-code-agent-runtime';
import type { RuntimeAgentMessage, RuntimeAgentSession } from './runtimeAgent.js';
import { runtimeCredentialHeaders } from './runtimeIdentity.js';
import { RuntimeScopeError } from './runtimeScope.js';
import { RuntimePolicyError } from './runtimePolicy.js';

export interface RuntimeConversationState {
  session: RuntimeAgentSession;
  messages: RuntimeAgentMessage[];
}

export interface LocalHistoryEntry {
  role: 'user' | 'assistant';
  content: string;
}

export function parseLocalHistory(value: unknown): LocalHistoryEntry[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new RuntimeScopeError(400);
  if (value.length > 12) throw new RuntimePolicyError(413, 'Local history is too long.');
  let total = 0;
  return value.map((entry) => {
    if (
      !entry ||
      typeof entry !== 'object' ||
      Array.isArray(entry) ||
      Object.keys(entry).some((key) => key !== 'role' && key !== 'content') ||
      (entry.role !== 'user' && entry.role !== 'assistant') ||
      typeof entry.content !== 'string'
    )
      throw new RuntimeScopeError(400);
    total += entry.content.length;
    if (entry.content.length > 2000 || total > 12000)
      throw new RuntimePolicyError(413, 'Local history is too long.');
    return { role: entry.role, content: entry.content };
  });
}

/** An IM message is needed only for an issued navigation, receipt, or authorized source.
 * The caller passes the actual tool references, never its initial candidate list. */
export function businessControlMessage(
  message: RuntimeAgentMessage,
): RuntimeAgentMessage | undefined {
  const refs = message.capabilityReferences;
  if (
    !message.navigation?.length &&
    !refs?.apis.length &&
    !refs?.forms?.length &&
    !refs?.navigation.length
  )
    return undefined;
  return {
    id: message.id,
    role: message.role,
    createdAt: message.createdAt,
    content: '',
    ...(message.navigation?.length ? { navigation: message.navigation } : {}),
    ...(refs ? { capabilityReferences: refs } : {}),
  };
}

/** Server-issued, short-lived state for repeat reads and presentation changes. */
export class RecentRuntimeTurns {
  private entries = new Map<
    string,
    {
      expiresAt: number;
      eviction: ReturnType<typeof setTimeout>;
      revision: string | undefined;
      personalTaskQuery: boolean;
      analyses: AgentAnalysisView[];
    }
  >();

  private key(session: RuntimeAgentSession) {
    return JSON.stringify([
      session.topUnit,
      session.userId,
      session.applicationId,
      session.profileId,
      session.id,
      session.policyDigest,
    ]);
  }

  get(session: RuntimeAgentSession, revision: string | undefined) {
    const key = this.key(session);
    const entry = this.entries.get(key);
    if (entry && entry.expiresAt > Date.now() && entry.revision === revision) return entry;
    if (entry) clearTimeout(entry.eviction);
    this.entries.delete(key);
    return undefined;
  }

  set(
    session: RuntimeAgentSession,
    revision: string | undefined,
    personalTaskQuery: boolean,
    analyses: AgentAnalysisView[],
  ) {
    const key = this.key(session);
    const previous = this.entries.get(key);
    if (previous) clearTimeout(previous.eviction);
    this.entries.delete(key);
    if (!personalTaskQuery && !analyses.length) return;
    // Four validated snapshots of at most 100k characters per conversation.
    const latest = new Map(analyses.map((view) => [view.id, view]));
    const bounded = [...latest.values()].slice(-4);
    if (this.entries.size >= 32) {
      const oldest = this.entries.keys().next().value!;
      clearTimeout(this.entries.get(oldest)!.eviction);
      this.entries.delete(oldest);
    }
    const expiresAt = previous?.expiresAt ?? Date.now() + 600_000;
    const eviction = setTimeout(
      () => this.entries.delete(key),
      Math.max(0, expiresAt - Date.now()),
    );
    eviction.unref();
    this.entries.set(key, { revision, personalTaskQuery, analyses: bounded, expiresAt, eviction });
  }
}

export function createLocodeConversationStore(options: {
  baseUrl: string;
  headers: Headers;
  fetch?: typeof fetch;
}): SessionStateAdapter<RuntimeConversationState> {
  const request = async (path: string, method = 'GET', body?: unknown) => {
    const headers = runtimeCredentialHeaders(options.headers);
    headers.set('content-type', 'application/json');
    const response = await (options.fetch ?? fetch)(
      `${options.baseUrl.replace(/\/+$/, '')}/im/agent/conversations${path}`,
      {
        method,
        headers,
        cache: 'no-store',
        redirect: 'manual',
        signal: AbortSignal.timeout(15000),
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      },
    );
    const payload = await response.json();
    const code = response.ok ? payload?.code : response.status;
    if (code !== 0) {
      if (code === 413 || code === 429)
        throw new RuntimePolicyError(
          code,
          'Conversation storage limit reached; start a new conversation or remove unused conversations.',
        );
      if (code === 409) throw new RuntimePolicyError(409, 'Conversation changed; reload it.');
      if (code === 404 || code === 403) throw new RuntimeScopeError(code);
      throw new RuntimeScopeError(503);
    }
    return payload.data;
  };
  return {
    list: (applicationId, page) => {
      const query = new URLSearchParams({ applicationId });
      if (page) {
        query.set('limit', String(page.limit));
        if (page.beforeTime !== undefined && page.beforeId) {
          query.set('beforeTime', String(page.beforeTime));
          query.set('beforeId', page.beforeId);
        }
      }
      return request('?' + query);
    },
    load: (sessionId) => request(`/${encodeURIComponent(sessionId)}`),
    async save(sessionId, applicationId, state, revision) {
      const result = await request(`/${encodeURIComponent(sessionId)}`, 'PUT', {
        applicationId,
        revision,
        state,
      });
      if (typeof result?.revision !== 'string') throw new RuntimeScopeError(503);
      return result.revision;
    },
    delete: (sessionId, revision) =>
      request(
        `/${encodeURIComponent(sessionId)}?revision=${encodeURIComponent(revision)}`,
        'DELETE',
      ),
  };
}
