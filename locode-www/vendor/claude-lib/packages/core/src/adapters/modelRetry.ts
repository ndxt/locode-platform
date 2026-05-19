import type { ModelRequest } from './types.js'
import type { ModelProviderProfile } from './modelProfiles/types.js'
import type { OpenAICompatibleModelAdapterOptions } from './model.js'
import { debug } from './modelDebug.js'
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
        input.setModel(model)
        return { type: 'ok', response }
      }

      const body = await response.text().catch(() => '')
      const error = modelRequestError(response.status, body)
      if (attempt < maxRetries && retryStatusCodes.has(response.status)) {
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
      return { type: 'error', error }
    } catch (error) {
      if (input.signal.aborted) {
        return { type: 'error', error: error instanceof Error ? error : new Error(String(error)) }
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
      return { type: 'error', error: error instanceof Error ? error : new Error(String(error)) }
    }
  }
}

function modelRequestError(status: number, body: string): Error {
  const normalized = body.toLowerCase()
  const code =
    normalized.includes('prompt') && (normalized.includes('too long') || normalized.includes('maximum context'))
      ? 'prompt_too_long'
      : `http_${status}`
  const error = new Error(`Model request failed (${code}): ${status} ${body}`)
  error.name = code
  return error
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
