export type AgentTraceLevel = 'off' | 'metadata' | 'detailed';

export type AgentTraceEventLevel = 'debug' | 'info' | 'warn' | 'error';

export const AGENT_TRACE_CATEGORIES = [
  'run',
  'turn',
  'context',
  'compaction',
  'model',
  'tool',
  'permission',
  'checkpoint',
  'subagent',
  'scheduler',
  'workspace',
] as const;

export type AgentTraceCategory = (typeof AGENT_TRACE_CATEGORIES)[number];

export function isAgentTraceCategory(value: unknown): value is AgentTraceCategory {
  return typeof value === 'string' && (AGENT_TRACE_CATEGORIES as readonly string[]).includes(value);
}

export interface AgentTraceContext {
  traceId: string;
  runId: string;
  rootRunId: string;
  parentRunId?: string;
  sessionId?: string;
  rootSessionId?: string;
  agentId?: string;
  turnId?: string;
  modelRequestId?: string;
  toolUseId?: string;
  spanId?: string;
  parentSpanId?: string;
  clientBuildId?: string;
  hostInstanceId?: string;
  pageWorkflowProtocolVersion?: string;
  toolRegistryFingerprint?: string;
  level?: AgentTraceLevel;
}

export interface AgentTraceError {
  name?: string;
  message: string;
  code?: string;
  source?: string;
  retryable?: boolean;
  details?: Record<string, unknown>;
}

export interface AgentTraceEvent {
  schemaVersion: 1;
  timestamp: string;
  source: string;
  sourceSequence: number;
  level: AgentTraceEventLevel;
  category: AgentTraceCategory;
  name: string;
  context: AgentTraceContext;
  durationMs?: number;
  data?: Record<string, unknown>;
  error?: AgentTraceError;
}

export interface AgentTraceSink {
  emit(event: AgentTraceEvent): void | Promise<void>;
  flush?(): void | Promise<void>;
}

export type AgentTraceSinkLike =
  | AgentTraceSink
  | ((event: AgentTraceEvent) => void | Promise<void>);

export type AgentTraceEventInput = Omit<
  AgentTraceEvent,
  'schemaVersion' | 'timestamp' | 'sourceSequence'
> & {
  timestamp?: string;
  sourceSequence?: number;
};

const sourceSequences = new WeakMap<object, Map<string, number>>();

export function createAgentTraceContext(input: Partial<AgentTraceContext> = {}): AgentTraceContext {
  const traceId = nonEmpty(input.traceId) ?? createTraceId('trace');
  const runId = nonEmpty(input.runId) ?? createTraceId('run');
  return {
    traceId,
    runId,
    rootRunId: nonEmpty(input.rootRunId) ?? runId,
    ...(nonEmpty(input.parentRunId) ? { parentRunId: input.parentRunId } : {}),
    ...(nonEmpty(input.sessionId) ? { sessionId: input.sessionId } : {}),
    ...(nonEmpty(input.rootSessionId) ? { rootSessionId: input.rootSessionId } : {}),
    ...(nonEmpty(input.agentId) ? { agentId: input.agentId } : {}),
    ...(nonEmpty(input.turnId) ? { turnId: input.turnId } : {}),
    ...(nonEmpty(input.modelRequestId) ? { modelRequestId: input.modelRequestId } : {}),
    ...(nonEmpty(input.toolUseId) ? { toolUseId: input.toolUseId } : {}),
    ...(nonEmpty(input.spanId) ? { spanId: input.spanId } : {}),
    ...(nonEmpty(input.parentSpanId) ? { parentSpanId: input.parentSpanId } : {}),
    ...(nonEmpty(input.clientBuildId) ? { clientBuildId: input.clientBuildId } : {}),
    ...(nonEmpty(input.hostInstanceId) ? { hostInstanceId: input.hostInstanceId } : {}),
    ...(nonEmpty(input.pageWorkflowProtocolVersion)
      ? { pageWorkflowProtocolVersion: input.pageWorkflowProtocolVersion }
      : {}),
    ...(nonEmpty(input.toolRegistryFingerprint)
      ? { toolRegistryFingerprint: input.toolRegistryFingerprint }
      : {}),
    ...(input.level ? { level: input.level } : {}),
  };
}

export function createChildAgentTraceContext(
  parent: AgentTraceContext,
  input: Partial<AgentTraceContext> = {},
): AgentTraceContext {
  const runId = nonEmpty(input.runId) ?? createTraceId('run');
  const child: Partial<AgentTraceContext> = {
    ...parent,
    ...input,
    traceId: parent.traceId,
    runId,
    rootRunId: parent.rootRunId,
    parentRunId: parent.runId,
  };
  const rootSessionId = parent.rootSessionId ?? parent.sessionId;
  if (rootSessionId !== undefined) child.rootSessionId = rootSessionId;
  else delete child.rootSessionId;
  const parentSpanId = input.parentSpanId ?? parent.spanId;
  if (parentSpanId !== undefined) child.parentSpanId = parentSpanId;
  else delete child.parentSpanId;
  // A child inherits its ancestry, but not the parent's current operation identifiers.
  for (const key of ['spanId', 'turnId', 'modelRequestId', 'toolUseId'] as const) {
    if (input[key] === undefined) delete child[key];
  }
  return createAgentTraceContext(child);
}

