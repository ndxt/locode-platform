import { createHash } from 'node:crypto';

export interface RuntimeAssistantPolicy {
  schemaVersion: 1 | 2;
  enabled: boolean;
  allowedApiIds: string[];
  apiDefinitionDigests: Record<string, string>;
  attachments: boolean;
  limits: { maxSessionsPerUser: number; maxMessageChars: number; maxToolCallsPerTurn: number };
  digest: string;
}

export class RuntimePolicyError extends Error {
  constructor(
    public readonly status: 403 | 409 | 413 | 429 | 503,
    message: string,
  ) {
    super(message);
  }
}

export function parseRuntimePolicy(value: unknown): RuntimeAssistantPolicy {
  const record = (item: unknown): item is Record<string, unknown> =>
    !!item && typeof item === 'object' && !Array.isArray(item);
  if (value === undefined || value === null)
    value = { schemaVersion: 1, enabled: false, allowedApiIds: [] };
  const invalid = () => {
    throw new RuntimePolicyError(503, 'Invalid application assistant configuration.');
  };
  if (
    !record(value) ||
    ![1, 2].includes(value.schemaVersion as number) ||
    typeof value.enabled !== 'boolean' ||
    (value.schemaVersion === 1 &&
      (!Array.isArray(value.allowedApiIds) ||
        value.allowedApiIds.length > 200 ||
        value.allowedApiIds.some(
          (id) => typeof id !== 'string' || !id.trim() || id.length > 128,
        ))) ||
    (value.schemaVersion === 2 &&
      (value.allowedApiIds !== undefined ||
        value.apiDefinitionDigests !== undefined ||
        (value.executionMode !== undefined &&
          !['read-only', 'authorized'].includes(value.executionMode as string)))) ||
    (value.attachments !== undefined && typeof value.attachments !== 'boolean') ||
    Object.keys(value).some(
      (key) =>
        ![
          'schemaVersion',
          ...(value.schemaVersion === 2 ? ['executionMode'] : []),
          'enabled',
          'allowedApiIds',
          'apiDefinitionDigests',
          'attachments',
          'limits',
        ].includes(key),
    )
  )
    return invalid();
  const limits = value.limits ?? {};
  if (
    !record(limits) ||
    Object.keys(limits).some(
      (key) => !['maxSessionsPerUser', 'maxMessageChars', 'maxToolCallsPerTurn'].includes(key),
    )
  )
    return invalid();
  const limit = (key: string, fallback: number, max: number) => {
    const number = limits[key] ?? fallback;
    if (typeof number !== 'number' || !Number.isInteger(number) || number < 1 || number > max)
      return invalid();
    return number;
  };
  const allowedApiIds = [
    ...new Set(((value.allowedApiIds ?? []) as string[]).map((id) => id.trim())),
  ].sort();
  const definitions = value.apiDefinitionDigests ?? {};
  if (
    !record(definitions) ||
    Object.entries(definitions).some(
      ([id, digest]) =>
        !allowedApiIds.includes(id) || typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest),
    )
  )
    return invalid();
  const config = {
    schemaVersion: value.schemaVersion as 1 | 2,
    enabled: value.enabled,
    allowedApiIds,
    apiDefinitionDigests: Object.fromEntries(
      Object.entries(definitions).sort(([a], [b]) => a.localeCompare(b)),
    ) as Record<string, string>,
    attachments: value.attachments === true,
    limits: {
      maxSessionsPerUser: limit('maxSessionsPerUser', 10, 50),
      maxMessageChars: limit('maxMessageChars', 8000, 32000),
      maxToolCallsPerTurn: limit('maxToolCallsPerTurn', 12, 16),
    },
  };
  return { ...config, digest: createHash('sha256').update(JSON.stringify(config)).digest('hex') };
}

export function requireRuntimePolicy(policy?: RuntimeAssistantPolicy): RuntimeAssistantPolicy {
  if (!policy?.enabled) throw new RuntimePolicyError(403, 'Application assistant is disabled.');
  return policy;
}

export function createRuntimeToolGate(policy: RuntimeAssistantPolicy) {
  let calls = 0;
  return (apiId: string) => {
    requireRuntimePolicy(policy);
    if (policy.schemaVersion === 1 && !policy.allowedApiIds.includes(apiId))
      throw new RuntimePolicyError(403, 'API is outside assistant capability scope.');
    if (++calls > policy.limits.maxToolCallsPerTurn)
      throw new RuntimePolicyError(429, 'Assistant tool call limit reached.');
  };
}
