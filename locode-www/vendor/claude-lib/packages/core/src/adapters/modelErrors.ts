export const MODEL_STREAM_INCOMPLETE_CODE = 'MODEL_STREAM_INCOMPLETE';
export const MODEL_PROVIDER_FAILED_CODE = 'MODEL_PROVIDER_FAILED';
export const MODEL_PROVIDER_INCOMPLETE_CODE = 'MODEL_PROVIDER_INCOMPLETE';
export const MODEL_STREAM_PARSE_ERROR_CODE = 'MODEL_STREAM_PARSE_ERROR';
export const MODEL_MALFORMED_TOOL_CALL_CODE = 'MODEL_MALFORMED_TOOL_CALL';
export const MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE = 'MODEL_TOOL_CALL_ASSEMBLY_CONFLICT';
export const UNSUPPORTED_STREAM_FORMAT_CODE = 'UNSUPPORTED_STREAM_FORMAT';

export type ToolCallAssemblyConflictType =
  | 'tool_call_id_mismatch'
  | 'tool_call_index_mismatch'
  | 'tool_call_name_mismatch'
  | 'tool_call_identity_collision'
  | 'tool_call_identity_missing'
  | 'tool_call_snapshot_mismatch'
  | 'tool_call_json_invalid'
  | 'tool_call_json_not_object';

export interface ToolCallAssemblyDiagnostics {
  toolName?: string;
  toolCallIdHash?: string;
  index?: number;
  argumentChars: number;
  argumentHash?: string;
  sourceCounts: Partial<Record<'delta' | 'message' | 'root' | 'legacy', number>>;
  deltaCount: number;
  snapshotCount: number;
  duplicateCount: number;
  conflictType?: ToolCallAssemblyConflictType;
  jsonErrorOffset?: number;
  stopReason?: string;
  outputLimit: boolean;
  inputUnavailable: boolean;
}

export interface CreateToolCallAssemblyDiagnosticsInput {
  toolName?: string;
  toolCallId?: string;
  index?: number;
  argumentsText?: string;
  sourceCounts?: Partial<Record<'delta' | 'message' | 'root' | 'legacy', number>>;
  deltaCount?: number;
  snapshotCount?: number;
  duplicateCount?: number;
  conflictType?: ToolCallAssemblyConflictType;
  jsonError?: unknown;
  jsonErrorOffset?: number;
  stopReason?: string | null;
  outputLimit?: boolean;
  inputUnavailable?: boolean;
}

export type ModelStreamTransportEnd =
  | 'terminal'
  | 'done'
  | 'eof'
  | 'client_abort'
  | 'server_abort'
  | 'network_error'
  | 'http_error'
  | 'parse_error';

export type ModelProtocolOutcome =
  | 'completed'
  | 'tool_calls'
  | 'max_tokens'
  | 'provider_failed'
  | 'provider_incomplete'
  | 'missing_terminal'
  | 'malformed_tool_json'
  | 'aborted'
  | 'unknown';

export interface ModelStreamDiagnostics {
  requestId: string;
  providerRequestId?: string;
  streamFormat?: 'sse' | 'ndjson';
  contentType?: string;
  transportEnd: ModelStreamTransportEnd;
  protocolOutcome: ModelProtocolOutcome;
  bytesReceived: number;
  transportChunkCount: number;
  frameCount: number;
  malformedFrameCount: number;
  lastEventAt?: string;
  sawDone?: boolean;
  sawProtocolTerminal: boolean;
}

export type StructuredModelErrorSource =
  | 'transport'
  | 'protocol'
  | 'provider'
  | 'model'
  | 'scheduler';

export interface CreateStructuredModelErrorInput {
  code: string;
  message: string;
  source: StructuredModelErrorSource;
  retryable?: boolean;
  diagnostics?: ModelStreamDiagnostics;
  details?: Record<string, unknown>;
  cause?: unknown;
}

export class StructuredModelError extends Error {
  readonly code: string;
  readonly source: StructuredModelErrorSource;
  readonly retryable: boolean;
  readonly diagnostics?: ModelStreamDiagnostics;
  details?: Record<string, unknown>;
  declare cause?: unknown;

  constructor(input: CreateStructuredModelErrorInput) {
    super(input.message);
    this.name = 'StructuredModelError';
    this.code = input.code;
    this.source = input.source;
    this.retryable = input.retryable ?? false;
    if (input.diagnostics !== undefined) this.diagnostics = input.diagnostics;
    if (input.details !== undefined) this.details = input.details;
    this.cause = input.cause;
  }
}

export function createStructuredModelError(
  input: CreateStructuredModelErrorInput,
): StructuredModelError {
  return new StructuredModelError(input);
}

export function isStructuredModelError(error: unknown): error is StructuredModelError {
  if (error instanceof StructuredModelError) return true;
  if (!error || typeof error !== 'object') return false;
  const value = error as Record<string, unknown>;
  return (
    typeof value.code === 'string' &&
    typeof value.message === 'string' &&
    typeof value.source === 'string' &&
    typeof value.retryable === 'boolean'
  );
}

