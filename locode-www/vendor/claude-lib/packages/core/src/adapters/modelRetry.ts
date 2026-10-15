import type { ModelRequest } from './types.js';
import type { ModelProviderProfile } from './modelProfiles/types.js';
import type { OpenAICompatibleModelAdapterOptions } from './model.js';
import { debug } from './modelDebug.js';
import { createModelStreamDiagnostics, createStructuredModelError } from './modelErrors.js';
import { createAgentTraceContext, emitAgentTrace, toAgentTraceError } from '../protocol/trace.js';
import { buildRequestBody, resolveMaxTokensField, resolveToolChoice } from './modelRequest.js';

export type ModelAdmissionPriority = 'foreground' | 'background';
export type ModelEndpointKind = 'auto' | 'local' | 'remote';

export interface ModelAdmissionPoolDescriptor {
  provider: string;
  baseURL: string;
  credential?: string;
  organization?: string;
  modelFamily: string;
  endpointKind?: ModelEndpointKind;
}

export interface ModelAdmissionRequest {
  pool: ModelAdmissionPoolDescriptor;
  requestId: string;
  rootRunId: string;
  priority: ModelAdmissionPriority;
  attempt: number;
  signal: AbortSignal;
}

export interface ModelAdmissionReleaseOutcome {
  success: boolean;
  status?: number;
  headers?: Headers;
  aborted?: boolean;
}

export interface ModelAdmissionLease {
  poolId: string;
  endpointKind: Exclude<ModelEndpointKind, 'auto'>;
  queueWaitMs: number;
  active: number;
  limit: number;
  release(outcome: ModelAdmissionReleaseOutcome): void;
}

export interface ModelRetryAdmissionRequest extends ModelAdmissionRequest {
  status?: number;
  headers?: Headers;
  baseDelayMs: number;
  maxDelayMs: number;
}

export interface ModelRetryAdmissionResult {
  delayMs: number;
  retryAfterMs?: number;
  dimension?: string;
  poolId: string;
  limit: number;
  retryBudgetRemaining?: number;
  retryWaitRemainingMs?: number;
}

export interface ModelAdmissionController {
  acquire(request: ModelAdmissionRequest): Promise<ModelAdmissionLease>;
  waitForRetry(request: ModelRetryAdmissionRequest): Promise<ModelRetryAdmissionResult>;
}

export async function fetchModelResponse(input: {
  options: OpenAICompatibleModelAdapterOptions;
  request: ModelRequest;
  requestId: string;
  url: string;
  profile: ModelProviderProfile;
  messages: unknown[];
  tools: unknown[];
  signal: AbortSignal;
  clientSignal?: AbortSignal;
  model: string;
  setModel(model: string): void;
  buildRequestBody?: (model: string) => Record<string, unknown>;
  debugToolChoice?: unknown;
  debugMaxTokensField?: string;
}): Promise<
  | {
      type: 'ok';
      response: Response;
      releaseAdmission(outcome?: Pick<ModelAdmissionReleaseOutcome, 'success' | 'aborted'>): void;
    }
  | { type: 'error'; error: Error }