export function emitAgentTrace(
  sink: AgentTraceSinkLike | undefined,
  input: AgentTraceEventInput,
): AgentTraceEvent | undefined {
  if (!sink || input.context.level === 'off') return undefined;
  const event: AgentTraceEvent = {
    ...input,
    schemaVersion: 1,
    timestamp: input.timestamp ?? new Date().toISOString(),
    sourceSequence: input.sourceSequence ?? nextSourceSequence(sink, input.source),
  };
  try {
    const result = typeof sink === 'function' ? sink(event) : sink.emit(event);
    if (isPromiseLike(result)) void result.catch(() => undefined);
  } catch {
    // Trace sinks are diagnostic-only and must never affect an agent run.
  }
  return event;
}

export async function flushAgentTrace(sink: AgentTraceSinkLike | undefined): Promise<void> {
  if (!sink || typeof sink === 'function' || !sink.flush) return;
  try {
    await sink.flush();
  } catch {
    // Trace sinks are diagnostic-only and must never affect an agent run.
  }
}

export function toAgentTraceError(error: unknown): AgentTraceError {
  if (error instanceof Error) {
    const structured = error as Error & {
      code?: unknown;
      source?: unknown;
      retryable?: unknown;
      details?: unknown;
    };
    const details = sanitizeTraceErrorDetails(structured.details);
    return {
      name: error.name,
      message: error.message,
      ...(typeof structured.code === 'string' ? { code: structured.code } : {}),
      ...(typeof structured.source === 'string' ? { source: structured.source } : {}),
      ...(typeof structured.retryable === 'boolean' ? { retryable: structured.retryable } : {}),
      ...(details ? { details } : {}),
    };
  }
  if (error && typeof error === 'object' && !Array.isArray(error)) {
    const record = error as Record<string, unknown>;
    const details = sanitizeTraceErrorDetails(record.details);
    return {
      message: typeof record.message === 'string' ? record.message : String(error),
      ...(typeof record.name === 'string' ? { name: record.name } : {}),
      ...(typeof record.code === 'string' ? { code: record.code } : {}),
      ...(typeof record.source === 'string' ? { source: record.source } : {}),
      ...(typeof record.retryable === 'boolean' ? { retryable: record.retryable } : {}),
      ...(details ? { details } : {}),
    };
  }
  return { message: String(error) };
}

/**
 * Preserve only bounded, non-payload diagnostics across Trace boundaries.
 * Tool arguments, call ids, prompts and file paths must already be represented
 * by counts or hashes before reaching this function.
 */
export function sanitizeTraceErrorDetails(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const input = value as Record<string, unknown>;
  const output: Record<string, unknown> = {};
  copySafeString(input, output, 'toolName', 256, /^[A-Za-z0-9_.:-]+$/);
  copySafeString(input, output, 'toolCallIdHash', 128, /^[A-Za-z0-9_.:-]+$/);
  copySafeString(input, output, 'argumentHash', 128, /^[A-Za-z0-9_.:-]+$/);
  copySafeString(input, output, 'conflictType', 128, /^[A-Za-z0-9_.:-]+$/);
  copySafeString(input, output, 'stopReason', 64, /^[A-Za-z0-9_.:-]+$/);
  copySafeString(input, output, 'primaryErrorCode', 128, /^[A-Za-z0-9_.:-]+$/);
  copySafeString(input, output, 'pageValueType', 32, /^[A-Za-z0-9_.:-]+$/);
  copySafeString(input, output, 'inputHash', 128, /^[A-Za-z0-9_.:-]+$/);
  copySafeString(input, output, 'schemaVersion', 128, /^[A-Za-z0-9_.:-]+$/);
  for (const key of [
    'index',
    'argumentChars',
    'inputChars',
    'inputBytes',
    'deltaCount',
    'snapshotCount',
    'duplicateCount',
    'jsonErrorOffset',
  ] as const) {
    const item = input[key];
    if (typeof item === 'number' && Number.isSafeInteger(item) && item >= 0) output[key] = item;
  }
  for (const key of ['outputLimit', 'inputUnavailable'] as const) {
    if (typeof input[key] === 'boolean') output[key] = input[key];
  }
  if (Array.isArray(input.issues)) {
    const issues = input.issues
      .filter((item): item is string => typeof item === 'string')
      .slice(0, 4)
      .map(sanitizeTraceDiagnosticText)
      .filter((item): item is string => Boolean(item));
    if (issues.length > 0) output.issues = issues;
  }
  if (Array.isArray(input.inputKeys)) {
    const keys = input.inputKeys
      .filter((item): item is string => typeof item === 'string' && /^[A-Za-z0-9_.:-]+$/.test(item))
      .slice(0, 16);
    if (keys.length > 0) output.inputKeys = keys;
  }
  if (
    input.sourceCounts &&
    typeof input.sourceCounts === 'object' &&
    !Array.isArray(input.sourceCounts)
  ) {
    const counts: Record<string, number> = {};
    for (const source of ['delta', 'message', 'root', 'legacy']) {
      const count = (input.sourceCounts as Record<string, unknown>)[source];
      if (typeof count === 'number' && Number.isSafeInteger(count) && count >= 0)
        counts[source] = count;
    }
    if (Object.keys(counts).length > 0) output.sourceCounts = counts;
  }
  return Object.keys(output).length > 0 ? output : undefined;
}

