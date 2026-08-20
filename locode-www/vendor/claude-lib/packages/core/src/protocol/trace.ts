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
  return createAgentTraceContext({
    ...parent,
    ...input,
    traceId: parent.traceId,
    runId,
    rootRunId: parent.rootRunId,
    parentRunId: parent.runId,
    rootSessionId: parent.rootSessionId ?? parent.sessionId,
    parentSpanId: input.parentSpanId ?? parent.spanId,
    spanId: input.spanId,
    turnId: input.turnId,
    modelRequestId: input.modelRequestId,
    toolUseId: input.toolUseId,
  });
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
    };
    return {
      name: error.name,
      message: error.message,
      ...(typeof structured.code === 'string' ? { code: structured.code } : {}),
      ...(typeof structured.source === 'string' ? { source: structured.source } : {}),
      ...(typeof structured.retryable === 'boolean' ? { retryable: structured.retryable } : {}),
    };
  }
  return { message: String(error) };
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
