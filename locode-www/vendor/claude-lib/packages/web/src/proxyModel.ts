import {
  MODEL_STREAM_INCOMPLETE_CODE,
  MODEL_STREAM_PARSE_ERROR_CODE,
  UNSUPPORTED_STREAM_FORMAT_CODE,
  ToolCallAccumulator,
  createAgentTraceContext,
  createModelStreamDiagnostics,
  createStructuredModelError,
  emitAgentTrace,
  flushAgentTrace,
  protocolOutcomeForStopReason,
  projectModelContext,
  toolCallDiagnosticHash,
  toAgentTraceError,
  type AgentTraceContext,
  type AgentTraceLevel,
  type AgentTraceSinkLike,
  type ModelAdapter,
  type ModelStreamDiagnostics,
  type StructuredModelError,
} from '@local/claude-code-agent-runtime/browser';
import {
  calculateAiRequestCost,
  calculateAiRequestCredits,
  normalizeModelUsage,
  type ModelPricingMetadata,
} from './aiUsage.js';
import type { ClaudeWebDatabase, WebAiRequestLogRecord, WebAiRequestStatus } from './database.js';
import { withContinuousNetworkRetry } from './modelNetworkRetry.js';

type ModelRequest = Parameters<ModelAdapter['stream']>[0];
type ModelStreamEvent = ModelAdapter['stream'] extends (
  request: never,
) => AsyncIterable<infer Event>
  ? Event
  : never;
type MessageStopEvent = Extract<ModelStreamEvent, { type: 'message_stop' }>;

export interface ProxyModelUsageLogOptions {
  db?: ClaudeWebDatabase;
  projectId?: string;
  applicationId?: string;
  applicationName?: string;
  userCode?: string;
  userName?: string;
  sessionId?: string | (() => string | undefined);
  cwd?: string;
  engineId?: 'claude' | 'pi';
  creditMultiplier?: number;
  pricing?: ModelPricingMetadata;
}

export interface ProxyModelAdapterOptions {
  endpoint?: string;
  provider?: string;
  model?: string;
  apiFormat?: 'openai' | 'anthropic';
  headers?: Record<string, string> | (() => Record<string, string>);
  fetchImpl?: typeof fetch;
  usageLog?: ProxyModelUsageLogOptions;
  trace?: AgentTraceSinkLike;
  /** Alias used by browser hosts that expose the recorder as a concrete service. */
  traceRecorder?: AgentTraceSinkLike;
  traceLevel?: AgentTraceLevel;
  /** IDE-only opt-in: retry connection failures before semantic output in the same model request. */
  networkRetryPolicy?: 'continuous-5-10-20';
}

export function createProxyModelAdapter(options: ProxyModelAdapterOptions = {}): ModelAdapter {
  const adapter = createSingleProxyModelAdapter(options);
  return options.networkRetryPolicy === 'continuous-5-10-20'
    ? withContinuousNetworkRetry(adapter, (request) => ({
        ...request,
        trace: resolveRequestTrace(request, options),
        networkRetryPolicy: options.networkRetryPolicy,
      }))
    : adapter;
}

