import type { ModelRequest } from './types.js';

interface ModelHeaderOptions {
  provider?: string;
  baseURL?: string;
  headers?: Record<string, string>;
}

// Keep routing identity independent of model, thinking mode and retry attempt.
// Hosts should pass the conversation ID; standalone calls share an adapter-local fallback.
export function createModelRequestHeaders(options: ModelHeaderOptions) {
  let fallbackSessionId: string | undefined;

  return (request: ModelRequest): Record<string, string> | undefined => {
    if (!isOpenCodeGo(options, request)) return options.headers;

    const headers = { ...options.headers };
    if (!hasHeader(headers, 'x-opencode-session')) {
      const sessionId =
        nonEmpty(request.trace?.sessionId) ??
        nonEmpty(request.metadata?.sessionId) ??
        nonEmpty(request.trace?.rootSessionId) ??
        (fallbackSessionId ??= `shenbi_${
          globalThis.crypto?.randomUUID?.() ??
          `${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`
        }`);
      setHeader(headers, 'x-opencode-session', sessionId);
    }
    if (!hasHeader(headers, 'user-agent')) {
      setHeader(headers, 'user-agent', 'shenbi-agent/0.1.0');
    }
    return headers;
  };
}

function isOpenCodeGo(options: ModelHeaderOptions, request: ModelRequest): boolean {
  const provider = nonEmpty(options.provider) ?? nonEmpty(request.metadata?.provider);
  if (provider?.toLowerCase() === 'opencode-go') return true;
  if (!options.baseURL) return false;
  try {
    const url = new URL(options.baseURL);
    return url.hostname === 'opencode.ai' && /^\/zen\/go(?:\/|$)/.test(url.pathname);
  } catch {
    return false;
  }
}

function hasHeader(headers: Record<string, string>, name: string): boolean {
  return Object.entries(headers).some(
    ([key, value]) => key.toLowerCase() === name && nonEmpty(value) !== undefined,
  );
}

function setHeader(headers: Record<string, string>, name: string, value: string): void {
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === name) delete headers[key];
  }
  headers[name] = value;
}

function nonEmpty(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}
