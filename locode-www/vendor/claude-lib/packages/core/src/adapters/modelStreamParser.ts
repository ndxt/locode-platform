import type { ModelProviderProfile } from './modelProfiles/types.js';
import type { ThinkingRuntimeOptions } from './types.js';
import {
  MODEL_STREAM_PARSE_ERROR_CODE,
  UNSUPPORTED_STREAM_FORMAT_CODE,
  createModelStreamDiagnostics,
  createStructuredModelError,
  snapshotModelStreamDiagnostics,
  type ModelStreamDiagnostics,
  type ToolCallAssemblyDiagnostics,
} from './modelErrors.js';
import {
  ToolCallAccumulator,
  type ToolCallInputMode,
  type ToolCallInputSource,
} from './toolCallAccumulator.js';

export type NormalizedToolCall = {
  index?: number;
  id?: string;
  name?: string;
  inputDelta?: string;
  inputMode: ToolCallInputMode;
  source: ToolCallInputSource;
};

export type OpenAIStreamChunk = Record<string, unknown> & {
  choices?: Array<{
    delta?: Record<string, unknown>;
    message?: Record<string, unknown>;
    finish_reason?: string | null;
  }>;
};

type ExtractedReasoning = {
  text: string;
  source: 'delta' | 'message' | 'root';
};

export type AggregatedModelOutput = {
  requestId: string;
  messageId?: string;
  text: string;
  reasoning: string;
  toolCalls: ToolCallAccumulator;
  chunks: number;
  stopReason?: string | null;
  usage?: unknown;
};

export function createAggregatedModelOutput(requestId: string): AggregatedModelOutput {
  return {
    requestId,
    text: '',
    reasoning: '',
    toolCalls: new ToolCallAccumulator(),
    chunks: 0,
  };
}

export function addModelOutputToolCall(
  output: AggregatedModelOutput,
  toolCall: NormalizedToolCall,
): void {
  output.toolCalls.add({
    ...(toolCall.index === undefined ? {} : { index: toolCall.index }),
    ...(toolCall.id ? { id: toolCall.id } : {}),
    ...(toolCall.name ? { name: toolCall.name } : {}),
    ...(toolCall.inputDelta === undefined ? {} : { inputText: toolCall.inputDelta }),
    inputMode: toolCall.inputMode,
    source: toolCall.source,
  });
}

export function formatAggregatedModelOutput(
  output: AggregatedModelOutput,
): Record<string, unknown> {
  return {
    requestId: output.requestId,
    messageId: output.messageId,
    stopReason: output.stopReason,
    usage: output.usage,
    chunks: output.chunks,
    text: output.text,
    textLength: output.text.length,
    reasoning: output.reasoning,
    reasoningLength: output.reasoning.length,
    toolCalls: output.toolCalls.values().map((toolCall) => ({
      index: toolCall.index,
      id: toolCall.id,
      name: toolCall.name,
      arguments: toolCall.inputText,
      parsedArguments: parseJsonObject(toolCall.inputText),
      sourceCounts: toolCall.sourceCounts,
      deltaCount: toolCall.deltaCount,
      snapshotCount: toolCall.snapshotCount,
      duplicateCount: toolCall.duplicateCount,
    })),
  };
}

export function summarizeChunk(
  json: OpenAIStreamChunk,
  toolCalls = extractToolCalls(json),
): Record<string, unknown> {
  const choice = json.choices?.[0];
  const delta = choice?.delta ?? {};
  return {
    id: json.id,
    finishReason: choice?.finish_reason,
    hasContent: typeof delta.content === 'string' && delta.content.length > 0,
    contentLength: typeof delta.content === 'string' ? delta.content.length : 0,
    hasReasoning:
      typeof delta.reasoning_content === 'string' ||
      typeof delta.reasoning === 'string' ||
      typeof delta.thinking === 'string' ||
      typeof choice?.message?.reasoning_content === 'string' ||
      typeof choice?.message?.reasoning === 'string' ||
      typeof choice?.message?.thinking === 'string',
    hasMessageToolCalls: Array.isArray(choice?.message?.tool_calls),
    hasLegacyFunctionCall: Boolean(delta.function_call ?? choice?.message?.function_call),
    toolCallCount: toolCalls.length,
    toolCallNames: toolCalls.map((toolCall) => toolCall.name).filter(Boolean),
    usage: json.usage ?? undefined,
    raw: json,
  };
}

