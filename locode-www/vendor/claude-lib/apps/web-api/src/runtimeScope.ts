import { runtimeCredentialHeaders } from './runtimeIdentity.js';
import {
  parseRuntimePolicy,
  requireRuntimePolicy,
  RuntimePolicyError,
  type RuntimeAssistantPolicy,
} from './runtimePolicy.js';

export interface RuntimeScope {
  applicationId: string;
  topUnit: string;
  policy?: RuntimeAssistantPolicy;
}

export interface RuntimeScopeRequest {
  applicationId?: string | undefined;
  manage: boolean;
  headers: Headers;
}

export interface AuthorizedRuntimeTool {
  title?: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  annotations?: { readOnlyHint?: unknown };
  _meta?: {
    applicationId?: unknown;
    optApiId?: unknown;
    definitionDigest?: unknown;
    httpMethod?: string;
    execution?: { effect?: unknown };
  };
}

export class RuntimeScopeError extends Error {
  constructor(public readonly status: 400 | 403 | 404 | 503) {
    super(
      status === 400
        ? 'applicationId is required or inconsistent.'
        : status === 503
          ? 'Scope verification unavailable.'
          : 'Application access denied.',
    );
  }
}

export async function assertLocodeToolScope(
  input: {
    scope?: RuntimeScope | undefined;
    toolId: string;
    headers: Headers;
    policyDigest?: string | undefined;
  },
  options: { baseUrl: string; fetch: typeof fetch },
): Promise<AuthorizedRuntimeTool> {
  if (!input.scope?.applicationId || !input.scope.topUnit) throw new RuntimeScopeError(403);
  const query = new URLSearchParams({
    applicationId: input.scope.applicationId,
    topUnit: input.scope.topUnit,
  });
  try {
    const current = await createLocodeScopeAuthorizer({
      baseUrl: () => options.baseUrl,
      fetch: options.fetch,
    })({
      applicationId: input.scope.applicationId,
      manage: false,
      headers: input.headers,
    });
    const policy = requireRuntimePolicy(current.policy);
    if (
      current.topUnit !== input.scope.topUnit ||
      !input.policyDigest ||
      input.policyDigest !== policy.digest
    ) {
      throw new RuntimePolicyError(409, 'Assistant configuration changed; create a new session.');
    }
    if (!policy.allowedApiIds.includes(input.toolId))
      throw new RuntimePolicyError(403, 'API is outside assistant capability scope.');
    const response = await options.fetch(
      `${options.baseUrl}/dde/meta/mcp-tools/${encodeURIComponent(input.toolId)}?${query}`,
      {
        headers: runtimeCredentialHeaders(input.headers),
        redirect: 'manual',
        signal: AbortSignal.timeout(5000),
      },
    );
    if (response.status >= 500) throw new RuntimeScopeError(503);
    if (!response.ok) throw new RuntimeScopeError(403);
    const payload = (await response.json()) as {
      code?: unknown;
      data?: AuthorizedRuntimeTool;
    };
    if (
      payload?.code !== 0 ||
      payload.data?._meta?.applicationId !== input.scope.applicationId ||
      payload.data._meta.optApiId !== input.toolId
    )
      throw new RuntimeScopeError(403);
    const expected = policy.apiDefinitionDigests[input.toolId];
    if (!expected || payload.data._meta.definitionDigest !== expected) {
      throw new RuntimePolicyError(
        409,
        'API definition changed or is not pinned; review assistant configuration.',
      );
    }
    // P0 does not yet provide write confirmation, idempotency or reliable write receipts.
    if (
      payload.data._meta.execution?.effect !== 'read' ||
      payload.data.annotations?.readOnlyHint !== true
    ) {
      throw new RuntimePolicyError(
        403,
        'Assistant writes or unclassified effects are not enabled in P0.',
      );
    }
    return payload.data;
  } catch (error) {
    if (error instanceof RuntimeScopeError || error instanceof RuntimePolicyError) throw error;
    throw new RuntimeScopeError(503);
  }
}

export function createLocodeScopeAuthorizer(options: {
  baseUrl: () => string;
  fetch?: typeof fetch;
}): (request: RuntimeScopeRequest) => Promise<RuntimeScope> {
  return async ({ applicationId, manage, headers }) => {
    if (!applicationId?.trim()) throw new RuntimeScopeError(400);
    const base = options.baseUrl().replace(/\/+$/, '');
    const read = async (path: string): Promise<unknown> => {
      const response = await (options.fetch ?? fetch)(`${base}${path}`, {
        headers: runtimeCredentialHeaders(headers),
        redirect: 'manual',
        signal: AbortSignal.timeout(5000),
      });
      if (response.status >= 500) throw new RuntimeScopeError(503);
      if (!response.ok) throw new RuntimeScopeError(403);
      const payload = (await response.json()) as { code?: unknown; data?: unknown };
      if (payload?.code !== 0) throw new RuntimeScopeError(403);
      return payload.data;
    };
    try {
      // The development endpoint itself checks Java administrator/developer authorization.
      const app = (await read(
        `/app/info/${manage ? 'detail/' : ''}${encodeURIComponent(applicationId)}`,
      )) as {
        applicationId?: unknown;
        topUnit?: unknown;
        appSetUp?: { optAgent?: unknown };
      } | null;
      if (
        !app ||
        app.applicationId !== applicationId ||
        typeof app.topUnit !== 'string' ||
        !app.topUnit.trim()
      ) {
        throw new RuntimeScopeError(403);
      }
      if (!manage) {
        requireRuntimePolicy(parseRuntimePolicy(app.appSetUp?.optAgent));
        const query = new URLSearchParams({ applicationId, topUnit: app.topUnit, limit: '1' });
        const catalog = (await read(`/dde/meta/mcp-tools?${query}`)) as { tools?: unknown } | null;
        // P0 admission is deliberately limited to applications with a visible published API.
        if (!catalog || !Array.isArray(catalog.tools) || catalog.tools.length === 0) {
          throw new RuntimeScopeError(403);
        }
      }
      return {
        applicationId,
        topUnit: app.topUnit,
        ...(!manage ? { policy: parseRuntimePolicy(app.appSetUp?.optAgent) } : {}),
      };
    } catch (error) {
      if (error instanceof RuntimeScopeError || error instanceof RuntimePolicyError) throw error;
      throw new RuntimeScopeError(503);
    }
  };
}
