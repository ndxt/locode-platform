import {
  ResearchSourceError,
  type ResearchSourceScope,
} from '@local/claude-code-agent-core/browser';
import {
  LocodeBackendClient,
  resolveLocodeAuthCredential,
  resolveLocodeFetch,
  type LocodeAuthCredential,
} from './client.js';
import { isRecord } from './utils.js';
import { readBoundedResponse, ResponseByteLimitError } from './boundedResponse.js';

export interface LocodeResearchPlatformBackendOptions {
  baseUrl: string;
  apiPrefix?: string;
  auth: LocodeAuthCredential;
  fetchImpl?: typeof fetch;
  credentials?: RequestCredentials;
}

export type LocodeResearchPlatformFileReader = (input: {
  fileId: string;
  scope: Readonly<ResearchSourceScope>;
  maxBytes: number;
  signal?: AbortSignal;
}) => Promise<{ bytes: Uint8Array; name: string; mimeType?: string }>;
export function createLocodeResearchPlatformFileReader(
  options: LocodeResearchPlatformBackendOptions,
): LocodeResearchPlatformFileReader {
  const auth = resolveLocodeAuthCredential({ auth: options.auth });
  if (!auth)
    throw new ResearchSourceError(
      'RESEARCH_FILE_UNAVAILABLE',
      'Platform material access requires the host credential.',
    );
  const backend = new URL(options.baseUrl);
  if (!['http:', 'https:'].includes(backend.protocol) || backend.username || backend.password) {
    throw new ResearchSourceError(
      'RESEARCH_INPUT_INVALID',
      'Invalid configured platform backend URL.',
    );
  }
  const apiPrefix = options.apiPrefix?.trim() || '/locode2/api';
  if (
    !apiPrefix.startsWith('/') ||
    apiPrefix.startsWith('//') ||
    apiPrefix.includes('?') ||
    apiPrefix.includes('#')
  ) {
    throw new ResearchSourceError('RESEARCH_INPUT_INVALID', 'Platform API prefix must be a path.');
  }
  const fetcher = resolveLocodeFetch(options.fetchImpl);
  const client = new LocodeBackendClient({
    ...options,
    auth,
    fetchImpl: (url, init) => fetcher(url, { ...init, redirect: 'manual' }),
  });
  const credentials = options.credentials;
  return async ({ fileId, scope, maxBytes, signal }) => {
    signal?.throwIfAborted();
    const metadata = await client.request<unknown>(
      `/file/info/file/${encodeURIComponent(fileId)}`,
      {
        resourceScope: { applicationId: scope.applicationId, kind: 'resource' },
      },
    );
    if (!isRecord(metadata) || typeof metadata.fileName !== 'string' || !metadata.fileName.trim()) {
      throw new ResearchSourceError(
        'RESEARCH_FILE_UNAVAILABLE',
        'Platform file metadata did not contain a file name.',
      );
    }
    if (typeof metadata.fileId === 'string' && metadata.fileId !== fileId) {
      throw new ResearchSourceError(
        'RESEARCH_FILE_UNAVAILABLE',
        'Platform file metadata identity did not match.',
      );
    }
    signal?.throwIfAborted();
    const headers = new Headers({
      'X-Locode-Application-Id': scope.applicationId,
      'X-Locode-Reference-Kind': 'resource',
    });
    if (auth.kind === 'session') headers.set('x-auth-token', auth.token);
    else headers.set('Authorization', `Bearer ${auth.token}`);
    const url = new URL(
      `${apiPrefix.replace(/\/+$/, '')}/file/download/file/${encodeURIComponent(fileId)}`,
      backend,
    );
    const response = await fetcher(url, {
      method: 'GET',
      headers,
      redirect: 'manual',
      ...(signal ? { signal } : {}),
      ...(credentials ? { credentials } : {}),
    });
    if (!response.ok) {
      throw new ResearchSourceError(
        'RESEARCH_FILE_UNAVAILABLE',
        `Authorized platform file download failed: HTTP ${response.status}.`,
        response.status >= 500,
      );
    }
    let bytes: Uint8Array;
    try {
      bytes = await readBoundedResponse(response, maxBytes, signal);
    } catch (error) {
      if (error instanceof ResponseByteLimitError)
        throw new ResearchSourceError(
          'RESEARCH_SOURCE_LIMIT',
          'Platform material exceeds the configured byte limit.',
        );
      throw error;
    }
    assertDownloadIsNotBusinessError(response, bytes);
    const mimeType =
      typeof metadata.mimeType === 'string'
        ? metadata.mimeType
        : response.headers.get('content-type')?.split(';')[0]?.trim();
    return { bytes, name: metadata.fileName, ...(mimeType ? { mimeType } : {}) };
  };
}

function assertDownloadIsNotBusinessError(response: Response, bytes: Uint8Array): void {
  if (
    !response.headers.get('content-type')?.includes('application/json') ||
    response.headers.get('content-disposition')?.includes('attachment')
  )
    return;
  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return;
  }
  if (
    isRecord(payload) &&
    Object.hasOwn(payload, 'code') &&
    Number(payload.code) !== 0 &&
    typeof payload.message === 'string'
  ) {
    throw new ResearchSourceError(
      'RESEARCH_FILE_UNAVAILABLE',
      'Platform file download returned a business error.',
    );
  }
}
