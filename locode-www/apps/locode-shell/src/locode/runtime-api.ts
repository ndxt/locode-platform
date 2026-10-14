import { shellText } from './i18n';
import { resourceReferenceHeaders, type RuntimeResourceScope } from './resource-reference';
import type { PageSchema, PageSurface } from '@shenbi/schema';
import type {
  GatewayDownloader,
  GatewayExecutor,
  GatewayExecuteResult,
  GatewayExecuteRequest,
} from '@shenbi/engine';
import { getLocodeApplicationDetail } from './application';
import {
  clearLocodeAuthCache,
  locodeRequestIdentity,
  emitLocodeRequestSucceeded,
  getAccessToken,
  LocodeApiClient,
  resolveLocodeApiPrefix,
  setAccessToken,
} from './client';
import { normalizeLocodePageDefinition } from './page-schema-normalize';
import {
  extractReactPageProjectFromDraft,
  extractReactPageSourceFromDraft,
  type ReactPageProjectDraft,
} from './react-page-draft';

const LOCODE_AUTH_REQUIRED_EVENT = 'locode-auth-required';
const AGENT_API_PREFIX = '/api/agent';
const DEPLOYED_LOCODE_PREFIX = '/locode2';
const DEPLOYED_AGENT_PREFIX = '/locode2/agents';

interface LocodePageDraft {
  pageId?: string;
  pageName?: string;
  applicationId?: string;
  topUnit?: string;
  pageDefinition?: unknown;
  appPageDefinition?: unknown;
  dataStructure?: unknown;
  page?: unknown;
  structure?: unknown;
  surface?: unknown;
  fileType?: unknown;
  pageType?: unknown;
  type?: unknown;
}

export interface LocodeRuntimePageDetail {
  schema: PageSchema;
  pageId?: string | undefined;
  pageName?: string | undefined;
  applicationId?: string | undefined;
  topUnit?: string | undefined;
  surface?: PageSurface | undefined;
  reactPageSource?: string | undefined;
  reactPageProject?: ReactPageProjectDraft | undefined;
  raw: Record<string, unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function firstString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return undefined;
}