function createSingleProxyModelAdapter(options: ProxyModelAdapterOptions): ModelAdapter {
  const endpoint = options.endpoint ?? '/api/model/stream';
  return {
    contextProjection: (request) =>
      projectModelContext(
        {
          provider: options.provider,
          model: options.model ?? request.model ?? '',
          apiFormat: options.apiFormat,
        },
        request,
      ),
    async *stream(request: ModelRequest): AsyncIterable<ModelStreamEvent> {
      const traceSink = options.trace ?? options.traceRecorder;
      const trace = resolveRequestTrace(request, options);
      const usageLog = createPendingUsageLog(options, request, trace);
      const serializableRequest = { ...request, signal: undefined, trace };
      const requestId = trace.modelRequestId ?? createId('model');
      const diagnostics = createModelStreamDiagnostics(requestId, {
        streamFormat: 'ndjson',
      });
      emitAgentTrace(traceSink, {
        source: 'browser.proxy-model',
        level: 'info',
        category: 'model',
        name: 'request_started',
        context: trace,
        data: {
          endpoint,
          provider: options.provider,
          model: request.model ?? options.model,
          messageCount: request.messages.length,
          toolCount: request.tools.length,
        },
      });
      emitAgentTrace(traceSink, {
        source: 'browser.proxy-model',
        level: 'debug',
        category: 'model',
        name: 'model.proxy.request.detail',
        context: trace,
        data: { request: serializableRequest },
      });
      let response: Response;
      try {
        response = await (options.fetchImpl ?? fetch)(endpoint, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(typeof options.headers === 'function' ? options.headers() : options.headers),
            'x-locode-agent-trace-id': trace.traceId,
            'x-locode-agent-run-id': trace.runId,
            'x-locode-model-request-id': requestId,
            'x-locode-agent-trace-level': trace.level ?? options.traceLevel ?? 'metadata',
            ...(trace.clientBuildId ? { 'x-locode-client-build-id': trace.clientBuildId } : {}),
            ...(trace.hostInstanceId ? { 'x-locode-host-instance-id': trace.hostInstanceId } : {}),
            ...(trace.pageWorkflowProtocolVersion
              ? {
                  'x-locode-page-workflow-protocol-version': trace.pageWorkflowProtocolVersion,
                }
              : {}),
            ...(trace.toolRegistryFingerprint
              ? { 'x-locode-tool-registry-fingerprint': trace.toolRegistryFingerprint }
              : {}),
          },
          body: JSON.stringify({
            provider: options.provider,
            model: request.model ?? options.model,
            request: serializableRequest,
          }),
          signal: request.signal,
        });
      } catch (error) {
        const aborted = Boolean(request.signal?.aborted);
        const timeout = isTimeoutAbort(request.signal);
        const structured = normalizeProxyError(
          error,
          timeout ? 'MODEL_TIMEOUT' : aborted ? 'CLIENT_ABORTED' : 'MODEL_NETWORK_ERROR',
          {
            ...diagnostics,
            transportEnd: aborted ? 'client_abort' : 'network_error',
            protocolOutcome: aborted ? 'aborted' : 'unknown',
          },
        );
        const status = timeout ? 'timeout' : aborted ? 'aborted' : statusForError(structured);
        usageLog.finish(status, undefined, structured, structured.diagnostics);
        emitModelFailure(
          traceSink,
          trace,
          structured,
          timeout ? 'request_timeout' : aborted ? 'request_aborted' : 'request_error',
        );
        yield { type: 'error', error: structured, diagnostics: structured.diagnostics };
        await flushAgentTrace(traceSink);
        return;
      }
      if (!response.ok || !response.body) {
        const error = createStructuredModelError({
          code: `MODEL_PROXY_HTTP_${response.status}`,
          message: `Model proxy failed: ${response.status} ${response.statusText}`,
          source: 'transport',
          retryable: response.status === 408 || response.status === 429 || response.status >= 500,
          diagnostics: {
            ...diagnostics,
            providerRequestId: providerRequestId(response),
            contentType: response.headers.get('content-type') ?? undefined,
            transportEnd: 'http_error',
          },
        });
        usageLog.finish('error', undefined, error, error.diagnostics);
        emitModelFailure(traceSink, trace, error, 'request_error');
        yield {
          type: 'error',
          error,
          diagnostics: error.diagnostics,
        };
        await flushAgentTrace(traceSink);
        return;
      }

      const contentType = response.headers.get('content-type') ?? '';
      const streamFormat = resolveStreamFormat(contentType);
      diagnostics.contentType = contentType || undefined;
      diagnostics.providerRequestId = providerRequestId(response);
      if (!streamFormat) {
        const error = createStructuredModelError({
          code: UNSUPPORTED_STREAM_FORMAT_CODE,
          message: `Unsupported model proxy stream format: ${contentType || '(missing content-type)'}`,
          source: 'transport',
          retryable: false,
          diagnostics: { ...diagnostics, transportEnd: 'parse_error' },
        });
        usageLog.finish('error', undefined, error, error.diagnostics);
        emitModelFailure(traceSink, trace, error, 'protocol_error');
        yield { type: 'error', error, diagnostics: error.diagnostics };
        await flushAgentTrace(traceSink);
        return;
      }
      diagnostics.streamFormat = streamFormat;
      emitAgentTrace(traceSink, {
        source: 'browser.proxy-model',
        level: 'debug',
        category: 'model',
        name: 'model.proxy.response.detail',
        context: trace,
        data: {
          status: response.status,
          headers: responseHeadersRecord(response.headers),
          streamFormat,
        },
      });
      const decoder = new TextDecoder();
      const reader = response.body.getReader();
      const streamDetail = createProxyStreamDetailEmitter(traceSink, trace, streamFormat);
      let buffer = '';
      let failed: StructuredModelError | undefined;
      let terminalObserved = false;
      let firstEventObserved = false;
      let doneObserved = false;
      let failureYielded = false;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          diagnostics.transportChunkCount += 1;
          diagnostics.bytesReceived += value.byteLength;
          buffer += decoder.decode(value, { stream: true });
          const extracted = extractFrames(buffer, streamFormat, false);
          buffer = extracted.remainder;
          for (const frame of extracted.frames) {
            streamDetail.addFrame(frame);
            if (frame === '[DONE]') {
              diagnostics.sawDone = true;
              doneObserved = true;
              continue;
            }
            diagnostics.frameCount += 1;
            diagnostics.lastEventAt = new Date().toISOString();
            let event: ModelStreamEvent;
            try {
              event = parseModelEvent(frame);
            } catch (error) {
              diagnostics.malformedFrameCount += 1;
              failed = parseError(error, diagnostics);
              failureYielded = true;
              streamDetail.flush();
              yield { type: 'error', error: failed, diagnostics: failed.diagnostics };
              break;
            }
            streamDetail.addEvent(event);
            if (!firstEventObserved && event.type !== 'scheduler_status') {
              firstEventObserved = true;
              emitAgentTrace(traceSink, {
                source: 'browser.proxy-model',
                level: 'debug',
                category: 'model',
                name: 'first_event',
                context: trace,
                data: { eventType: event.type, bytesReceived: diagnostics.bytesReceived },
              });
            }
            if (terminalObserved) continue;
            if (event.type === 'message_stop') {
              const terminalError = invalidTerminalError(event, diagnostics);
              if (terminalError) {
                failed = terminalError;
                failureYielded = true;
                event = { type: 'error', error: failed, diagnostics: failed.diagnostics };
              } else {
                terminalObserved = true;
                diagnostics.sawProtocolTerminal = event.diagnostics?.sawProtocolTerminal ?? true;
                diagnostics.transportEnd = event.diagnostics?.transportEnd ?? 'terminal';
                diagnostics.protocolOutcome =
                  event.diagnostics?.protocolOutcome ??
                  protocolOutcomeForStopReason(event.stopReason);
                event = { ...event, diagnostics: { ...diagnostics, ...event.diagnostics } };
              }
            } else if (event.type === 'error') {
              failed = restoreStructuredError(event.error, event.diagnostics ?? diagnostics);
              event = { type: 'error', error: failed, diagnostics: failed.diagnostics };
              failureYielded = true;
            }
            if (failed) streamDetail.flush();
            usageLog.observe(event);
            yield event;
            if (failed) break;
          }
          if (failed) break;
        }
        buffer += decoder.decode();
        const tail = failed
          ? { frames: [] as string[], remainder: buffer }
          : extractFrames(buffer, streamFormat, true);
        for (const frame of tail.frames) {
          streamDetail.addFrame(frame);
          if (!frame || frame === '[DONE]') {
            if (frame === '[DONE]') {
              diagnostics.sawDone = true;
              doneObserved = true;
            }
            continue;
          }
          diagnostics.frameCount += 1;
          diagnostics.lastEventAt = new Date().toISOString();
          let event: ModelStreamEvent;
          try {
            event = parseModelEvent(frame);
          } catch (error) {
            diagnostics.malformedFrameCount += 1;
            failed = parseError(error, diagnostics);
            failureYielded = true;
            streamDetail.flush();
            yield { type: 'error', error: failed, diagnostics: failed.diagnostics };
            break;
          }
          streamDetail.addEvent(event);
          if (!firstEventObserved && event.type !== 'scheduler_status') {
            firstEventObserved = true;
            emitAgentTrace(traceSink, {
              source: 'browser.proxy-model',
              level: 'debug',
              category: 'model',
              name: 'first_event',
              context: trace,
              data: { eventType: event.type, bytesReceived: diagnostics.bytesReceived },
            });
          }
          if (terminalObserved) continue;
          if (event.type === 'message_stop') {
            const terminalError = invalidTerminalError(event, diagnostics);
            if (terminalError) {
              failed = terminalError;
              failureYielded = true;
              event = { type: 'error', error: failed, diagnostics: failed.diagnostics };
            } else {
              terminalObserved = true;
              diagnostics.sawProtocolTerminal = event.diagnostics?.sawProtocolTerminal ?? true;
              diagnostics.transportEnd = event.diagnostics?.transportEnd ?? 'terminal';
              diagnostics.protocolOutcome =
                event.diagnostics?.protocolOutcome ??
                protocolOutcomeForStopReason(event.stopReason);
              event = { ...event, diagnostics: { ...diagnostics, ...event.diagnostics } };
            }
          } else if (event.type === 'error') {
            failed = restoreStructuredError(event.error, event.diagnostics ?? diagnostics);
            event = { type: 'error', error: failed, diagnostics: failed.diagnostics };
            failureYielded = true;
          }
          if (failed) streamDetail.flush();
          usageLog.observe(event);
          yield event;
          if (failed) break;
        }
      } catch (error) {
        const aborted = Boolean(request.signal?.aborted);
        const timeout = isTimeoutAbort(request.signal);
        failed = normalizeProxyError(
          error,
          timeout ? 'MODEL_TIMEOUT' : aborted ? 'CLIENT_ABORTED' : 'MODEL_NETWORK_ERROR',
          {
            ...diagnostics,
            transportEnd: aborted ? 'client_abort' : 'network_error',
            protocolOutcome: aborted ? 'aborted' : 'unknown',
          },
        );
        failureYielded = true;
        streamDetail.flush();
        yield { type: 'error', error: failed, diagnostics: failed.diagnostics };
      } finally {
        streamDetail.flush();
        if (!failed && !terminalObserved && !request.signal?.aborted) {
          diagnostics.transportEnd = doneObserved ? 'done' : 'eof';
          diagnostics.protocolOutcome = 'missing_terminal';
          diagnostics.sawProtocolTerminal = false;
          failed = createStructuredModelError({
            code: MODEL_STREAM_INCOMPLETE_CODE,
            message: 'Model stream ended before a protocol terminal event was received.',
            source: 'protocol',
            retryable: true,
            diagnostics: { ...diagnostics },
          });
          usageLog.observe({ type: 'error', error: failed, diagnostics: failed.diagnostics });
          failureYielded = true;
          yield { type: 'error', error: failed, diagnostics: failed.diagnostics };
        }
        if (failed && !failureYielded) {
          yield { type: 'error', error: failed, diagnostics: failed.diagnostics };
        }
        const status = finalRequestStatus(request.signal, failed);
        usageLog.finish(status, undefined, failed, failed?.diagnostics ?? diagnostics);
        if (failed) emitModelFailure(traceSink, trace, failed, failureEventName(status));
        else {
          emitAgentTrace(traceSink, {
            source: 'browser.proxy-model',
            level: 'info',
            category: 'model',
            name: 'request_completed',
            context: trace,
            data: { ...diagnostics, terminalObserved },
          });
        }
        if (failed || terminalObserved) await flushAgentTrace(traceSink);
      }
    },
  };
}