> {
  const maxRetries = Math.max(0, input.options.maxRetries ?? 0);
  const retryStatusCodes = new Set(
    input.options.retryStatusCodes ??
      input.profile.request?.retryStatusCodes ?? [429, 500, 502, 503, 504, 529],
  );
  let model = input.model;
  let usingFallback = false;
  let attempt = 0;

  while (true) {
    const attemptStartedAt = Date.now();
    const requestBody = input.buildRequestBody
      ? input.buildRequestBody(model)
      : buildRequestBody(
          input.options,
          input.profile,
          input.request,
          model,
          input.messages,
          input.tools,
        );
    debug(input.options, 'request', {
      requestId: input.requestId,
      url: input.url,
      model,
      profile: input.profile.id,
      attempt,
      messageCount: input.request.messages.length,
      toolCount: input.request.tools.length,
      toolChoice:
        input.debugToolChoice ?? resolveToolChoice(input.options, input.profile, input.request),
      maxTokens: input.options.maxTokens,
      maxTokensField:
        input.debugMaxTokensField ?? resolveMaxTokensField(input.options, input.profile),
      temperature: input.options.temperature,
      topP: input.options.topP,
    });
    debug(input.options, 'input', {
      requestId: input.requestId,
      url: input.url,
      body: requestBody,
    });
    const traceContext = createAgentTraceContext({
      ...input.request.trace,
      modelRequestId: input.requestId,
      spanId: `span_${input.requestId}_attempt_${attempt}`,
      parentSpanId: input.request.trace?.spanId,
    });
    const pool = openAIAdmissionPool(input.options, input.profile, model);
    const admissionRequest = createAdmissionRequest(
      input.request,
      input.requestId,
      pool,
      attempt,
      input.signal,
    );
    let lease: ModelAdmissionLease | undefined;
    emitAgentTrace(input.options.trace, {
      source: 'core.model.upstream',
      level: 'debug',
      category: 'model',
      name: 'model.upstream.attempt.started',
      context: traceContext,
      data: { attempt, model, profile: input.profile.id },
    });

    try {
      if (input.options.admission) {
        emitSchedulerTrace(input.options, traceContext, 'model.scheduler.queued', 'debug', {
          attempt,
          priority: admissionRequest.priority,
        });
        lease = await input.options.admission.acquire(admissionRequest);
        emitSchedulerTrace(input.options, traceContext, 'model.scheduler.admitted', 'debug', {
          attempt,
          priority: admissionRequest.priority,
          poolId: lease.poolId,
          endpointKind: lease.endpointKind,
          queueWaitMs: lease.queueWaitMs,
          active: lease.active,
          limit: lease.limit,
        });
      }
      const response = await fetch(input.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(input.options.apiKey ? { authorization: `Bearer ${input.options.apiKey}` } : {}),
          ...input.options.headers,
        },
        body: JSON.stringify(requestBody),
        signal: input.signal,
      });
      if (response.ok && response.body) {
        emitAgentTrace(input.options.trace, {
          source: 'core.model.upstream',
          level: 'debug',
          category: 'model',
          name: 'model.upstream.attempt.completed',
          context: traceContext,
          durationMs: Math.max(0, Date.now() - attemptStartedAt),
          data: {
            attempt,
            model,
            status: response.status,
            providerRequestId:
              response.headers.get('x-request-id') ??
              response.headers.get('request-id') ??
              undefined,
          },
        });
        input.setModel(model);
        const releaseAdmission = once(
          (outcome?: Pick<ModelAdmissionReleaseOutcome, 'success' | 'aborted'>) => {
            lease?.release({
              success: outcome?.success ?? true,
              status: response.status,
              headers: response.headers,
              aborted: outcome?.aborted,
            });
            emitSchedulerTrace(input.options, traceContext, 'model.scheduler.released', 'debug', {
              attempt,
              poolId: lease?.poolId,
              status: response.status,
              success: outcome?.success ?? true,
              aborted: outcome?.aborted,
            });
          },
        );
        return { type: 'ok', response, releaseAdmission };
      }

      const body = await response.text().catch(() => '');
      lease?.release({ success: false, status: response.status, headers: response.headers });
      lease = undefined;
      const error = modelRequestError(input.requestId, response.status, body);
      if (attempt < maxRetries && retryStatusCodes.has(response.status)) {
        emitAgentTrace(input.options.trace, {
          source: 'core.model.upstream',
          level: 'warn',
          category: 'model',
          name: 'model.upstream.attempt.retrying',
          context: traceContext,
          data: { attempt, model, status: response.status },
          error: toAgentTraceError(error),
        });
        const retryError = await delayForRetry({
          options: input.options,
          request: input.request,
          requestId: input.requestId,
          admissionRequest,
          attempt,
          status: response.status,
          headers: response.headers,
          signal: input.signal,
          traceContext,
          cause: error,
        });
        if (retryError) return { type: 'error', error: retryError };
        attempt += 1;
        continue;
      }
      if (input.options.fallbackModel && !usingFallback) {
        emitAgentTrace(input.options.trace, {
          source: 'core.model.upstream',
          level: 'warn',
          category: 'model',
          name: 'model.upstream.fallback.selected',
          context: traceContext,
          data: { fromModel: model, toModel: input.options.fallbackModel },
          error: toAgentTraceError(error),
        });
        usingFallback = true;
        model = input.options.fallbackModel;
        attempt = 0;
        continue;
      }
      emitAgentTrace(input.options.trace, {
        source: 'core.model.upstream',
        level: 'error',
        category: 'model',
        name: 'model.upstream.attempt.failed',
        context: traceContext,
        durationMs: Math.max(0, Date.now() - attemptStartedAt),
        data: { attempt, model, status: response.status },
        error: toAgentTraceError(error),
      });
      return { type: 'error', error };
    } catch (error) {
      lease?.release({ success: false, aborted: input.signal.aborted });
      lease = undefined;
      if (isAdmissionError(error)) {
        const structured = admissionOrAbortError(
          input.requestId,
          error,
          input.signal,
          input.clientSignal,
        );
        emitSchedulerTrace(
          input.options,
          traceContext,
          'model.scheduler.failed',
          'warn',
          {
            attempt,
          },
          structured,
        );
        return { type: 'error', error: structured };
      }
      if (input.signal.aborted) {
        const structured = transportError(
          input.requestId,
          error,
          input.clientSignal?.aborted ? 'client_abort' : 'server_abort',
        );
        emitAgentTrace(input.options.trace, {
          source: 'core.model.upstream',
          level: input.clientSignal?.aborted ? 'warn' : 'error',
          category: 'model',
          name: 'model.upstream.attempt.failed',
          context: traceContext,
          durationMs: Math.max(0, Date.now() - attemptStartedAt),
          data: { attempt, model },
          error: toAgentTraceError(structured),
        });
        return {
          type: 'error',
          error: structured,
        };
      }
      if (
        input.request.networkRetryPolicy !== 'continuous-5-10-20' &&
        attempt < maxRetries &&
        isRetryableNetworkError(error)
      ) {
        const retryError = await delayForRetry({
          options: input.options,
          request: input.request,
          requestId: input.requestId,
          admissionRequest,
          attempt,
          signal: input.signal,
          traceContext,
          cause: error,
        });
        if (retryError) return { type: 'error', error: retryError };
        attempt += 1;
        continue;
      }
      if (
        input.request.networkRetryPolicy !== 'continuous-5-10-20' &&
        input.options.fallbackModel &&
        !usingFallback
      ) {
        usingFallback = true;
        model = input.options.fallbackModel;
        attempt = 0;
        continue;
      }
      const structured = transportError(input.requestId, error, 'network_error');
      emitAgentTrace(input.options.trace, {
        source: 'core.model.upstream',
        level: 'error',
        category: 'model',
        name: 'model.upstream.attempt.failed',
        context: traceContext,
        durationMs: Math.max(0, Date.now() - attemptStartedAt),
        data: { attempt, model },
        error: toAgentTraceError(structured),
      });
      return { type: 'error', error: structured };
    }
  }
}