export function shouldEmitThinking(options?: ThinkingRuntimeOptions): boolean {
  return options?.mode === 'provider-blocks';
}

export function extractToolCalls(json: OpenAIStreamChunk): NormalizedToolCall[] {
  const choice = json.choices?.[0];
  const delta = choice?.delta ?? {};
  const message = choice?.message ?? {};
  const out: NormalizedToolCall[] = [];

  appendToolCallArray(out, delta.tool_calls, 'delta', 'append');
  appendToolCallArray(out, message.tool_calls, 'message', 'snapshot');
  appendToolCallArray(out, json.tool_calls, 'root', 'snapshot');

  appendLegacyFunctionCall(out, delta.function_call, 'delta', 'append');
  appendLegacyFunctionCall(out, message.function_call, 'message', 'snapshot');
  appendLegacyFunctionCall(out, json.function_call, 'root', 'snapshot');

  return out;
}

export function extractReasoning(
  json: OpenAIStreamChunk,
  profile: ModelProviderProfile,
): ExtractedReasoning | undefined {
  const fields = profile.reasoning?.outputFields ?? ['reasoning_content', 'reasoning', 'thinking'];
  const choice = json.choices?.[0];
  const delta = choice?.delta ?? {};
  const message = choice?.message ?? {};
  for (const field of fields) {
    const value = delta[field];
    if (typeof value === 'string') return { text: value, source: 'delta' };
  }
  for (const field of fields) {
    const value = message[field];
    if (typeof value === 'string') return { text: value, source: 'message' };
  }
  for (const field of fields) {
    const value = json[field];
    if (typeof value === 'string') return { text: value, source: 'root' };
  }
  return undefined;
}

export function mergeReasoning(
  output: AggregatedModelOutput,
  reasoning: ExtractedReasoning,
): string {
  if (reasoning.source === 'delta') {
    output.reasoning += reasoning.text;
    return reasoning.text;
  }
  const previous = output.reasoning;
  output.reasoning = reasoning.text;
  if (!previous) return reasoning.text;
  if (reasoning.text.startsWith(previous)) return reasoning.text.slice(previous.length);
  return reasoning.text === previous ? '' : reasoning.text;
}

export interface ModelStreamParserOptions {
  contentType?: string | null;
  diagnostics?: ModelStreamDiagnostics;
}

export function hasMalformedToolCallArguments(output: AggregatedModelOutput): boolean {
  return malformedToolCallDetails(output) !== undefined;
}

export function malformedToolCallDetails(
  output: AggregatedModelOutput,
): ToolCallAssemblyDiagnostics | undefined {
  const assemblyConflict = output.toolCalls.firstConflictDiagnostics();
  if (assemblyConflict) return assemblyConflict;
  for (const toolCall of output.toolCalls.values()) {
    const value = toolCall.inputText.trim();
    if (!value) continue;
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) continue;
      return output.toolCalls.diagnosticsFor(toolCall, {
        conflictType: 'tool_call_json_not_object',
      });
    } catch (error) {
      // Report only bounded metadata. Raw tool arguments may contain user data or secrets.
      return output.toolCalls.diagnosticsFor(toolCall, {
        conflictType: 'tool_call_json_invalid',
        jsonError: error,
      });
    }
  }
  return undefined;
}

export function summarizeToolCallAssembly(
  output: AggregatedModelOutput,
  stopReason?: string | null,
): Record<string, unknown> | undefined {
  if (output.toolCalls.size === 0) return undefined;
  const outputLimit =
    stopReason === 'length' || stopReason === 'max_tokens' || stopReason === 'max_output_tokens';
  const conflict = output.toolCalls.firstConflictDiagnostics({ stopReason, outputLimit });
  const conflictType = conflict?.conflictType;
  const candidates = Object.fromEntries(
    output.toolCalls.values().map((toolCall, ordinal) => [
      `candidate${ordinal}`,
      output.toolCalls.diagnosticsFor(toolCall, {
        ...(conflictType &&
        conflict?.index === toolCall.index &&
        conflict?.toolName === toolCall.name
          ? { conflictType }
          : {}),
        stopReason,
        outputLimit,
      }),
    ]),
  );
  return {
    candidateCount: output.toolCalls.size,
    outputLimit,
    ...(conflict?.conflictType ? { conflictType: conflict.conflictType } : {}),
    ...candidates,
  };
}