function parseModelEvent(line: string): ModelStreamEvent {
  const parsed = JSON.parse(line) as ModelStreamEvent;
  if (!isKnownModelEvent(parsed)) {
    throw new Error('Model proxy returned an unknown event shape.');
  }
  if (parsed.type === 'error') {
    const raw = parsed.error;
    return {
      type: 'error',
      error: raw instanceof Error ? raw : restoreStructuredError(raw, parsed.diagnostics),
      diagnostics: parsed.diagnostics,
    } as ModelStreamEvent;
  }
  return parsed;
}

function isKnownModelEvent(value: unknown): value is ModelStreamEvent {
  if (!value || typeof value !== 'object') return false;
  const type = (value as { type?: unknown }).type;
  return (
    type === 'scheduler_status' ||
    type === 'message_start' ||
    type === 'text_delta' ||
    type === 'thinking_delta' ||
    type === 'tool_use_delta' ||
    type === 'web_search_start' ||
    type === 'web_search_progress' ||
    type === 'web_search_end' ||
    type === 'message_stop' ||
    type === 'error'
  );
}

function resolveRequestTrace(
  request: ModelRequest,
  options: ProxyModelAdapterOptions,
): AgentTraceContext {
  const configuredSessionId = resolveMaybeFunction(options.usageLog?.sessionId);
  const base = createAgentTraceContext({
    ...request.trace,
    ...(request.trace?.sessionId || !configuredSessionId ? {} : { sessionId: configuredSessionId }),
    level: request.trace?.level ?? options.traceLevel ?? 'metadata',
  });
  return {
    ...base,
    modelRequestId: base.modelRequestId ?? createId('model'),
  };
}

