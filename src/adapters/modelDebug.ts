import type { OpenAICompatibleModelAdapterOptions } from './model.js'

export function debug(
  options: OpenAICompatibleModelAdapterOptions,
  label: string,
  payload: Record<string, unknown>,
): void {
  if (!options.debug && !options.debugRaw && !options.debugSink) return
  const sinkValue = options.debugSinkRaw ? payload : redactDebugPayload(payload)
  try {
    options.debugSink?.(label, sinkValue)
  } catch {
    // Debug sinks must never affect model streaming.
  }
  const value = options.debugRaw ? payload : redactDebugPayload(payload)
  if (options.debug || options.debugRaw) console.error(`[model:${label}] ${JSON.stringify(value)}`)
}

export function normalizeError(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
    }
  }
  return { message: String(error) }
}

function redactDebugPayload(payload: Record<string, unknown>): Record<string, unknown> {
  const { raw: _raw, ...rest } = payload
  return rest
}