export async function* parseModelStream(
  body: ReadableStream<Uint8Array>,
  options: ModelStreamParserOptions = {},
): AsyncIterable<string> {
  const contentType = options.contentType?.split(';', 1)[0]?.trim().toLowerCase();
  if (!contentType || contentType === 'text/event-stream') {
    yield* parseSse(body, options.diagnostics);
    return;
  }
  if (
    contentType === 'application/x-ndjson' ||
    contentType === 'application/ndjson' ||
    contentType === 'application/jsonl' ||
    contentType === 'application/json-seq'
  ) {
    yield* parseNdjson(body, options.diagnostics);
    return;
  }
  const diagnostics = options.diagnostics ?? createModelStreamDiagnostics('unknown');
  diagnostics.contentType = options.contentType ?? undefined;
  diagnostics.transportEnd = 'parse_error';
  throw createStructuredModelError({
    code: UNSUPPORTED_STREAM_FORMAT_CODE,
    message: `Unsupported model stream content type: ${options.contentType ?? 'unknown'}`,
    source: 'protocol',
    retryable: false,
    diagnostics: snapshotModelStreamDiagnostics(diagnostics),
  });
}

export async function* parseSse(
  body: ReadableStream<Uint8Array>,
  diagnostics?: ModelStreamDiagnostics,
): AsyncIterable<string> {
  const state = diagnostics ?? createModelStreamDiagnostics('unknown');
  state.streamFormat = 'sse';
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const reader = body.getReader();
  let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      state.bytesReceived += value.byteLength;
      state.transportChunkCount += 1;
      buffer += decodeChunk(decoder, value, true, state);
      while (true) {
        const boundary = findSseFrameBoundary(buffer);
        if (!boundary) break;
        const frame = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary.length);
        const payload = parseSseFrame(frame, state);
        if (payload !== undefined) yield payload;
      }
    }
    buffer += decodeChunk(decoder, undefined, false, state);
    if (buffer.length > 0) {
      const payload = parseSseFrame(buffer, state);
      if (payload !== undefined) yield payload;
    }
  } finally {
    reader.releaseLock();
  }
}

export async function* parseNdjson(
  body: ReadableStream<Uint8Array>,
  diagnostics?: ModelStreamDiagnostics,
): AsyncIterable<string> {
  const state = diagnostics ?? createModelStreamDiagnostics('unknown');
  state.streamFormat = 'ndjson';
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const reader = body.getReader();
  let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      state.bytesReceived += value.byteLength;
      state.transportChunkCount += 1;
      buffer += decodeChunk(decoder, value, true, state);
      let lineBreak: RegExpExecArray | null;
      while ((lineBreak = /\r?\n/.exec(buffer)) !== null) {
        const line = buffer.slice(0, lineBreak.index);
        buffer = buffer.slice(lineBreak.index + lineBreak[0].length);
        const payload = parseNdjsonLine(line, state);
        if (payload !== undefined) yield payload;
      }
    }
    buffer += decodeChunk(decoder, undefined, false, state);
    const payload = parseNdjsonLine(buffer, state);
    if (payload !== undefined) yield payload;
  } finally {
    reader.releaseLock();
  }
}