function resolveStreamFormat(contentType: string): 'sse' | 'ndjson' | undefined {
  const normalized = contentType.split(';', 1)[0]?.trim().toLowerCase();
  if (!normalized) return undefined;
  if (normalized === 'text/event-stream') return 'sse';
  if (
    normalized === 'application/x-ndjson' ||
    normalized === 'application/ndjson' ||
    normalized === 'application/jsonl' ||
    normalized === 'application/json-seq'
  ) {
    return 'ndjson';
  }
  return undefined;
}

function extractFrames(
  input: string,
  format: 'sse' | 'ndjson',
  final: boolean,
): { frames: string[]; remainder: string } {
  if (format === 'ndjson') {
    const frames: string[] = [];
    let remainder = input;
    let newline = remainder.indexOf('\n');
    while (newline !== -1) {
      const frame = remainder.slice(0, newline).trim();
      remainder = remainder.slice(newline + 1);
      if (frame) frames.push(frame);
      newline = remainder.indexOf('\n');
    }
    if (final && remainder.trim()) {
      frames.push(remainder.trim());
      remainder = '';
    }
    return { frames, remainder };
  }

  const trailingCarriageReturn = !final && input.endsWith('\r');
  const completeInput = trailingCarriageReturn ? input.slice(0, -1) : input;
  const normalized = completeInput.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = normalized.split('\n\n');
  const remainder = final ? '' : `${blocks.pop() ?? ''}${trailingCarriageReturn ? '\r' : ''}`;
  const complete = final ? blocks : blocks;
  if (final && remainder === '' && blocks.length === 0 && normalized.trim())
    complete.push(normalized);
  const frames = complete
    .map((block) =>
      block
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart())
        .join('\n')
        .trim(),
    )
    .filter(Boolean);
  return { frames, remainder };
}

interface ProxyStreamDetailEmitter {
  addFrame(frame: string): void;
  addEvent(event: ModelStreamEvent): void;
  flush(): void;
}

