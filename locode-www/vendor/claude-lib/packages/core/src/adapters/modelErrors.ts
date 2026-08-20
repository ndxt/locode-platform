export const MODEL_STREAM_INCOMPLETE_CODE = 'MODEL_STREAM_INCOMPLETE';
export const MODEL_PROVIDER_FAILED_CODE = 'MODEL_PROVIDER_FAILED';
export const MODEL_PROVIDER_INCOMPLETE_CODE = 'MODEL_PROVIDER_INCOMPLETE';
export const MODEL_STREAM_PARSE_ERROR_CODE = 'MODEL_STREAM_PARSE_ERROR';
export const MODEL_MALFORMED_TOOL_CALL_CODE = 'MODEL_MALFORMED_TOOL_CALL';
export const UNSUPPORTED_STREAM_FORMAT_CODE = 'UNSUPPORTED_STREAM_FORMAT';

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
    this.diagnostics = input.diagnostics;
    this.details = input.details;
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
