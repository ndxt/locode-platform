import {
  ResearchSourceError,
  type ResearchSearchProvider,
} from '@local/claude-code-agent-runtime/browser';
import { resolveLocodeFetch, type LocodeAuthCredential } from './client.js';

export interface LocodeResearchRuntimeClientOptions {
  /** Explicit full research endpoint. Never inferred from the Locode business API URL. */
  endpoint: string;
  auth?: LocodeAuthCredential;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxResponseBytes?: number;
}

export function createLocodeResearchRuntimeSearchProvider(
  options: LocodeResearchRuntimeClientOptions,
): ResearchSearchProvider {
  let endpoint: URL;
  try {
    endpoint = new URL(options.endpoint);
  } catch {
    throw new ResearchSourceError(
      'RESEARCH_INPUT_INVALID',
      'Research runtime endpoint is invalid.',
    );
  }
  if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password)
    throw new ResearchSourceError(
      'RESEARCH_INPUT_INVALID',
      'Research runtime endpoint must be an explicit credential-free HTTP(S) URL.',
    );
  const fetcher = resolveLocodeFetch(options.fetchImpl);
  const timeoutMs = options.timeoutMs ?? 60_000;
  const maxResponseBytes = options.maxResponseBytes ?? 1_000_000;
  if ([timeoutMs, maxResponseBytes].some((value) => !Number.isSafeInteger(value) || value < 1))
    throw new ResearchSourceError(
      'RESEARCH_INPUT_INVALID',
      'Research runtime budgets must be positive integers.',
    );
  return async ({ query, maxResults, domains, scope, signal }) => {
    signal?.throwIfAborted();
    const controller = new AbortController();
    const abort = () => controller.abort(signal?.reason);
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    const timer = setTimeout(
      () =>
        controller.abort(
          new ResearchSourceError(
            'RESEARCH_SEARCH_FAILED',
            'Configured research runtime timed out.',
            true,
          ),
        ),
      timeoutMs,
    );
    try {
      const headers = new Headers({
        'content-type': 'application/json',
        'X-Locode-Application-Id': scope.applicationId,
        'X-Locode-Reference-Kind': 'resource',
      });
      if (options.auth?.kind === 'session') headers.set('x-auth-token', options.auth.token);
      if (options.auth?.kind === 'bearer')
        headers.set('authorization', `Bearer ${options.auth.token}`);
      const response = await withAbort(
        fetcher(endpoint, {
          method: 'POST',
          headers,
          redirect: 'manual',
          body: JSON.stringify({
            query,
            maxResults,
            ...(domains ? { domains } : {}),
            applicationId: scope.applicationId,
            topUnit: scope.topUnit,
            sessionId: scope.sessionId,
          }),
          signal: controller.signal,
        }),
        controller.signal,
      );
      if (!response.ok)
        throw new ResearchSourceError(
          'RESEARCH_SEARCH_FAILED',
          `Configured research runtime failed: HTTP ${response.status}.`,
          response.status >= 500,
        );
      const raw = await readResponse(response, maxResponseBytes, controller.signal);
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
        throw new ResearchSourceError(
          'RESEARCH_SEARCH_FAILED',
          'Research runtime returned an invalid response.',
        );
      const result = parsed as Record<string, unknown>;
      if (result.status === 'not_configured' || result.status === 'unsupported') {
        if (typeof result.reason !== 'string')
          throw new ResearchSourceError(
            'RESEARCH_SEARCH_FAILED',
            'Research runtime returned an invalid availability result.',
          );
        return { status: result.status, reason: result.reason.slice(0, 1_000) };
      }
      if ((result.status === 'ok' || result.status === 'empty') && Array.isArray(result.sources))
        return { status: 'ok', sources: result.sources };
      if (
        result.status === 'failed' &&
        result.error &&
        typeof result.error === 'object' &&
        !Array.isArray(result.error)
      ) {
        const failure = result.error as Record<string, unknown>;
        if (
          failure.code === 'RESEARCH_SEARCH_FAILED' &&
          typeof failure.message === 'string' &&
          typeof failure.retryable === 'boolean'
        )
          throw new ResearchSourceError(
            'RESEARCH_SEARCH_FAILED',
            'Configured research runtime search failed.',
            failure.retryable,
          );
      }
      throw new ResearchSourceError(
        'RESEARCH_SEARCH_FAILED',
        'Research runtime did not return valid search evidence.',
        true,
      );
    } catch (error) {
      if (error instanceof ResearchSourceError) throw error;
      throw new ResearchSourceError(
        'RESEARCH_SEARCH_FAILED',
        'Configured research runtime request failed.',
        true,
      );
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  };
}

async function readResponse(
  response: Response,
  maxBytes: number,
  signal: AbortSignal,
): Promise<string> {
  const declared = response.headers.get('content-length');
  if (declared && /^\d+$/.test(declared) && Number(declared) > maxBytes)
    throw new ResearchSourceError(
      'RESEARCH_SEARCH_FAILED',
      'Research runtime response exceeds its byte budget.',
    );
  if (!response.body)
    throw new ResearchSourceError(
      'RESEARCH_SEARCH_FAILED',
      'Research runtime returned no response body.',
    );
  const reader = response.body.getReader();
  let size = 0;
  let text = '';
  const decoder = new TextDecoder();
  let completed = false;
  try {
    while (true) {
      const next = await withAbort(reader.read(), signal);
      if (next.done) {
        completed = true;
        break;
      }
      size += next.value.byteLength;
      if (size > maxBytes)
        throw new ResearchSourceError(
          'RESEARCH_SEARCH_FAILED',
          'Research runtime response exceeds its byte budget.',
        );
      text += decoder.decode(next.value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    if (!completed) void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

async function withAbort<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  let abort: (() => void) | undefined;
  const aborted = new Promise<never>((_resolve, reject) => {
    abort = () =>
      reject(
        signal.reason instanceof Error
          ? signal.reason
          : new Error('Research runtime request aborted.'),
      );
    signal.addEventListener('abort', abort, { once: true });
  });
  try {
    return await Promise.race([pending, aborted]);
  } finally {
    if (abort) signal.removeEventListener('abort', abort);
  }
}