function createProxyStreamDetailEmitter(
  sink: AgentTraceSinkLike | undefined,
  context: AgentTraceContext,
  streamFormat: 'sse' | 'ndjson',
): ProxyStreamDetailEmitter {
  if (!sink || context.level === 'off') {
    return { addFrame() {}, addEvent() {}, flush() {} };
  }
  let frames: Array<{ chars: number; bytes: number; hash: string }> = [];
  let frameBytes = 0;
  let deltas: Array<Record<string, unknown>> = [];
  let deltaBytes = 0;
  const toolCalls = new ToolCallAccumulator();
  let toolAssemblySummaryEmitted = false;
  const flushFrames = () => {
    if (frames.length === 0) return;
    emitAgentTrace(sink, {
      source: 'browser.proxy-model',
      level: 'debug',
      category: 'model',
      name: 'model.proxy.frames.detail',
      context,
      data: { streamFormat, raw: frames },
    });
    frames = [];
    frameBytes = 0;
  };
  const flushDeltas = () => {
    if (deltas.length === 0) return;
    emitAgentTrace(sink, {
      source: 'browser.proxy-model',
      level: 'debug',
      category: 'model',
      name: 'model.proxy.output.detail',
      context,
      data: { output: deltas },
    });
    deltas = [];
    deltaBytes = 0;
  };
  const emitToolAssemblySummary = (stopReason?: string | null) => {
    if (toolAssemblySummaryEmitted || toolCalls.size === 0) return;
    toolAssemblySummaryEmitted = true;
    const outputLimit = protocolOutcomeForStopReason(stopReason) === 'max_tokens';
    const conflict = toolCalls.firstConflictDiagnostics({ stopReason, outputLimit });
    const conflictType = conflict?.conflictType;
    emitAgentTrace(sink, {
      source: 'browser.proxy-model',
      level: conflict ? 'warn' : 'info',
      category: 'model',
      name: 'model.proxy.tool_assembly.summary',
      context,
      data: {
        candidateCount: toolCalls.size,
        stopReason,
        outputLimit,
        candidates: toolCalls.values().map((entry) =>
          toolCalls.diagnosticsFor(entry, {
            ...(conflictType && conflict?.index === entry.index && conflict?.toolName === entry.name
              ? { conflictType }
              : {}),
            stopReason,
            outputLimit,
          }),
        ),
      },
    });
  };
  return {
    addFrame(frame) {
      const bytes = new TextEncoder().encode(frame).byteLength;
      frames.push({ chars: frame.length, bytes, hash: diagnosticTextHash(frame) });
      frameBytes += bytes;
      if (frames.length >= 32 || frameBytes >= 64 * 1024) flushFrames();
    },
    addEvent(event) {
      let delta: Record<string, unknown> | undefined;
      if (event.type === 'text_delta') delta = { type: event.type, text: event.text };
      else if (event.type === 'thinking_delta') {
        delta = { type: event.type, text: event.text, redacted: event.redacted };
      } else if (event.type === 'tool_use_delta') {
        const inputDelta = event.inputDelta;
        const eventWithAssemblyMetadata = event as typeof event & {
          source?: unknown;
          inputMode?: unknown;
        };
        delta = {
          type: event.type,
          index: event.index,
          toolCallIdHash: event.toolUseId ? toolCallDiagnosticHash(event.toolUseId) : undefined,
          name: event.name,
          source: eventWithAssemblyMetadata.source,
          inputMode: eventWithAssemblyMetadata.inputMode,
          argumentChars: inputDelta?.length ?? 0,
          argumentBytes: inputDelta ? new TextEncoder().encode(inputDelta).byteLength : 0,
          argumentHash: inputDelta ? toolCallDiagnosticHash(inputDelta) : undefined,
        };
        toolCalls.add({
          ...(event.index === undefined ? {} : { index: event.index }),
          ...(event.toolUseId ? { id: event.toolUseId } : {}),
          ...(event.name ? { name: event.name } : {}),
          ...(inputDelta === undefined ? {} : { inputText: inputDelta }),
          inputMode: eventWithAssemblyMetadata.inputMode === 'snapshot' ? 'snapshot' : 'append',
          source:
            eventWithAssemblyMetadata.source === 'delta' ||
            eventWithAssemblyMetadata.source === 'message' ||
            eventWithAssemblyMetadata.source === 'root'
              ? eventWithAssemblyMetadata.source
              : 'legacy',
        });
      } else if (event.type === 'message_stop') {
        emitToolAssemblySummary(event.stopReason);
      } else if (event.type === 'error') {
        emitToolAssemblySummary();
      }
      if (!delta) return;
      deltas.push(delta);
      deltaBytes += new TextEncoder().encode(JSON.stringify(delta)).byteLength;
      if (deltas.length >= 64 || deltaBytes >= 64 * 1024) flushDeltas();
    },
    flush() {
      flushFrames();
      flushDeltas();
    },
  };
}

function diagnosticTextHash(value: string): string {
  return toolCallDiagnosticHash(value);
}

