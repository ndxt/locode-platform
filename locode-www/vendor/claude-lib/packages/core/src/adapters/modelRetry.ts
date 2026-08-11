import type { ModelRequest } from './types.js'
import type { ModelProviderProfile } from './modelProfiles/types.js'
import type { OpenAICompatibleModelAdapterOptions } from './model.js'
import { debug } from './modelDebug.js'
import {
  createModelStreamDiagnostics,
  createStructuredModelError,
} from './modelErrors.js'
import {
  createAgentTraceContext,
  emitAgentTrace,
  toAgentTraceError,
} from '../protocol/trace.js'
import {
  buildRequestBody,
  resolveMaxTokensField,
  resolveToolChoice,
} from './modelRequest.js'

export async function fetchModelResponse(input: {
  options: OpenAICompatibleModelAdapterOptions
  request: ModelRequest
  requestId: string
  url: string
  profile: ModelProviderProfile
  messages: unknown[]
  tools: unknown[]
  signal: AbortSignal
  clientSignal?: AbortSignal
  model: string
  setModel(model: string): void
  buildRequestBody?: (model: string) => Record<string, unknown>
  debugToolChoice?: unknown
  debugMaxTokensField?: string
}): Promise<{ type: 'ok'; response: Response } | { type: 'error'; error: Error }> {
  const maxRetries = Math.max(0, input.options.maxRetries ?? 0)
  const retryStatusCodes = new Set(
    input.options.retryStatusCodes ??
      input.profile.request?.retryStatusCodes ??
      [429, 500, 502, 503, 504, 529],
  )
  let model = input.model
  let usingFallback = false
  let attempt = 0

  while (true) {
    const attemptStartedAt = Date.now()
    const requestBody = input.buildRequestBody
      ? input.buildRequestBody(model)
      : buildRequestBody(
          input.options,
          input.profile,
          input.request,
          model,
          input.messages,
          input.tools,
        )
    debug(input.options, 'request', {
      requestId: input.requestId,
      url: input.url,
      model,
      profile: input.profile.id,
      attempt,
      messageCount: input.request.messages.length,
      toolCount: input.request.tools.length,
      toolChoice: input.debugToolChoice ?? resolveToolChoice(input.options, input.profile, input.request),
      maxTokens: input.options.maxTokens,
      maxTokensField: input.debugMaxTokensField ?? resolveMaxTokensField(input.options, input.profile),
      temperature: input.options.temperature,
      topP: input.options.topP,
    })
    debug(input.options, 'input', {
      requestId: input.requestId,
      url: input.url,
      body: requestBody,
    })
    const traceContext = createAgentTraceContext({
      ...input.request.trace,
      modelRequestId: input.requestId,
      spanId: `span_${input.requestId}_attempt_${attempt}`,
      parentSpanId: input.request.trace?.spanId,
    })
    emitAgentTrace(input.options.trace, {
      source: 'core.model.upstream',
      level: 'debug',
      category: 'model',
      name: 'model.upstream.attempt.started',
      context: traceContext,
      data: { attempt, model, profile: input.profile.id },
    })

    try {
      const response = await fetch(input.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(input.options.apiKey ? { authorization: `Bearer ${input.options.apiKey}` } : {}),
          ...input.options.headers,
        },
        body: JSON.stringify(requestBody),
        signal: input.signal,
      })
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
              response.headers.get('x-request-id') ?? response.headers.get('request-id') ?? undefined,
          },
        })
        input.setModel(model)
        return { type: 'ok', response }
      }

      const body = await response.text().catch(() => '')
      const error = modelRequestError(input.requestId, response.status, body)
      if (attempt < maxRetries && retryStatusCodes.has(response.status)) {
        emitAgentTrace(input.options.trace, {
          source: 'core.model.upstream',
          level: 'warn',
          category: 'model',
          name: 'model.upstream.attempt.retrying',
          context: traceContext,
          data: { attempt, model, status: response.status },
          error: toAgentTraceError(error),
        })
        await delayForRetry(input.options, attempt)
        attempt += 1
        continue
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
        })
        usingFallback = true
        model = input.options.fallbackModel
        attempt = 0
        continue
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
      })
      return { type: 'error', error }
    } catch (error) {
      if (input.signal.aborted) {
        const structured = transportError(
          input.requestId,
          error,
          input.clientSignal?.aborted ? 'client_abort' : 'server_abort',
        )
        emitAgentTrace(input.options.trace, {
          source: 'core.model.upstream',
          level: input.clientSignal?.aborted ? 'warn' : 'error',
          category: 'model',
          name: 'model.upstream.attempt.failed',
          context: traceContext,
          durationMs: Math.max(0, Date.now() - attemptStartedAt),
          data: { attempt, model },
          error: toAgentTraceError(structured),
        })
        return {
          type: 'error',
          error: structured,
        }
      }
      if (attempt < maxRetries && isRetryableNetworkError(error)) {
        await delayForRetry(input.options, attempt)
        attempt += 1
        continue
      }
      if (input.options.fallbackModel && !usingFallback) {
        usingFallback = true
        model = input.options.fallbackModel
        attempt = 0
        continue
      }
      const structured = transportError(input.requestId, error, 'network_error')
      emitAgentTrace(input.options.trace, {
        source: 'core.model.upstream',
        level: 'error',
        category: 'model',
        name: 'model.upstream.attempt.failed',
        context: traceContext,
        durationMs: Math.max(0, Date.now() - attemptStartedAt),
        data: { attempt, model },
        error: toAgentTraceError(structured),
      })
      return { type: 'error', error: structured }
    }
  }
}

function modelRequestError(requestId: string, status: number, body: string): Error {
  const normalized = body.toLowerCase()
  const code =
    normalized.includes('prompt') && (normalized.includes('too long') || normalized.includes('maximum context'))
      ? 'prompt_too_long'
      : `http_${status}`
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
  })
}

function transportError(
  requestId: string,
  cause: unknown,
  transportEnd: 'client_abort' | 'server_abort' | 'network_error',
): Error {
  return createStructuredModelError({
    code: transportEnd === 'client_abort'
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
  })
}

function isRetryableNetworkError(error: unknown): boolean {
  if (!(error instanceof Error)) return true
  return error.name !== 'AbortError'
}

async function delayForRetry(
  options: OpenAICompatibleModelAdapterOptions,
  attempt: number,
): Promise<void> {
  const base = options.retryBaseDelayMs ?? 500
  const max = options.retryMaxDelayMs ?? 8000
  const delay = Math.min(max, base * 2 ** attempt)
  await new Promise(resolve => setTimeout(resolve, delay))
}
