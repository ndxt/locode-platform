import { sanitizeTraceDiagnosticText } from '../protocol/trace.js';
import { createModelStreamDiagnostics, createStructuredModelError } from './modelErrors.js';

interface ProviderCredentials {
  apiKey?: string;
  headers?: Record<string, string>;
}

/** Keep provider diagnoses readable without exposing the response body or credentials. */
export function createProviderHttpError(
  requestId: string,
  status: number,
  body: string,
  credentials: ProviderCredentials,
): Error {
  const normalized = body.toLowerCase();
  const code =
    normalized.includes('prompt') &&
    (normalized.includes('too long') || normalized.includes('maximum context'))
      ? 'prompt_too_long'
      : `http_${status}`;
  const reason = providerReason(body, credentials);
  return createStructuredModelError({
    code,
    message: `Model request failed (${code}): HTTP ${status}.${reason ? ` ${reason}` : ''}`,
    source: 'provider',
    retryable: status === 429 || status >= 500,
    diagnostics: createModelStreamDiagnostics(requestId, {
      transportEnd: 'http_error',
      protocolOutcome: 'provider_failed',
    }),
    details: { status },
  });
}

function providerReason(body: string, credentials: ProviderCredentials): string | undefined {
  // Proxy HTML and arbitrary/plain-text bodies are not safe diagnostic sentences.
  if (body.length > 65_536) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return undefined;
  }
  const root = record(parsed);
  if (!root) return undefined;
  const error = record(root.error) ?? root;
  const rawCode = error.code ?? error.type;
  const providerCode =
    typeof rawCode === 'string' || (typeof rawCode === 'number' && Number.isFinite(rawCode))
      ? diagnostic(String(rawCode), credentials)
      : undefined;
  const label =
    providerCode && providerCode.length <= 64 && /^[A-Za-z0-9_.:-]+$/.test(providerCode)
      ? `[${providerCode}]`
      : undefined;
  const message =
    typeof error.message === 'string' ? diagnostic(error.message, credentials) : undefined;
  return [label, message].filter(Boolean).join(' ') || undefined;
}

function diagnostic(value: string, credentials: ProviderCredentials): string | undefined {
  const secrets = [credentials.apiKey];
  for (const [name, header] of Object.entries(credentials.headers ?? {})) {
    if (/authorization|api[-_]?key|token|secret|cookie|credential/i.test(name)) {
      secrets.push(header, header.replace(/^(?:Bearer|Basic)\s+/i, ''));
    }
  }
  // Replace known values before truncation, including keys without a recognizable prefix.
  for (const secret of secrets
    .filter((item): item is string => Boolean(item))
    .sort((left, right) => right.length - left.length)) {
    value = value.split(secret).join('<redacted>');
  }
  value = value.replace(/\p{Cc}/gu, ' ').replace(/\{[\s\S]*\}/g, '<payload>');
  return sanitizeTraceDiagnosticText(value);
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