function invalidTerminalError(
  event: MessageStopEvent,
  fallback: ModelStreamDiagnostics,
): StructuredModelError | undefined {
  const diagnostics = event.diagnostics;
  if (!diagnostics) return undefined;
  const invalidOutcome =
    diagnostics.protocolOutcome === 'provider_failed' ||
    diagnostics.protocolOutcome === 'provider_incomplete' ||
    diagnostics.protocolOutcome === 'missing_terminal' ||
    diagnostics.protocolOutcome === 'malformed_tool_json';
  if (diagnostics.sawProtocolTerminal && !invalidOutcome) return undefined;
  const code =
    diagnostics.protocolOutcome === 'provider_failed'
      ? 'MODEL_PROVIDER_FAILED'
      : diagnostics.protocolOutcome === 'provider_incomplete'
        ? 'MODEL_PROVIDER_INCOMPLETE'
        : diagnostics.protocolOutcome === 'malformed_tool_json'
          ? 'MODEL_MALFORMED_TOOL_CALL'
          : MODEL_STREAM_INCOMPLETE_CODE;
  return createStructuredModelError({
    code,
    message: 'Model proxy reported a terminal event without a valid provider terminal frame.',
    source: diagnostics.protocolOutcome.startsWith('provider_') ? 'provider' : 'protocol',
    retryable: diagnostics.protocolOutcome !== 'malformed_tool_json',
    diagnostics: { ...fallback, ...diagnostics },
  });
}

function restoreStructuredError(
  value: unknown,
  fallbackDiagnostics?: ModelStreamDiagnostics,
): StructuredModelError {
  if (value instanceof Error && 'code' in value && 'source' in value) {
    return value as StructuredModelError;
  }
  const raw = asRecord(value);
  const source = structuredSource(raw?.source);
  const rawDetails = asRecord(raw?.details);
  const details = {
    ...(rawDetails ?? {}),
    ...(typeof raw?.traceId === 'string' ? { traceId: raw.traceId } : {}),
    ...(typeof raw?.modelRequestId === 'string' ? { modelRequestId: raw.modelRequestId } : {}),
  };
  return createStructuredModelError({
    code: typeof raw?.code === 'string' ? raw.code : 'MODEL_PROXY_ERROR',
    message: errorMessage(value),
    source,
    retryable: typeof raw?.retryable === 'boolean' ? raw.retryable : false,
    diagnostics: isModelDiagnostics(raw?.diagnostics) ? raw.diagnostics : fallbackDiagnostics,
    details: Object.keys(details).length > 0 ? details : undefined,
  });
}

function normalizeProxyError(
  value: unknown,
  code: string,
  diagnostics: ModelStreamDiagnostics,
): StructuredModelError {
  const restored = asStructuredError(value);
  if (restored) {
    return createStructuredModelError({
      code: restored.code,
      message: errorMessage(value),
      source: structuredSource(restored.source),
      retryable: restored.retryable ?? diagnostics.transportEnd === 'network_error',
      diagnostics: restored.diagnostics ?? diagnostics,
      details: restored.details,
      cause: value,
    });
  }
  return createStructuredModelError({
    code,
    message: errorMessage(value),
    source: 'transport',
    retryable: diagnostics.transportEnd === 'network_error',
    diagnostics,
    cause: value,
  });
}

function parseError(error: unknown, diagnostics: ModelStreamDiagnostics): StructuredModelError {
  return createStructuredModelError({
    code: MODEL_STREAM_PARSE_ERROR_CODE,
    message: `Failed to parse model proxy stream: ${errorMessage(error)}`,
    source: 'protocol',
    retryable: false,
    diagnostics: {
      ...diagnostics,
      transportEnd: 'parse_error',
      protocolOutcome: 'unknown',
    },
    cause: error,
  });
}

function statusForError(error: unknown): WebAiRequestStatus {
  const structured = asStructuredError(error);
  const code = structured?.code ?? '';
  if (code === MODEL_STREAM_INCOMPLETE_CODE || /INCOMPLETE|MISSING_TERMINAL/i.test(code)) {
    return 'incomplete';
  }
  if (
    /TIMEOUT|TIMED_OUT/i.test(code) ||
    (error instanceof Error && error.name === 'TimeoutError')
  ) {
    return 'timeout';
  }
  if (/ABORT|CANCEL/i.test(code) || (error instanceof Error && error.name === 'AbortError')) {
    return 'aborted';
  }
  return 'error';
}

function finalRequestStatus(signal: AbortSignal | undefined, error: unknown): WebAiRequestStatus {
  if (isTimeoutAbort(signal)) return 'timeout';
  if (signal?.aborted) return 'aborted';
  return error ? statusForError(error) : 'success';
}

function failureEventName(status: WebAiRequestStatus): string {
  if (status === 'incomplete') return 'stream_incomplete';
  if (status === 'timeout') return 'request_timeout';
  if (status === 'aborted') return 'request_aborted';
  return 'request_error';
}

