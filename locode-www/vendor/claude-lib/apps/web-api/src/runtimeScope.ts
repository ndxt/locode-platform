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
  userId?: string;
  applicationId?: string | undefined;
  manage: boolean;
  headers: Headers;
  signal?: AbortSignal;
}

export interface AuthorizedRuntimeTool {
  title?: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  outputSchema?: Record<string, any>;
  annotations?: { readOnlyHint?: unknown };
  _meta?: {
    applicationId?: unknown;
    optApiId?: unknown;
    definitionDigest?: unknown;
    httpMethod?: string;
    execution?: { effect?: unknown };
    asyncRun?: boolean;
    inputBindings?: Record<string, { in: string; name?: string; wholeBody?: boolean }>;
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
    definitionDigest?: string | undefined;
    purpose?: 'execute-read' | 'prepare-form' | 'bind-page-read';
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
    if (policy.schemaVersion === 1 && !policy.allowedApiIds.includes(input.toolId))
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
    const expected =
      policy.schemaVersion === 2
        ? input.definitionDigest
        : policy.apiDefinitionDigests[input.toolId];
    // A published action lists stable API IDs, not API revisions. Pin the current
    // authorized synchronous GET here; execution will recheck that exact digest.
    const digest = payload.data._meta.definitionDigest;
    const bindingRead = input.purpose === 'bind-page-read';
    if (
      bindingRead
        ? typeof digest !== 'string' ||
          !/^[a-f0-9]{64}$/.test(digest) ||
          (policy.schemaVersion === 1 && !expected) ||
          (expected !== undefined && digest !== expected)
        : !expected || digest !== expected
    ) {
      throw new RuntimePolicyError(
        409,
        'API definition changed or is missing; refresh capabilities and retry.',
      );
    }
    // All authorized effects may enter preparation. Only explicit reads bypass user confirmation.
    if (input.purpose === 'prepare-form') {
      return payload.data;
    }
    if (
      payload.data._meta.execution?.effect !== 'read' ||
      payload.data.annotations?.readOnlyHint !== true ||
      (bindingRead &&
        (payload.data._meta.httpMethod !== 'GET' || payload.data._meta.asyncRun === true))
    ) {
      throw new RuntimePolicyError(
        403,
        'This operation requires user submission from the parameter card.',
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
  return async ({ applicationId, manage, headers, userId, signal }) => {
    signal?.throwIfAborted();
    if (!applicationId?.trim()) throw new RuntimeScopeError(400);
    const base = options.baseUrl().replace(/\/+$/, '');
    const read = async (path: string): Promise<unknown> => {
      signal?.throwIfAborted();
      const response = await (options.fetch ?? fetch)(`${base}${path}`, {
        headers: runtimeCredentialHeaders(headers),
        cache: 'no-store',
        redirect: 'manual',
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(5000)])
          : AbortSignal.timeout(5000),
      });
      signal?.throwIfAborted();
      if (response.status >= 500) throw new RuntimeScopeError(503);
      if (!response.ok) throw new RuntimeScopeError(403);
      const payload = (await response.json()) as { code?: unknown; data?: unknown };
      signal?.throwIfAborted();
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
        if (!catalog || !Array.isArray(catalog.tools)) {
          throw new RuntimeScopeError(403);
        }
        if (!catalog.tools.length) {
          const menu = await read(`/sys/auth/modules/${encodeURIComponent(applicationId)}`);
          const containsPage = (value: unknown, depth = 0): boolean => {
            if (!value || typeof value !== 'object' || depth > 30) return false;
            const row = value as Record<string, unknown>;
            if (
              row.moduleType === 'O' &&
              (row.isInToolbar === true || row.isInToolbar === 'T') &&
              typeof row.pageCode === 'string' &&
              row.pageCode
            )
              return true;
            return Object.values(row).some((child) => containsPage(child, depth + 1));
          };
          if (!containsPage(menu)) {
            if (!userId) throw new RuntimeScopeError(403);
            let found = false;
            for (let pageNo = 1; pageNo <= 20; pageNo++) {
              const tasks = (await read(
                `/flow/task/userTasks?${new URLSearchParams({ applicationId, userCode: userId, pageNo: String(pageNo), pageSize: '50' })}`,
              )) as { objList?: unknown } | null;
              if (!Array.isArray(tasks?.objList)) throw new RuntimeScopeError(503);
              found = tasks.objList.some(
                (task) =>
                  task &&
                  task.userCode === userId &&
                  task.applicationId === applicationId &&
                  task.nodeType === 'C',
              );
              if (found || tasks.objList.length < 50) break;
              if (pageNo === 20) throw new RuntimeScopeError(503);
            }
            if (!found) throw new RuntimeScopeError(403);
          }
        }
      }
      return {
        applicationId,
        topUnit: app.topUnit,
        ...(!manage ? { policy: parseRuntimePolicy(app.appSetUp?.optAgent) } : {}),
      };
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof RuntimeScopeError || error instanceof RuntimePolicyError) throw error;
      throw new RuntimeScopeError(503);
    }
  };
}