function modelRequestError(requestId: string, status: number, body: string): Error {
  const normalized = body.toLowerCase();
  const code =
    normalized.includes('prompt') &&
    (normalized.includes('too long') || normalized.includes('maximum context'))
      ? 'prompt_too_long'
      : `http_${status}`;
  return createStructuredModelError({
    code,
    message: `Model request failed (${code}): HTTP ${status}.`,
    source: 'provider',
    retryable: status === 429 || status >= 500,
    diagnostics: createModelStreamDiagnostics(requestId, {
      transportEnd: 'http_error',
      protocolOutcome: 'provider_failed',
    }),
    details: { status, body },
  });
}

function transportError(
  requestId: string,
  cause: unknown,
  transportEnd: 'client_abort' | 'server_abort' | 'network_error',
): Error {
  return createStructuredModelError({
    code:
      transportEnd === 'client_abort'
        ? 'MODEL_REQUEST_ABORTED'
        : transportEnd === 'server_abort'
          ? 'MODEL_REQUEST_TIMEOUT'
          : 'MODEL_NETWORK_ERROR',
    message: cause instanceof Error ? cause.message : String(cause),
    source: 'transport',
    retryable: transportEnd !== 'client_abort',
    diagnostics: createModelStreamDiagnostics(requestId, {
      transportEnd,
      protocolOutcome: transportEnd === 'network_error' ? 'unknown' : 'aborted',
    }),
    cause,
  });
}

function isRetryableNetworkError(error: unknown): boolean {
  if (!(error instanceof Error)) return true;
  return error.name !== 'AbortError';
}

