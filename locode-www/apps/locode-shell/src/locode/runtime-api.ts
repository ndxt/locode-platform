import type { PageSchema } from '@shenbi/schema';
import { createRootContainerPageSchema } from '@shenbi/schema';
import { getLocodeApplicationDetail } from './application';
import {
  clearLocodeAuthCache,
  getAccessToken,
  LocodeApiClient,
  resolveLocodeApiPrefix,
  setAccessToken,
} from './client';

const LOCODE_AUTH_REQUIRED_EVENT = 'locode-auth-required';

interface LocodePageDraft {
  pageId?: string;
  pageName?: string;
  pageDefinition?: unknown;
  appPageDefinition?: unknown;
  dataStructure?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parseJsonObject<T extends Record<string, unknown>>(
  value: unknown,
  fallback: T,
): T {
  if (isRecord(value)) {
    return value as T;
  }
  if (typeof value !== 'string' || !value.trim()) {
    return fallback;
  }
  try {
    const parsed = JSON.parse(value) as unknown;
    return isRecord(parsed) ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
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
  if (path.startsWith('/apis/') || path.startsWith('/locode/')) {
    return path;
  }
  return `${apiPrefix}${path.startsWith('/') ? path : `/${path}`}`;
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
  const fallback: PageSchema = createRootContainerPageSchema({
    ...(draft.pageId ? { id: draft.pageId } : {}),
    ...(draft.pageName ? { name: draft.pageName } : {}),
  });
  const pageDefinition =
    parseOptionalJsonObject(draft.pageDefinition)
    ?? parseOptionalJsonObject(draft.appPageDefinition)
    ?? (fallback as unknown as Record<string, unknown>);
  const dataStructure = parseJsonObject<Record<string, unknown>>(draft.dataStructure, {});
  const merged: Record<string, unknown> = {
    ...pageDefinition,
    ...dataStructure,
    ...(draft.pageId ? { id: draft.pageId } : {}),
    ...(draft.pageName ? { name: draft.pageName } : {}),
  };

  if (!('body' in merged)) {
    merged.body = fallback.body;
  }

  return merged as unknown as PageSchema;
}

export async function loadLocodeRuntimePage(
  pageId: string,
  client = new LocodeApiClient(),
): Promise<PageSchema> {
  const page = await client.request<LocodePageDraft>(`/page/info/draft/${pageId}`);
  return mergeLocodePageDraftToSchema(page);
}

export async function loadLocodeRuntimeApplication(
  applicationId: string,
  client = new LocodeApiClient(),
) {
  return await getLocodeApplicationDetail(client, applicationId);
}

export function createLocodeAuthorizedFetch(baseFetch: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const method =
      init?.method ?? (input instanceof Request ? input.method : undefined) ?? 'GET';
    const headers = readHeaders(input, init);
    const token = getAccessToken();
    if (token) {
      headers.set('x-auth-token', token);
    }
    if (
      init?.body !== undefined
      && method.toUpperCase() !== 'GET'
      && method.toUpperCase() !== 'DELETE'
      && !headers.has('Content-Type')
    ) {
      headers.set('Content-Type', 'application/json');
    }

    const response = await baseFetch(resolveFetchUrl(input), {
      ...(input instanceof Request ? input : {}),
      ...init,
      method,
      credentials: init?.credentials ?? (input instanceof Request ? input.credentials : 'include'),
      headers,
    });

    const nextToken = response.headers.get('x-auth-token');
    if (nextToken) {
      setAccessToken(nextToken);
    }
    if (response.status === 401) {
      clearLocodeAuthCache();
      window.dispatchEvent(new CustomEvent(LOCODE_AUTH_REQUIRED_EVENT));
    }

    return response;
  };
}