export function sanitizeTraceDiagnosticText(value: string): string | undefined {
  let issue = value.replace(/[\r\n\0]+/g, ' ').trim();
  if (!issue) return undefined;

  // URLs are useful for identifying a protocol or host, but query strings and
  // fragments frequently contain application ids, session ids or credentials.
  issue = issue.replace(/https?:\/\/[^\s<>"']+/gi, (candidate) => {
    const trailing = candidate.match(/[),.;!?]+$/)?.[0] ?? '';
    const url = trailing ? candidate.slice(0, -trailing.length) : candidate;
    try {
      const parsed = new URL(url);
      parsed.username = '';
      parsed.password = '';
      parsed.search = '';
      parsed.hash = '';
      return `${parsed.toString()}${trailing}`;
    } catch {
      return `${url.split(/[?#]/, 1)[0] ?? '<url>'}${trailing}`;
    }
  });

  // Never carry a local absolute path through a structured Trace error. JSON
  // Schema paths such as `artifacts.0.content.body` remain readable.
  issue = issue
    .replace(/(?<![A-Za-z0-9])[A-Za-z]:[\\/][^\s<>"'`]+/g, '<path>')
    .replace(/\\\\[^\s<>"'`]+/g, '<path>')
    .replace(
      /\/(?:workspace|Users|home|tmp|var|etc|opt|root|mnt|Volumes)(?:\/[^\s<>"'`]+)+/g,
      '<path>',
    );

  issue = issue
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer <redacted>')
    .replace(/\b(?:sk|rk|pk|ghp|github_pat|xox[baprs])[-_A-Za-z0-9.]{12,}\b/gi, '<redacted-token>')
    .replace(
      /((?:api[_-]?key|token|password|secret|auth[_-]?token|access[_-]?token|client[_-]?secret)\s*[:=]\s*)(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s,; }\]]+)/gi,
      '$1<redacted>',
    );

  // Schema validators sometimes echo the rejected value. Keep the field-level
  // diagnosis, but replace JSON/object bodies and very long quoted values.
  issue = issue
    .replace(/\{[^{}]*:[^{}]*\}/g, '<payload>')
    .replace(/\[(?=[^\u005b\u005d]*(?:["'{]))[^\u005b\u005d]*\]/g, '<payload>')
    .replace(
      /\b(received|value|input|content|body)(\s*(?:[:=]|was)?\s*)(["'])[^"']*\3/gi,
      '$1$2<value>',
    )
    .replace(/(["'])[^"']{96,}\1/g, '<value>');

  return issue.slice(0, 256);
}

function copySafeString(
  input: Record<string, unknown>,
  output: Record<string, unknown>,
  key: string,
  maxLength: number,
  pattern: RegExp,
): void {
  const value = input[key];
  if (typeof value === 'string' && value.length <= maxLength && pattern.test(value)) {
    output[key] = value;
  }
}

function nextSourceSequence(sink: AgentTraceSinkLike, source: string): number {
  const key = sink as object;
  const bySource = sourceSequences.get(key) ?? new Map<string, number>();
  const sequence = (bySource.get(source) ?? 0) + 1;
  bySource.set(source, sequence);
  sourceSequences.set(key, bySource);
  return sequence;
}

function createTraceId(prefix: string): string {
  const randomUuid = globalThis.crypto?.randomUUID?.();
  if (randomUuid) return `${prefix}_${randomUuid}`;
  const random = Math.random().toString(36).slice(2);
  return `${prefix}_${Date.now().toString(36)}_${random}`;
}

function nonEmpty(value: string | undefined): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function isPromiseLike(value: unknown): value is Promise<void> {
  return Boolean(value && typeof (value as Promise<void>).then === 'function');
}