async function delayForRetry(input: {
  options: OpenAICompatibleModelAdapterOptions;
  request: ModelRequest;
  requestId: string;
  admissionRequest: ModelAdmissionRequest;
  attempt: number;
  status?: number;
  headers?: Headers;
  signal: AbortSignal;
  traceContext: ReturnType<typeof createAgentTraceContext>;
  cause: unknown;
}): Promise<Error | undefined> {
  try {
    const baseDelayMs = Math.max(0, input.options.retryBaseDelayMs ?? 500);
    const maxDelayMs = Math.max(baseDelayMs, input.options.retryMaxDelayMs ?? 8000);
    const retryAfterMs = retryDelayFromHeaders(input.headers);
    const dimension = retryLimitDimension(input.headers);
    emitSchedulerTrace(
      input.options,
      input.traceContext,
      input.status === 429 || input.status === 503 || input.status === 529
        ? 'model.scheduler.rate_limited'
        : 'model.scheduler.backing_off',
      'warn',
      {
        attempt: input.attempt,
        status: input.status,
        retryAfterMs,
        retryAt:
          retryAfterMs === undefined
            ? undefined
            : new Date(Date.now() + retryAfterMs).toISOString(),
        dimension,
      },
      input.cause,
    );

    let result: ModelRetryAdmissionResult;
    if (input.options.admission) {
      result = await input.options.admission.waitForRetry({
        ...input.admissionRequest,
        status: input.status,
        headers: input.headers,
        baseDelayMs,
        maxDelayMs,
      });
    } else {
      const jitterCap = Math.min(maxDelayMs, baseDelayMs * 2 ** input.attempt);
      const delayMs = Math.max(retryAfterMs ?? 0, Math.random() * jitterCap);
      await abortableDelay(delayMs, input.signal);
      result = { delayMs, retryAfterMs, dimension, poolId: 'unmanaged', limit: 0 };
    }
    emitSchedulerTrace(input.options, input.traceContext, 'model.scheduler.retrying', 'warn', {
      attempt: input.attempt,
      status: input.status,
      delayMs: Math.round(result.delayMs),
      retryAfterMs: result.retryAfterMs,
      dimension: result.dimension,
      poolId: result.poolId,
      limit: result.limit,
      retryBudgetRemaining: result.retryBudgetRemaining,
      retryWaitRemainingMs: result.retryWaitRemainingMs,
    });
    return undefined;
  } catch (error) {
    const structured = isAdmissionError(error)
      ? admissionOrAbortError(input.requestId, error, input.signal, input.request.signal)
      : input.signal.aborted
        ? admissionOrAbortError(
            input.requestId,
            createAdmissionError(
              'AGENT_CANCELED',
              'The model request was canceled while waiting to retry.',
            ),
            input.signal,
            input.request.signal,
          )
        : transportError(input.requestId, error, 'network_error');
    emitSchedulerTrace(
      input.options,
      input.traceContext,
      'model.scheduler.retry_failed',
      'warn',
      { attempt: input.attempt, status: input.status },
      structured,
    );
    return structured;
  }
}

function openAIAdmissionPool(
  options: OpenAICompatibleModelAdapterOptions,
  profile: ModelProviderProfile,
  model: string,
): ModelAdmissionPoolDescriptor {
  return {
    provider: options.provider ?? profile.id,
    baseURL: options.baseURL,
    credential:
      options.apiKey ??
      headerValue(options.headers, 'authorization') ??
      headerValue(options.headers, 'x-api-key'),
    organization: headerValue(options.headers, 'openai-organization'),
    modelFamily: model,
  };
}

function createAdmissionRequest(
  request: ModelRequest,
  requestId: string,
  pool: ModelAdmissionPoolDescriptor,
  attempt: number,
  signal: AbortSignal,
): ModelAdmissionRequest {
  return {
    pool,
    requestId,
    rootRunId: request.trace?.rootRunId ?? request.trace?.runId ?? requestId,
    priority: modelAdmissionPriority(request),
    attempt,
    signal,
  };
}

function modelAdmissionPriority(request: ModelRequest): ModelAdmissionPriority {
  const requested = request.metadata?.modelAdmissionPriority;
  if (requested === 'foreground' || requested === 'background') return requested;
  return request.trace?.parentRunId ||
    request.metadata?.subagent === true ||
    request.metadata?.isSubagent === true ||
    request.metadata?.agentRole === 'subagent'
    ? 'background'
    : 'foreground';
}

function emitSchedulerTrace(
  options: OpenAICompatibleModelAdapterOptions,
  context: ReturnType<typeof createAgentTraceContext>,
  name: string,
  level: 'debug' | 'info' | 'warn' | 'error',
  data?: Record<string, unknown>,
  error?: unknown,
): void {
  emitAgentTrace(options.trace, {
    source: 'core.model.scheduler',
    level,
    category: 'scheduler',
    name,
    context,
    data,
    ...(error === undefined ? {} : { error: toAgentTraceError(error) }),
  });
}

export function retryDelayFromHeaders(
  headers: Headers | undefined,
  now = Date.now(),
): number | undefined {
  if (!headers) return undefined;
  const retryAfter = parseRetryAfter(headers.get('retry-after'), now);
  if (retryAfter !== undefined) return retryAfter;
  const resets = [
    'x-ratelimit-reset-requests',
    'x-ratelimit-reset-tokens',
    'anthropic-ratelimit-requests-reset',
    'anthropic-ratelimit-tokens-reset',
    'ratelimit-reset',
  ]
    .map((name) => parseRateLimitReset(headers.get(name), now))
    .filter((value): value is number => value !== undefined);
  return resets.length > 0 ? Math.max(...resets) : undefined;
}