function isTimeoutAbort(signal: AbortSignal | undefined): boolean {
  if (!signal?.aborted) return false;
  const reason = signal.reason;
  return (
    (reason instanceof DOMException && reason.name === 'TimeoutError') ||
    (reason instanceof Error && reason.name === 'TimeoutError') ||
    (typeof reason === 'string' && /timeout|timed out/i.test(reason))
  );
}

function emitModelFailure(
  sink: AgentTraceSinkLike | undefined,
  context: AgentTraceContext,
  error: StructuredModelError,
  name: string,
): void {
  emitAgentTrace(sink, {
    source: 'browser.proxy-model',
    level: name === 'request_aborted' ? 'info' : 'error',
    category: 'model',
    name,
    context,
    data: error.diagnostics ? { ...error.diagnostics } : undefined,
    error: toAgentTraceError(error),
  });
}

function providerRequestId(response: Response): string | undefined {
  return (
    response.headers.get('x-request-id') ??
    response.headers.get('x-provider-request-id') ??
    response.headers.get('request-id') ??
    undefined
  );
}

function responseHeadersRecord(headers: Headers): Record<string, string> {
  const result: Record<string, string> = {};
  headers.forEach((value, key) => {
    result[key] = value;
  });
  return result;
}

function structuredSource(value: unknown): 'transport' | 'protocol' | 'provider' | 'model' {
  return value === 'protocol' || value === 'provider' || value === 'model' ? value : 'transport';
}

function asStructuredError(value: unknown):
  | {
      code: string;
      source?: unknown;
      retryable?: boolean;
      diagnostics?: ModelStreamDiagnostics;
      details?: Record<string, unknown>;
    }
  | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.code !== 'string') return undefined;
  return {
    code: record.code,
    source: record.source,
    retryable: typeof record.retryable === 'boolean' ? record.retryable : undefined,
    diagnostics: isModelDiagnostics(record.diagnostics) ? record.diagnostics : undefined,
    details: asRecord(record.details),
  };
}

function isModelDiagnostics(value: unknown): value is ModelStreamDiagnostics {
  const record = asRecord(value);
  return Boolean(
    record &&
    typeof record.requestId === 'string' &&
    typeof record.transportEnd === 'string' &&
    typeof record.protocolOutcome === 'string' &&
    typeof record.bytesReceived === 'number' &&
    typeof record.transportChunkCount === 'number' &&
    typeof record.frameCount === 'number' &&
    typeof record.malformedFrameCount === 'number' &&
    typeof record.sawProtocolTerminal === 'boolean',
  );
}

