import type { AgentTraceSinkLike } from '../protocol/trace.js';

export interface ModelDebugOptions {
  debug?: boolean;
  debugRaw?: boolean;
  debugSink?: (label: string, payload: Record<string, unknown>) => void;
  debugSinkRaw?: boolean;
  trace?: AgentTraceSinkLike;
}

export function debug(
  options: ModelDebugOptions,
  label: string,
  payload: Record<string, unknown>,
): void {
  if (!options.debug && !options.debugRaw && !options.debugSink) return;
  const sinkValue = options.debugSinkRaw ? payload : redactDebugPayload(payload);
  try {
    options.debugSink?.(label, sinkValue);
  } catch {
    // Debug sinks must never affect model streaming.
  }
  const value = options.debugRaw ? payload : redactDebugPayload(payload);
  if (options.debug || options.debugRaw) console.error(`[model:${label}] ${JSON.stringify(value)}`);
}

export function normalizeError(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
    };
  }
  return { message: String(error) };
}

function redactDebugPayload(payload: Record<string, unknown>): Record<string, unknown> {
  const rest = { ...payload };
  delete rest.raw;
  return redactDebugValue(rest) as Record<string, unknown>;
}

function redactDebugValue(value: unknown): unknown {
  if (typeof value === 'string') {
    return value.replace(
      /data:(image\/[A-Za-z0-9.+-]+);base64,[A-Za-z0-9+/=_-]+/g,
      (_match, mimeType: string) => `data:${mimeType};base64,<redacted>`,
    );
  }
  if (Array.isArray(value)) return value.map(redactDebugValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, nested]) => [
        key,
        redactDebugValue(nested),
      ]),
    );
  }
  return value;
}