function parseSseFrame(frame: string, diagnostics: ModelStreamDiagnostics): string | undefined {
  const dataLines: string[] = [];
  let meaningfulLine = false;
  for (const line of frame.split(/\r?\n/)) {
    if (!line || line.startsWith(':')) continue;
    if (line === 'data') {
      dataLines.push('');
      meaningfulLine = true;
      continue;
    }
    if (line.startsWith('data:')) {
      const value = line.slice(5);
      dataLines.push(value.startsWith(' ') ? value.slice(1) : value);
      meaningfulLine = true;
      continue;
    }
    if (!line.startsWith('event:') && !line.startsWith('id:') && !line.startsWith('retry:')) {
      meaningfulLine = true;
    }
  }
  if (dataLines.length === 0) {
    if (meaningfulLine) diagnostics.malformedFrameCount += 1;
    return undefined;
  }
  const payload = dataLines.join('\n');
  if (!payload) return undefined;
  markParsedFrame(diagnostics);
  return payload;
}

function parseNdjsonLine(line: string, diagnostics: ModelStreamDiagnostics): string | undefined {
  const payload = line.trim();
  if (!payload) return undefined;
  markParsedFrame(diagnostics);
  return payload;
}

function markParsedFrame(diagnostics: ModelStreamDiagnostics): void {
  diagnostics.frameCount += 1;
  diagnostics.lastEventAt = new Date().toISOString();
}

function findSseFrameBoundary(buffer: string): { index: number; length: number } | undefined {
  const match = /\r?\n\r?\n/.exec(buffer);
  return match ? { index: match.index, length: match[0].length } : undefined;
}

function decodeChunk(
  decoder: TextDecoder,
  value: Uint8Array | undefined,
  stream: boolean,
  diagnostics: ModelStreamDiagnostics,
): string {
  try {
    return value ? decoder.decode(value, { stream }) : decoder.decode();
  } catch (cause) {
    diagnostics.transportEnd = 'parse_error';
    throw createStructuredModelError({
      code: MODEL_STREAM_PARSE_ERROR_CODE,
      message: 'Model stream contains invalid or truncated UTF-8.',
      source: 'protocol',
      retryable: true,
      diagnostics: snapshotModelStreamDiagnostics(diagnostics),
      cause,
    });
  }
}

function parseJsonObject(value: string): unknown {
  if (!value.trim()) return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function appendToolCallArray(
  out: NormalizedToolCall[],
  value: unknown,
  source: ToolCallInputSource,
  inputMode: ToolCallInputMode,
): void {
  if (!Array.isArray(value)) return;
  for (const toolCall of value) {
    const normalized = normalizeToolCall(toolCall, source, inputMode);
    if (normalized) out.push(normalized);
  }
}

function appendLegacyFunctionCall(
  out: NormalizedToolCall[],
  value: unknown,
  source: ToolCallInputSource,
  inputMode: ToolCallInputMode,
): void {
  if (!value) return;
  const normalized = normalizeFunctionCall(value, source, inputMode);
  if (normalized) out.push(normalized);
}

function normalizeToolCall(
  value: unknown,
  source: ToolCallInputSource,
  inputMode: ToolCallInputMode,
): NormalizedToolCall | undefined {
  const record = objectValue(value);
  if (!record) return undefined;
  const fn = objectValue(record.function) ?? record;
  const input = fn.arguments ?? record.arguments ?? record.input ?? record.parameters ?? '';
  return {
    ...(typeof record.index === 'number' ? { index: record.index } : {}),
    id: stringValue(record.id ?? record.call_id ?? record.tool_call_id),
    name: stringValue(fn.name ?? record.name),
    inputDelta: serializeToolInput(input),
    inputMode,
    source,
  };
}

function normalizeFunctionCall(
  value: unknown,
  source: ToolCallInputSource,
  inputMode: ToolCallInputMode,
): NormalizedToolCall | undefined {
  const record = objectValue(value);
  if (!record) return undefined;
  return {
    // Legacy function_call supports exactly one logical call per choice, so
    // index zero is a stable protocol identity rather than a positional guess.
    index: 0,
    id: stringValue(record.id ?? record.call_id ?? record.tool_call_id),
    name: stringValue(record.name),
    inputDelta: serializeToolInput(record.arguments ?? record.input ?? record.parameters ?? ''),
    inputMode,
    source,
  };
}

function serializeToolInput(input: unknown): string {
  if (typeof input === 'string') return input;
  if (input === undefined || input === null) return '';
  return JSON.stringify(input);
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function objectValue(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