export function createModelStreamDiagnostics(
  requestId: string,
  input: Partial<ModelStreamDiagnostics> = {},
): ModelStreamDiagnostics {
  return {
    requestId,
    transportEnd: input.transportEnd ?? 'eof',
    protocolOutcome: input.protocolOutcome ?? 'unknown',
    bytesReceived: input.bytesReceived ?? 0,
    transportChunkCount: input.transportChunkCount ?? 0,
    frameCount: input.frameCount ?? 0,
    malformedFrameCount: input.malformedFrameCount ?? 0,
    sawProtocolTerminal: input.sawProtocolTerminal ?? false,
    ...(input.providerRequestId ? { providerRequestId: input.providerRequestId } : {}),
    ...(input.streamFormat ? { streamFormat: input.streamFormat } : {}),
    ...(input.contentType ? { contentType: input.contentType } : {}),
    ...(input.lastEventAt ? { lastEventAt: input.lastEventAt } : {}),
    ...(input.sawDone !== undefined ? { sawDone: input.sawDone } : {}),
  };
}

export function snapshotModelStreamDiagnostics(
  diagnostics: ModelStreamDiagnostics,
): ModelStreamDiagnostics {
  return { ...diagnostics };
}

export function protocolOutcomeForStopReason(
  stopReason: string | null | undefined,
): ModelProtocolOutcome {
  const normalized = stopReason?.toLowerCase();
  if (!normalized || normalized === 'stop' || normalized === 'end_turn') return 'completed';
  if (normalized === 'tool_calls' || normalized === 'tool_use' || normalized === 'function_call') {
    return 'tool_calls';
  }
  if (
    normalized === 'length' ||
    normalized === 'max_tokens' ||
    normalized === 'max_output_tokens'
  ) {
    return 'max_tokens';
  }
  return 'completed';
}

export function isToolCallAssemblyConflictDiagnostics(
  diagnostics: ToolCallAssemblyDiagnostics | undefined,
): boolean {
  const conflictType = diagnostics?.conflictType;
  return Boolean(
    conflictType &&
    conflictType !== 'tool_call_json_invalid' &&
    conflictType !== 'tool_call_json_not_object',
  );
}

/**
 * Builds the only diagnostics shape that may cross the model/runtime boundary
 * for streamed tool-call assembly. Raw arguments and provider call ids are
 * deliberately replaced with bounded metadata and deterministic hashes.
 */
export function createToolCallAssemblyDiagnostics(
  input: CreateToolCallAssemblyDiagnosticsInput,
): ToolCallAssemblyDiagnostics {
  const argumentsText = input.argumentsText;
  const inputUnavailable = input.inputUnavailable ?? argumentsText === undefined;
  const stopReason = safeDiagnosticToken(input.stopReason, 64);
  const toolName = safeDiagnosticToken(input.toolName, 256);
  const jsonErrorOffset = input.jsonErrorOffset ?? extractJsonErrorOffset(input.jsonError);
  return {
    ...(toolName ? { toolName } : {}),
    ...(input.toolCallId ? { toolCallIdHash: toolCallDiagnosticHash(input.toolCallId) } : {}),
    ...(Number.isInteger(input.index) && Number(input.index) >= 0
      ? { index: Number(input.index) }
      : {}),
    argumentChars: argumentsText?.length ?? 0,
    ...(!inputUnavailable && argumentsText !== undefined
      ? { argumentHash: toolCallDiagnosticHash(argumentsText) }
      : {}),
    sourceCounts: sanitizeSourceCounts(input.sourceCounts),
    deltaCount: nonNegativeInteger(input.deltaCount),
    snapshotCount: nonNegativeInteger(input.snapshotCount),
    duplicateCount: nonNegativeInteger(input.duplicateCount),
    ...(input.conflictType ? { conflictType: input.conflictType } : {}),
    ...(jsonErrorOffset !== undefined ? { jsonErrorOffset } : {}),
    ...(stopReason ? { stopReason } : {}),
    outputLimit: Boolean(input.outputLimit),
    inputUnavailable,
  };
}

function sanitizeSourceCounts(
  value: CreateToolCallAssemblyDiagnosticsInput['sourceCounts'],
): ToolCallAssemblyDiagnostics['sourceCounts'] {
  const out: ToolCallAssemblyDiagnostics['sourceCounts'] = {};
  for (const source of ['delta', 'message', 'root', 'legacy'] as const) {
    const count = value?.[source];
    if (typeof count === 'number' && Number.isFinite(count) && count > 0) {
      out[source] = Math.floor(count);
    }
  }
  return out;
}

function nonNegativeInteger(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

function safeDiagnosticToken(
  value: string | null | undefined,
  maxLength: number,
): string | undefined {
  if (typeof value !== 'string' || value.length === 0 || value.length > maxLength) return undefined;
  return /^[A-Za-z0-9_.:-]+$/.test(value) ? value : undefined;
}

function extractJsonErrorOffset(error: unknown): number | undefined {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const match = /(?:position|offset)\s+(\d+)/i.exec(message);
  if (!match?.[1]) return undefined;
  const offset = Number(match[1]);
  return Number.isSafeInteger(offset) && offset >= 0 ? offset : undefined;
}

export function toolCallDiagnosticHash(value: string): string {
  // FNV-1a 64-bit is deterministic and browser-safe. It is diagnostic
  // metadata, not an authentication primitive.
  let hash = 0xcbf29ce484222325n;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= BigInt(value.charCodeAt(index));
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, '0');
}