function parseOptionalJsonObject(value: unknown): Record<string, unknown> | undefined {
  if (isRecord(value)) {
    return value;
  }
  if (typeof value !== 'string' || !value.trim()) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(value) as unknown;
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function readPageSurface(record: Record<string, unknown>): PageSurface | undefined {
  const value = firstString(record, ['surface', 'fileType', 'pageType', 'type']);
  if (value === 'mobile') {
    return 'mobile';
  }
  if (value === 'page') {
    return 'page';
  }
  return undefined;
}

function readHeaders(input?: RequestInfo | URL, init?: RequestInit): Headers {
  const headers = new Headers(input instanceof Request ? input.headers : undefined);
  if (init?.headers) {
    new Headers(init.headers).forEach((value, key) => {
      headers.set(key, value);
    });
  }
  return headers;
}

function resolveLocodeRuntimePath(path: string, apiPrefix = resolveLocodeApiPrefix()): string {
  if (/^https?:\/\//.test(path)) {
    return path;
  }
  const agentRuntimePath = resolveAgentRuntimePath(path);
  if (agentRuntimePath) {
    return agentRuntimePath;
  }
  if (path.startsWith('/apis/') || path.startsWith('/locode/') || path.startsWith('/locode2/')) {
    return path;
  }
  return `${apiPrefix}${path.startsWith('/') ? path : `/${path}`}`;
}

function resolveAgentRuntimePath(path: string): string | undefined {
  if (path !== AGENT_API_PREFIX && !path.startsWith(`${AGENT_API_PREFIX}/`)) {
    return undefined;
  }
  if (isDeployedLocodePath()) {
    return `${DEPLOYED_AGENT_PREFIX}${path.slice(AGENT_API_PREFIX.length)}`;
  }
  return path;
}

function isDeployedLocodePath(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const pathname = window.location?.pathname ?? '';
  return pathname === DEPLOYED_LOCODE_PREFIX || pathname.startsWith(`${DEPLOYED_LOCODE_PREFIX}/`);
}

function resolveFetchUrl(input: RequestInfo | URL): string | URL {
  if (typeof input === 'string') {
    return resolveLocodeRuntimePath(input);
  }
  if (input instanceof URL) {
    return new URL(resolveLocodeRuntimePath(input.toString()), window.location.origin);
  }
  return resolveLocodeRuntimePath(input.url);
}

export function mergeLocodePageDraftToSchema(draft: LocodePageDraft): PageSchema {
  const fallback: PageSchema = {
    ...(draft.pageId ? { id: draft.pageId } : {}),
    ...(draft.pageName ? { name: draft.pageName } : {}),
    body: {
      id: 'root',
      component: 'Container',
      props: {
        style: { minHeight: '100%' },
      },
      children: [],
    },
  };
  const rawPageDefinition =
    parseOptionalJsonObject(draft.pageDefinition) ??
    parseOptionalJsonObject(draft.appPageDefinition) ??
    parseOptionalJsonObject(draft.page) ??
    (fallback as unknown as Record<string, unknown>);
  const pageDefinition = isRecord(rawPageDefinition.page)
    ? rawPageDefinition.page
    : rawPageDefinition;
  const rawDataStructure =
    parseOptionalJsonObject(draft.dataStructure) ??
    parseOptionalJsonObject(draft.structure) ??
    parseOptionalJsonObject(rawPageDefinition.structure) ??
    {};
  const dataStructure = isRecord(rawDataStructure.structure)
    ? rawDataStructure.structure
    : rawDataStructure;
  const merged: Record<string, unknown> = normalizeLocodePageDefinition({
    ...pageDefinition,
    ...dataStructure,
    ...(draft.pageId ? { id: draft.pageId } : {}),
    ...(draft.pageName ? { name: draft.pageName } : {}),
  });
  const surface = readPageSurface(draft as Record<string, unknown>);
  if (surface && merged.surface !== 'mobile' && merged.surface !== 'page') {
    merged.surface = surface;
  }

  if (!('body' in merged)) {
    merged.body = fallback.body;
  }

  return merged as unknown as PageSchema;
}

export async function loadLocodeRuntimePageDetail(
  pageId: string,
  client = new LocodeApiClient(),
  scope?: RuntimeResourceScope,
): Promise<LocodeRuntimePageDetail> {
  return loadLocodeRuntimePageDetailFromEndpoint(
    pageId,
    `/page/info/definition/${pageId}`,
    shellText('messages.thePageDoesNotExistOrHasNotBeenPublished'),
    client,
    scope,
  );
}

export async function loadLocodeRuntimePageDraftDetail(
  pageId: string,
  client = new LocodeApiClient(),
  scope?: RuntimeResourceScope,
): Promise<LocodeRuntimePageDetail> {
  return loadLocodeRuntimePageDetailFromEndpoint(
    pageId,
    `/page/info/draft/${pageId}`,
    shellText('messages.thePageDraftDoesNotExistOrWasDeleted'),
    client,
    scope,
  );
}

async function loadLocodeRuntimePageDetailFromEndpoint(
  pageId: string,
  endpoint: string,
  missingMessage: string,
  client: LocodeApiClient,
  scope?: RuntimeResourceScope,
): Promise<LocodeRuntimePageDetail> {
  const missing = () =>
    Object.assign(new Error(missingMessage), {
      runtimePageError: endpoint.includes('/definition/') ? 'definition' : 'draft',
    });
  const page = await client
    .request<
      LocodePageDraft | null | undefined
    >(endpoint, ...(scope ? [{ headers: resourceReferenceHeaders(scope) }] : []))
    .catch((error: unknown) => {
      if ((error as { status?: number } | null)?.status === 404) throw missing();
      throw error;
    });
  if (!isRecord(page)) throw missing();
  const definition =
    parseOptionalJsonObject(page.pageDefinition) ??
    parseOptionalJsonObject(page.appPageDefinition) ??
    parseOptionalJsonObject(page.page);
  if (!definition || Object.keys(definition).length === 0) throw missing();
  const raw = page;
  const schema = mergeLocodePageDraftToSchema(page);
  const resolvedPageId =
    firstString(raw, ['pageId']) ?? (typeof schema.id === 'string' ? schema.id : pageId);
  schema.id = resolvedPageId;
  const pageName =
    firstString(raw, ['pageName']) ?? (typeof schema.name === 'string' ? schema.name : undefined);
  const applicationId = firstString(raw, ['applicationId']);
  const topUnit = firstString(raw, ['topUnit']);
  const surface =
    readPageSurface(raw) ?? readPageSurface(schema as unknown as Record<string, unknown>);
  const reactPageSource = extractReactPageSourceFromDraft(raw);
  const reactPageProject = extractReactPageProjectFromDraft(raw);
  return {
    schema,
    ...(resolvedPageId ? { pageId: resolvedPageId } : {}),
    ...(pageName ? { pageName } : {}),
    ...(applicationId ? { applicationId } : {}),
    ...(topUnit ? { topUnit } : {}),
    ...(surface ? { surface } : {}),
    ...(reactPageSource !== undefined ? { reactPageSource } : {}),
    ...(reactPageProject ? { reactPageProject } : {}),
    raw,
  };
}

export async function loadLocodeRuntimeApplication(
  applicationId: string,
  client = new LocodeApiClient(),
) {
  return await getLocodeApplicationDetail(client, applicationId, {
    hydrateTenantName: false,
  });
}

export function createLocodeAuthorizedFetch(
  baseFetch: typeof fetch = fetch,
  options: { unauthorizedMode?: 'emit' | 'throw' } = {},
): typeof fetch {
  return async (input, init) => {
    const method = init?.method ?? (input instanceof Request ? input.method : undefined) ?? 'GET';
    const headers = readHeaders(input, init);
    const token = getAccessToken();
    if (token) {
      headers.set('x-auth-token', token);
    }
    if (
      typeof init?.body === 'string' &&
      method.toUpperCase() !== 'GET' &&
      method.toUpperCase() !== 'DELETE' &&
      !headers.has('Content-Type')
    ) {
      // Multipart, binary, form and stream bodies need their own transport content type.
      headers.set('Content-Type', 'application/json');
    }

    const response = await baseFetch(resolveFetchUrl(input), {
      ...(input instanceof Request ? input : {}),
      ...init,
      method,
      credentials: init?.credentials ?? (input instanceof Request ? input.credentials : 'include'),
      headers,
    });

    // 仅在成功响应上采纳轮换后的 session id，避免 401 附带的匿名 session id
    // 覆盖本地缓存与 autoLogin 凭证（与 client.ts 保持一致）
    const nextToken = response.headers.get('x-auth-token');
    if (nextToken && response.ok) {
      setAccessToken(nextToken);
    }
    let requiresLogin = response.status === 401;
    if (response.ok && response.headers.get('content-type')?.includes('application/json')) {
      try {
        const payload = await response.clone().json();
        requiresLogin = [401, 302].includes(Number(payload?.code));
      } catch {
        /* Non-wrapped JSON is still a valid response. */
      }
    }
    if (requiresLogin && options.unauthorizedMode !== 'throw') {
      clearLocodeAuthCache();
      window.dispatchEvent(
        new CustomEvent(LOCODE_AUTH_REQUIRED_EVENT, {
          detail: { requestKey: locodeRequestIdentity(resolveFetchUrl(input), method) },
        }),
      );
    }

    if (response.ok && !requiresLogin) emitLocodeRequestSucceeded(resolveFetchUrl(input), method);
    return response;
  };
}

function getErrorStatus(error: unknown): number {
  return isRecord(error) && typeof error.status === 'number' ? error.status : 500;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : String(error);
}

function buildGatewayRequestOptions(request: GatewayExecuteRequest): {
  method: string;
  headers?: Record<string, string>;
  query: Record<string, string>;
  body?: unknown;
} {
  const method = (request.method || 'GET').toUpperCase();
  return {
    method,
    query: request.query ?? {},
    ...(method !== 'GET' && method !== 'DELETE' && request.body !== undefined
      ? { body: request.body }
      : {}),
  };
}

export function createLocodeGatewayExecutor(
  client = new LocodeApiClient(),
  scope?: RuntimeResourceScope,
): GatewayExecutor {
  return async (gatewayFileId, request): Promise<GatewayExecuteResult> => {
    const startedAt = Date.now();
    const options = buildGatewayRequestOptions(request);
    if (scope) options.headers = { ...options.headers, ...resourceReferenceHeaders(scope) };
    try {
      const data = await client.request(`/dde/run/${gatewayFileId}`, options);
      return {
        status: 200,
        data,
        logs: [],
        duration: Date.now() - startedAt,
      };
    } catch (error) {
      const status = getErrorStatus(error);
      return {
        status,
        data: { error: getErrorMessage(error) },
        logs: [],
        duration: Date.now() - startedAt,
        error,
      };
    }
  };
}

export function createLocodeGatewayDownloader(
  client = new LocodeApiClient(),
  scope?: RuntimeResourceScope,
): GatewayDownloader {
  return async (gatewayFileId, request) => {
    const options = buildGatewayRequestOptions(request);
    if (scope) options.headers = { ...options.headers, ...resourceReferenceHeaders(scope) };
    const url = await client.createObjectUrl(`/dde/run/${gatewayFileId}`, options);
    return {
      url,
      ...(request.filename ? { filename: request.filename } : {}),
      status: 200,
    };
  };
}
