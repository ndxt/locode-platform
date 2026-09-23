import type { SessionStateAdapter } from '@local/claude-code-agent-runtime';
import type { RuntimeAgentMessage, RuntimeAgentSession } from './runtimeAgent.js';
import { runtimeCredentialHeaders } from './runtimeIdentity.js';
import { RuntimeScopeError } from './runtimeScope.js';
import { RuntimePolicyError } from './runtimePolicy.js';

export interface RuntimeConversationState {
  session: RuntimeAgentSession;
  messages: RuntimeAgentMessage[];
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