function createId(prefix: string): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  return uuid
    ? `${prefix}_${uuid}`
    : `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
}

function errorMessage(value: unknown): string {
  if (!value) return 'Unknown model proxy error';
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && 'message' in value)
    return String((value as { message: unknown }).message);
  return JSON.stringify(value);
}

function createPendingUsageLog(
  options: ProxyModelAdapterOptions,
  request: ModelRequest,
  trace: AgentTraceContext,
): {
  observe(event: ModelStreamEvent): void;
  finish(
    status: WebAiRequestStatus,
    endedAt?: Date,
    error?: unknown,
    diagnostics?: ModelStreamDiagnostics,
  ): void;
} {
  const usageLog = options.usageLog;
  const started = new Date();
  const multiplier = positiveNumber(usageLog?.creditMultiplier) ?? 1;
  let firstTokenAt: Date | undefined;
  let streamed = false;
  let usage: unknown;
  let stopReason: string | null | undefined;
  let observedDiagnostics: ModelStreamDiagnostics | undefined;
  let finished = false;

  return {
    observe(event) {
      if (isFirstTokenEvent(event) && !firstTokenAt) {
        firstTokenAt = new Date();
        streamed = true;
      }
      if (event.type === 'message_stop') {
        if (event.usage !== undefined) usage = event.usage;
        stopReason = event.stopReason;
        observedDiagnostics = event.diagnostics;
      } else if (event.type === 'error') {
        observedDiagnostics = event.diagnostics;
      }
    },
    finish(status, ended = new Date(), error, finishDiagnostics) {
      if (finished) return;
      finished = true;
      if (!usageLog?.db) return;
      const normalized = normalizeModelUsage(usage);
      const cost = calculateAiRequestCost(normalized, usageLog.pricing);
      const contextBreakdown = estimateContextBreakdown(request);
      const diagnostics = finishDiagnostics ?? observedDiagnostics;
      const structured = asStructuredError(error);
      const record: WebAiRequestLogRecord = {
        id: `ai_req_${started.getTime().toString(36)}_${Math.random().toString(36).slice(2)}`,
        traceId: trace.traceId,
        runId: trace.runId,
        rootRunId: trace.rootRunId,
        parentRunId: trace.parentRunId,
        turnId: trace.turnId,
        agentId: trace.agentId,
        modelRequestId: trace.modelRequestId,
        sessionId: trace.sessionId ?? resolveMaybeFunction(usageLog.sessionId),
        projectId: usageLog.projectId,
        applicationId: usageLog.applicationId,
        applicationName: usageLog.applicationName,
        userCode: usageLog.userCode,
        userName: usageLog.userName,
        cwd: usageLog.cwd,
        engineId: request.metadata?.engineId === 'pi' ? 'pi' : (usageLog.engineId ?? 'claude'),
        provider: options.provider,
        model: request.model ?? options.model,
        startedAt: started.toISOString(),
        firstTokenAt: firstTokenAt?.toISOString(),
        endedAt: ended.toISOString(),
        durationMs: Math.max(0, ended.getTime() - started.getTime()),
        firstTokenLatencyMs: firstTokenAt
          ? Math.max(0, firstTokenAt.getTime() - started.getTime())
          : undefined,
        streamed,
        status,
        errorMessage: status === 'success' ? undefined : redactErrorMessage(errorMessage(error)),
        inputTokens: normalized.inputTokens,
        inputMissTokens: cost?.inputMissTokens,
        outputTokens: normalized.outputTokens,
        inputCacheTokens: normalized.inputCacheTokens,
        totalTokens: normalized.totalTokens,
        ...contextBreakdown,
        compactionCount: nonNegativeNumber(request.metadata?.compactionCount),
        creditMultiplier: multiplier,
        credits: calculateAiRequestCredits(normalized, multiplier),
        inputMissCost: cost?.inputMissCost,
        inputCacheCost: cost?.inputCacheCost,
        outputCost: cost?.outputCost,
        totalCost: cost?.totalCost,
        currency: cost?.currency,
        pricingMatchedModel: cost?.pricingMatchedModel,
        stopReason,
        transportEnd: diagnostics?.transportEnd,
        protocolOutcome: diagnostics?.protocolOutcome,
        terminalObserved: diagnostics?.sawProtocolTerminal,
        errorCode: structured?.code,
      };
      void usageLog.db.aiRequestLogs.put(record).catch((writeError) => {
        if (typeof console !== 'undefined') {
          console.warn('[ProxyModelUsageLog] failed to write usage log', writeError);
        }
      });
    },
  };
}

function isFirstTokenEvent(event: ModelStreamEvent): boolean {
  if (event.type === 'text_delta') return event.text.length > 0;
  if (event.type === 'thinking_delta') return Boolean(event.text);
  if (event.type === 'tool_use_delta') return Boolean(event.name || event.inputDelta);
  return (
    event.type === 'web_search_start' ||
    event.type === 'web_search_progress' ||
    event.type === 'web_search_end'
  );
}

function resolveMaybeFunction<T>(value: T | (() => T) | undefined): T | undefined {
  return typeof value === 'function' ? (value as () => T)() : value;
}

function positiveNumber(value: number | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

function nonNegativeNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function estimateContextBreakdown(
  request: ModelRequest,
): Pick<
  WebAiRequestLogRecord,
  | 'systemPromptTokensEstimate'
  | 'toolSchemaTokensEstimate'
  | 'historyTokensEstimate'
  | 'toolResultTokensEstimate'
> {
  const metadata = asRecord(request.metadata?.contextComponents);
  const systemChars = nonNegativeNumber(metadata?.systemChars) ?? request.system.length;
  const toolSchemaChars =
    nonNegativeNumber(metadata?.toolSchemaChars) ?? JSON.stringify(request.tools).length;
  const historyChars =
    nonNegativeNumber(metadata?.historyChars) ??
    request.messages
      .filter((message) => message.role !== 'tool')
      .reduce((sum, message) => sum + message.content.length, 0);
  const toolResultChars =
    nonNegativeNumber(metadata?.toolResultChars) ??
    request.messages
      .filter((message) => message.role === 'tool')
      .reduce((sum, message) => sum + message.content.length, 0);
  return {
    systemPromptTokensEstimate: charsToTokenEstimate(systemChars),
    toolSchemaTokensEstimate: charsToTokenEstimate(toolSchemaChars),
    historyTokensEstimate: charsToTokenEstimate(historyChars),
    toolResultTokensEstimate: charsToTokenEstimate(toolResultChars),
  };
}

function charsToTokenEstimate(chars: number): number {
  return Math.ceil(chars / 4);
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function redactErrorMessage(value: string): string {
  return value
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi, '$1[REDACTED]')
    .replace(
      /\b([A-Za-z0-9_-]*(?:api[-_]?key|token|password|passwd|secret|credential))\s*[:=]\s*([^\s,;]+)/gi,
      '$1=[REDACTED]',
    )
    .replace(/\b(?:sk|rk|ghp|github_pat|xox[baprs])[-_A-Za-z0-9.]{16,}\b/gi, '[REDACTED_SECRET]')
    .replace(/(https?:\/\/[^\s"'<>?#]+)[?#][^\s"'<>]*/gi, '$1');
}
