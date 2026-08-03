const SENSITIVE_KEYS = new Set([
  'password',
  'passwd',
  'pwd',
  'token',
  'authtoken',
  'accesstoken',
  'refreshtoken',
  'authorization',
  'secret',
  'clientsecret',
  'accesskey',
  'accesskeyid',
  'secretaccesskey',
  'connectionstring',
  'jdbcurl',
  'serviceurl',
  'databaseurl',
]);

const LOWERCASE_USERNAME_KEYS = new Set(['username', 'user_name']);

/**
 * Remove credentials from values returned through Locode MCP tools.
 *
 * Backend services still receive and parse their complete response internally;
 * sanitizing happens only after a tool result has been produced.
 */
export function sanitizeLocodeMcpOutput(value: unknown): unknown {
  return sanitizeValue(value, new WeakSet<object>());
}

export function sanitizeLocodeMcpMessage(value: unknown): string {
  const message = value instanceof Error ? value.message : String(value);
  return sanitizeString(message);
}

function sanitizeValue(value: unknown, seen: WeakSet<object>): unknown {
  if (typeof value === 'string') return sanitizeString(value);
  if (!value || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  if (Array.isArray(value)) {
    const sanitized = value.map((item) => sanitizeValue(item, seen));
    seen.delete(value);
    return sanitized;
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, nestedValue] of Object.entries(value)) {
    if (isSensitiveKey(key)) continue;
    sanitized[key] = sanitizeValue(nestedValue, seen);
  }
  seen.delete(value);
  return sanitized;
}

function isSensitiveKey(key: string): boolean {
  if (LOWERCASE_USERNAME_KEYS.has(key)) return true;
  return SENSITIVE_KEYS.has(key.replace(/[^a-z0-9]/gi, '').toLowerCase());
}

function sanitizeString(value: string): string {
  if (/^\s*jdbc:/i.test(value) || looksLikeConnectionString(value)) {
    return '[REDACTED_CONNECTION_STRING]';
  }
  return value
    .replace(/\bloc_pat_[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, 'loc_pat_[REDACTED]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^/\s:@]+:[^/\s@]+@/gi, '$1[REDACTED]@');
}

function looksLikeConnectionString(value: string): boolean {
  return (
    /(?:^|;)\s*(?:password|pwd)\s*=/i.test(value) &&
    /(?:^|;)\s*(?:server|host|data\s+source)\s*=/i.test(value)
  );
}