export function retryLimitDimension(headers: Headers | undefined): string | undefined {
  if (!headers) return undefined;
  const requests =
    headers.get('x-ratelimit-remaining-requests') ??
    headers.get('anthropic-ratelimit-requests-remaining');
  const tokens =
    headers.get('x-ratelimit-remaining-tokens') ??
    headers.get('anthropic-ratelimit-tokens-remaining');
  const requestsExhausted = requests !== null && Number(requests) <= 0;
  const tokensExhausted = tokens !== null && Number(tokens) <= 0;
  if (requestsExhausted && tokensExhausted) return 'requests,tokens';
  if (requestsExhausted) return 'requests';
  if (tokensExhausted) return 'tokens';
  return headers.get('retry-after') ? 'provider' : undefined;
}

function parseRetryAfter(value: string | null, now: number): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? Math.max(0, timestamp - now) : undefined;
}

function parseRateLimitReset(value: string | null, now: number): number | undefined {
  if (!value) return undefined;
  const normalized = value.trim().toLowerCase();
  const duration = parseDurationMs(normalized);
  if (duration !== undefined) return duration;
  const numeric = Number(normalized);
  if (Number.isFinite(numeric)) {
    if (numeric > 10000000000) return Math.max(0, numeric - now);
    if (numeric > 1000000000) return Math.max(0, numeric * 1000 - now);
    if (numeric >= 0) return numeric * 1000;
  }
  const timestamp = Date.parse(normalized);
  return Number.isFinite(timestamp) ? Math.max(0, timestamp - now) : undefined;
}

function parseDurationMs(value: string): number | undefined {
  const parts = [...value.matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h)/g)];
  if (parts.length === 0 || parts.map((part) => part[0]).join('') !== value) return undefined;
  return parts.reduce((total, part) => {
    const amount = Number(part[1]);
    const unit = part[2];
    return (
      total + amount * (unit === 'ms' ? 1 : unit === 's' ? 1000 : unit === 'm' ? 60000 : 3600000)
    );
  }, 0);
}

export async function abortableDelay(delayMs: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted)
    throw createAdmissionError('AGENT_CANCELED', 'The model request was canceled.');
  if (delayMs <= 0) return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(done, delayMs);
    const abort = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      reject(createAdmissionError('AGENT_CANCELED', 'The model request was canceled.'));
    };
    function done() {
      signal.removeEventListener('abort', abort);
      resolve();
    }
    signal.addEventListener('abort', abort, { once: true });
  });
}

function admissionOrAbortError(
  requestId: string,
  error: unknown,
  signal: AbortSignal,
  clientSignal: AbortSignal | undefined,
): Error {
  const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined;
  if (code === 'AGENT_CANCELED' && signal.aborted && !clientSignal?.aborted) {
    return transportError(requestId, error, 'server_abort');
  }
  const record =
    error && typeof error === 'object'
      ? (error as { code?: unknown; message?: unknown; retryable?: unknown })
      : undefined;
  const canceled = record?.code === 'AGENT_CANCELED';
  return createStructuredModelError({
    code: typeof record?.code === 'string' ? record.code : 'AGENT_MODEL_ADMISSION_FAILED',
    message: typeof record?.message === 'string' ? record.message : String(error),
    source: 'scheduler',
    retryable: typeof record?.retryable === 'boolean' ? record.retryable : false,
    diagnostics: createModelStreamDiagnostics(requestId, {
      transportEnd: canceled ? 'client_abort' : 'http_error',
      protocolOutcome: canceled ? 'aborted' : 'provider_failed',
    }),
    cause: error,
  });
}

function isAdmissionError(error: unknown): boolean {
  const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined;
  return typeof code === 'string' && code.startsWith('AGENT_');
}

function createAdmissionError(code: string, message: string): Error {
  const error = new Error(message) as Error & { code: string; source: string; retryable: boolean };
  error.name = 'ModelAdmissionError';
  error.code = code;
  error.source = 'scheduler';
  error.retryable = false;
  return error;
}

function headerValue(
  headers: Record<string, string> | undefined,
  name: string,
): string | undefined {
  const normalized = name.toLowerCase();
  return Object.entries(headers ?? {}).find(([key]) => key.toLowerCase() === normalized)?.[1];
}

function once<Args extends unknown[]>(callback: (...args: Args) => void): (...args: Args) => void {
  let called = false;
  return (...args) => {
    if (called) return;
    called = true;
    callback(...args);
  };
}
