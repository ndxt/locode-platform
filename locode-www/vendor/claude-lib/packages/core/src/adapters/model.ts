import type { ModelAdapter, ModelRequest, ModelStreamEvent, WebSearchSource } from './types.js';
import { resolveModelProviderProfile } from './modelProfiles/registry.js';
import type { ModelProviderProfile } from './modelProfiles/types.js';
import { debug, normalizeError } from './modelDebug.js';
import { createModelRequestHeaders } from './modelHeaders.js';
import { projectModelContext } from './contextProjection.js';
import {
  MODEL_PROVIDER_FAILED_CODE,
  MODEL_PROVIDER_INCOMPLETE_CODE,
  MODEL_MALFORMED_TOOL_CALL_CODE,
  MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE,
  MODEL_STREAM_INCOMPLETE_CODE,
  MODEL_STREAM_PARSE_ERROR_CODE,
  createModelStreamDiagnostics,
  createStructuredModelError,
  isStructuredModelError,
  isToolCallAssemblyConflictDiagnostics,
  protocolOutcomeForStopReason,
  snapshotModelStreamDiagnostics,
  type ModelStreamDiagnostics,
} from './modelErrors.js';
import {
  createAgentTraceContext,
  emitAgentTrace,
  toAgentTraceError,
  type AgentTraceSinkLike,
} from '../protocol/trace.js';
import {
  buildResponsesRequestBody,
  stringValue,
  toOpenAIMessages,
  toOpenAITool,
  toOpenAIResponsesTool,
} from './modelRequest.js';
import {
  fetchModelResponse,
  type ModelAdmissionController,
  type ModelAdmissionReleaseOutcome,
} from './modelRetry.js';
import {
  appendWebSearchSystemPrompt,
  extractWebSearchQuery,
  extractWebSearchSources,
  resolveWebSearchConfig,
  type OpenAICompatibleWebSearchOptions,
  type ResolvedWebSearchConfig,
} from './modelWebSearch.js';
import {
  addModelOutputToolCall,
  createAggregatedModelOutput,
  extractReasoning,
  extractToolCalls,
  formatAggregatedModelOutput,
  hasMalformedToolCallArguments,
  malformedToolCallDetails,
  mergeReasoning,
  parseModelStream,
  shouldEmitThinking,
  summarizeChunk,
  summarizeToolCallAssembly,
  type OpenAIStreamChunk,
} from './modelStreamParser.js';

export interface OpenAICompatibleModelAdapterOptions {
  provider?: string;
  profile?: string | ModelProviderProfile;
  baseURL: string;
  apiKey?: string;
  model: string;
  temperature?: number;
  topP?: number;
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxTokens?: number;
  maxTokensField?: 'max_tokens' | 'max_completion_tokens';
  debug?: boolean;
  debugRaw?: boolean;
  debugSink?: (label: string, payload: Record<string, unknown>) => void;
  debugSinkRaw?: boolean;
  toolChoice?: unknown;
  includeUsage?: boolean;
  maxRetries?: number;
  redirect?: RequestRedirect;
  retryBaseDelayMs?: number;
  retryMaxDelayMs?: number;
  retryStatusCodes?: number[];
  admission?: ModelAdmissionController;
  fallbackModel?: string;
  replayReasoningContent?: boolean;
  webSearch?: OpenAICompatibleWebSearchOptions;
  trace?: AgentTraceSinkLike;
}

export function createOpenAICompatibleModelAdapter(
  options: OpenAICompatibleModelAdapterOptions,
): ModelAdapter {
  let requestCounter = 0;
  const resolveRequestHeaders = createModelRequestHeaders(options);

  return {
    contextProjection: (request) => projectModelContext(options, request),
    async *stream(request: ModelRequest): AsyncIterable<ModelStreamEvent> {
      const requestId =
        request.trace?.modelRequestId ?? `model_${Date.now().toString(36)}_${requestCounter++}`;
      const startedAt = Date.now();
      const hasModelSpan = request.trace?.modelRequestId === requestId && request.trace.spanId;
      const traceContext = createAgentTraceContext({
        ...request.trace,
        modelRequestId: requestId,
        spanId: hasModelSpan ? request.trace?.spanId : `span_${requestId}`,
        parentSpanId: hasModelSpan ? request.trace?.parentSpanId : request.trace?.spanId,
      });
      const controller = new AbortController();
      const abort = () => controller.abort();
      request.signal?.addEventListener('abort', abort, { once: true });
      const timeout =
        options.timeoutMs !== undefined
          ? setTimeout(() => controller.abort(), options.timeoutMs)
          : undefined;

      const modelOutput = createAggregatedModelOutput(requestId);
      const url = `${options.baseURL.replace(/\/$/, '')}/chat/completions`;
      let activeModel = request.model ?? options.model;
      const profile = resolveModelProviderProfile({
        provider: stringValue(options.provider) ?? stringValue(request.metadata?.provider),
        profile: options.profile,
        baseURL: options.baseURL,
        model: activeModel,
      });
      const webSearch = resolveWebSearchConfig({
        options: options.webSearch,
        profile,
        model: activeModel,
        baseURL: options.baseURL,
      });
      const system = appendWebSearchSystemPrompt(request.system, webSearch);
      const messages = toOpenAIMessages(system, request.messages, {
        profile,
        replayReasoningContent: options.replayReasoningContent,
      });
      const tools = request.tools.map(toOpenAITool);

      emitAgentTrace(options.trace, {
        source: 'core.model.openai',
        level: 'info',
        category: 'model',
        name: 'model.request.started',
        context: traceContext,
        data: {
          provider: options.provider ?? profile.id,
          model: activeModel,
          messageCount: request.messages.length,
          toolCount: request.tools.length,
          api: webSearch?.mode === 'responses_web_search' ? 'responses' : 'chat_completions',
        },
      });

      let diagnostics: ModelStreamDiagnostics | undefined;
      let releaseAdmission:
        | ((outcome?: Pick<ModelAdmissionReleaseOutcome, 'success' | 'aborted'>) => void)
        | undefined;
      let admissionSucceeded = false;
      try {
        const requestOptions = { ...options, headers: resolveRequestHeaders(request) };
        if (webSearch?.mode === 'responses_web_search') {
          yield* streamResponsesModel({
            options: requestOptions,
            request,
            requestId,
            profile,
            messages,
            webSearch,
            signal: controller.signal,
            modelOutput,
            activeModel,
            setModel: (model) => {
              activeModel = model;
            },
            traceContext,
            startedAt,
          });
          return;
        }

        const response = await fetchModelResponse({
          options: requestOptions,
          request: { ...request, trace: traceContext },
          requestId,
          url,
          profile,
          messages,
          tools,
          signal: controller.signal,
          clientSignal: request.signal,
          model: activeModel,
          setModel: (model) => {
            activeModel = model;
          },
        });
        if (response.type === 'error') {
          debug(options, 'output', {
            ...formatAggregatedModelOutput(modelOutput),
            error: normalizeError(response.error),
          });
          emitAgentTrace(options.trace, {
            source: 'core.model.openai',
            level: 'error',
            category: 'model',
            name: 'model.request.failed',
            context: traceContext,
            error: toAgentTraceError(response.error),
          });
          yield {
            type: 'error',
            error: response.error,
            diagnostics: isStructuredModelError(response.error)
              ? response.error.diagnostics
              : undefined,
          };
          return;
        }
        releaseAdmission = response.releaseAdmission;

        diagnostics = diagnosticsForResponse(requestId, response.response);

        const messageId = `msg_${cryptoRandom()}`;
        modelOutput.messageId = messageId;
        yield { type: 'message_start', messageId };
        const chatWebSearchState = createChatWebSearchState(
          options.provider ?? profile.id,
          typeof request.metadata?.researchQuery === 'string'
            ? request.metadata.researchQuery
            : undefined,
        );
        let sawStop = false;
        let sawFirstEvent = false;
        let terminalRaw: unknown;
        for await (const payload of parseModelStream(
          response.response.body as ReadableStream<Uint8Array>,
          { contentType: response.response.headers.get('content-type'), diagnostics },
        )) {
          if (payload === '[DONE]') {
            diagnostics.sawDone = true;
            if (!sawStop) diagnostics.transportEnd = 'done';
            break;
          }
          modelOutput.chunks += 1;
          let json: OpenAIStreamChunk;
          try {
            json = JSON.parse(payload);
          } catch (cause) {
            diagnostics.malformedFrameCount += 1;
            diagnostics.transportEnd = 'parse_error';
            throw createStructuredModelError({
              code: MODEL_STREAM_PARSE_ERROR_CODE,
              message: 'Model stream contained a malformed JSON frame.',
              source: 'protocol',
              retryable: true,
              diagnostics: snapshotModelStreamDiagnostics(diagnostics),
              cause,
            });
          }
          if (!sawFirstEvent) {
            sawFirstEvent = true;
            emitAgentTrace(options.trace, {
              source: 'core.model.openai',
              level: 'debug',
              category: 'model',
              name: 'model.stream.first_event',
              context: traceContext,
              durationMs: Math.max(0, Date.now() - startedAt),
            });
          }
          if (
            webSearch?.mode === 'chat_enable_search' ||
            webSearch?.mode === 'chat_zhipu_web_search'
          ) {
            for (const webSearchEvent of chatWebSearchEvents(json, chatWebSearchState)) {
              yield webSearchEvent;
            }
          }
          const choice = json.choices?.[0];
          const delta = choice?.delta ?? {};
          const toolCalls = extractToolCalls(json);
          const usage = json.usage;
          if (usage !== undefined && usage !== null) modelOutput.usage = usage;
          debug(options, 'chunk', summarizeChunk(json, toolCalls));
          if (sawStop) continue;
          const reasoning = extractReasoning(json, profile);
          if (reasoning) {
            const reasoningDelta = mergeReasoning(modelOutput, reasoning);
            if (reasoningDelta && shouldEmitThinking(request.thinking)) {
              yield { type: 'thinking_delta', text: reasoningDelta, raw: json };
            }
          }
          if (typeof delta.content === 'string') {
            modelOutput.text += delta.content;
            yield { type: 'text_delta', text: delta.content, raw: json };
          }
          for (const toolCall of toolCalls) {
            addModelOutputToolCall(modelOutput, toolCall);
            yield {
              type: 'tool_use_delta',
              index: toolCall.index,
              toolUseId: toolCall.id,
              name: toolCall.name,
              inputDelta: toolCall.inputDelta,
              inputMode: toolCall.inputMode,
              source: toolCall.source,
              raw: json,
            };
          }
          if (choice?.finish_reason) {
            modelOutput.stopReason = choice.finish_reason;
            diagnostics.transportEnd = 'terminal';
            diagnostics.protocolOutcome = protocolOutcomeForStopReason(choice.finish_reason);
            diagnostics.sawProtocolTerminal = true;
            terminalRaw = json;
            sawStop = true;
          }
        }
        if (!sawStop) {
          const error = incompleteStreamError(diagnostics);
          emitAgentTrace(options.trace, {
            source: 'core.model.openai',
            level: 'error',
            category: 'model',
            name: 'model.stream.incomplete',
            context: traceContext,
            data: { diagnostics: error.diagnostics },
            error: toAgentTraceError(error),
          });
          yield { type: 'error', error, diagnostics: error.diagnostics };
          return;
        }
        if (modelOutput.toolCalls.size > 0 && diagnostics.protocolOutcome === 'completed') {
          diagnostics.protocolOutcome = 'tool_calls';
        }
        if (
          diagnostics.protocolOutcome === 'tool_calls' &&
          hasMalformedToolCallArguments(modelOutput)
        ) {
          const error = malformedToolCallError(diagnostics, modelOutput);
          emitAgentTrace(options.trace, {
            source: 'core.model.openai',
            level: 'error',
            category: 'model',
            name: 'model.tool_call.malformed',
            context: traceContext,
            data: {
              diagnostics: error.diagnostics,
              toolAssembly: summarizeToolCallAssembly(modelOutput, modelOutput.stopReason),
            },
            error: toAgentTraceError(error),
          });
          yield { type: 'error', error, diagnostics: error.diagnostics, raw: terminalRaw };
          return;
        }
        const terminalDiagnostics = snapshotModelStreamDiagnostics(diagnostics);
        admissionSucceeded = true;
        yield {
          type: 'message_stop',
          stopReason: modelOutput.stopReason,
          usage: modelOutput.usage,
          reasoning: modelOutput.reasoning || undefined,
          diagnostics: terminalDiagnostics,
          raw: terminalRaw,
        };
        emitAgentTrace(options.trace, {
          source: 'core.model.openai',
          level: 'info',
          category: 'model',
          name: 'model.request.completed',
          context: traceContext,
          data: {
            stopReason: modelOutput.stopReason,
            diagnostics: terminalDiagnostics,
            toolAssembly: summarizeToolCallAssembly(modelOutput, modelOutput.stopReason),
          },
          durationMs: Math.max(0, Date.now() - startedAt),
        });
        debug(options, 'output', formatAggregatedModelOutput(modelOutput));
      } catch (error) {
        const structured = normalizeStreamingError(error, diagnostics, controller, request.signal);
        debug(options, 'output', {
          ...formatAggregatedModelOutput(modelOutput),
          error: normalizeError(structured),
        });
        emitAgentTrace(options.trace, {
          source: 'core.model.openai',
          level: 'error',
          category: 'model',
          name: 'model.request.failed',
          context: traceContext,
          data: structured.diagnostics ? { diagnostics: structured.diagnostics } : undefined,
          error: toAgentTraceError(structured),
        });
        yield { type: 'error', error: structured, diagnostics: structured.diagnostics };
      } finally {
        releaseAdmission?.({ success: admissionSucceeded, aborted: controller.signal.aborted });
        if (timeout) clearTimeout(timeout);
        request.signal?.removeEventListener('abort', abort);
      }
    },
  };
}

function cryptoRandom(): string {
  return Math.random().toString(36).slice(2);
}

async function* streamResponsesModel(input: {
  options: OpenAICompatibleModelAdapterOptions;
  request: ModelRequest;
  requestId: string;
  profile: ModelProviderProfile;
  messages: unknown[];
  webSearch: ResolvedWebSearchConfig;
  signal: AbortSignal;
  modelOutput: ReturnType<typeof createAggregatedModelOutput>;
  activeModel: string;
  setModel(model: string): void;
  traceContext: ReturnType<typeof createAgentTraceContext>;
  startedAt: number;
}): AsyncIterable<ModelStreamEvent> {
  const url = `${input.options.baseURL.replace(/\/$/, '')}/responses`;
  const responseTools = input.request.tools.map(toOpenAIResponsesTool);
  const response = await fetchModelResponse({
    options: input.options,
    request: { ...input.request, trace: input.traceContext },
    requestId: input.requestId,
    url,
    profile: input.profile,
    messages: input.messages,
    tools: responseTools,
    signal: input.signal,
    clientSignal: input.request.signal,
    model: input.activeModel,
    setModel: input.setModel,
    buildRequestBody: (model) =>
      buildResponsesRequestBody(
        input.options,
        input.profile,
        input.request,
        model,
        input.messages,
        responseTools,
        input.webSearch,
      ),
    debugMaxTokensField: input.options.maxTokens === undefined ? undefined : 'max_output_tokens',
  });
  if (response.type === 'error') {
    debug(input.options, 'output', {
      ...formatAggregatedModelOutput(input.modelOutput),
      error: normalizeError(response.error),
    });
    emitAgentTrace(input.options.trace, {
      source: 'core.model.responses',
      level: 'error',
      category: 'model',
      name: 'model.request.failed',
      context: input.traceContext,
      error: toAgentTraceError(response.error),
    });
    yield {
      type: 'error',
      error: response.error,
      diagnostics: isStructuredModelError(response.error) ? response.error.diagnostics : undefined,
    };
    return;
  }

  let admissionSucceeded = false;
  try {
    const messageId = `msg_${cryptoRandom()}`;
    input.modelOutput.messageId = messageId;
    yield { type: 'message_start', messageId };

    const state = createResponsesStreamState(input.options.provider ?? input.profile.id);
    const diagnostics = diagnosticsForResponse(input.requestId, response.response);
    let sawTerminal = false;
    let terminalError: unknown;
    let sawFirstEvent = false;
    for await (const payload of parseModelStream(
      response.response.body as ReadableStream<Uint8Array>,
      { contentType: response.response.headers.get('content-type'), diagnostics },
    )) {
      if (payload === '[DONE]') {
        diagnostics.sawDone = true;
        if (!sawTerminal) diagnostics.transportEnd = 'done';
        break;
      }
      input.modelOutput.chunks += 1;
      let json: ResponsesStreamChunk;
      try {
        json = JSON.parse(payload);
      } catch (cause) {
        diagnostics.malformedFrameCount += 1;
        diagnostics.transportEnd = 'parse_error';
        throw createStructuredModelError({
          code: MODEL_STREAM_PARSE_ERROR_CODE,
          message: 'Responses stream contained a malformed JSON frame.',
          source: 'protocol',
          retryable: true,
          diagnostics: snapshotModelStreamDiagnostics(diagnostics),
          cause,
        });
      }
      debug(input.options, 'chunk', summarizeResponsesChunk(json));
      for (const event of responsesModelEvents(json, state, input.modelOutput, diagnostics)) {
        if (event.type === 'message_stop' || event.type === 'error') sawTerminal = true;
        if (event.type === 'message_stop') admissionSucceeded = true;
        if (event.type === 'error') terminalError = event.error;
        yield event;
      }
      if (!sawFirstEvent) {
        sawFirstEvent = true;
        emitAgentTrace(input.options.trace, {
          source: 'core.model.responses',
          level: 'debug',
          category: 'model',
          name: 'model.stream.first_event',
          context: input.traceContext,
          durationMs: Math.max(0, Date.now() - input.startedAt),
        });
      }
      if (sawTerminal) break;
    }
    if (!sawTerminal) {
      const error = incompleteStreamError(diagnostics);
      emitAgentTrace(input.options.trace, {
        source: 'core.model.responses',
        level: 'error',
        category: 'model',
        name: 'model.stream.incomplete',
        context: input.traceContext,
        data: { diagnostics: error.diagnostics },
        error: toAgentTraceError(error),
      });
      yield { type: 'error', error, diagnostics: error.diagnostics };
      return;
    }
    emitAgentTrace(input.options.trace, {
      source: 'core.model.responses',
      level: terminalError
        ? 'error'
        : diagnostics.protocolOutcome === 'completed'
          ? 'info'
          : 'warn',
      category: 'model',
      name: terminalError
        ? 'model.request.failed'
        : diagnostics.protocolOutcome === 'completed'
          ? 'model.request.completed'
          : 'model.request.terminal',
      context: input.traceContext,
      data: {
        stopReason: input.modelOutput.stopReason,
        diagnostics: snapshotModelStreamDiagnostics(diagnostics),
        toolAssembly: summarizeToolCallAssembly(input.modelOutput, input.modelOutput.stopReason),
      },
      durationMs: Math.max(0, Date.now() - input.startedAt),
      ...(terminalError ? { error: toAgentTraceError(terminalError) } : {}),
    });
    debug(input.options, 'output', formatAggregatedModelOutput(input.modelOutput));
  } finally {
    response.releaseAdmission({ success: admissionSucceeded, aborted: input.signal.aborted });
  }
}

type WebSearchRuntimeState = {
  provider?: string;
  webSearchId: string;
  started: boolean;
  ended: boolean;
  query?: string;
  sources: WebSearchSource[];
};

type ResponsesStreamState = {
  provider?: string;
  webSearches: Map<string, WebSearchRuntimeState>;
};

type ResponsesStreamChunk = Record<string, unknown> & {
  type?: unknown;
  delta?: unknown;
  item?: Record<string, unknown>;
  item_id?: unknown;
  output_index?: unknown;
  call_id?: unknown;
  response?: Record<string, unknown>;
  error?: unknown;
  usage?: unknown;
  message?: unknown;
};

function createChatWebSearchState(provider?: string, query?: string): WebSearchRuntimeState {
  return {
    provider,
    webSearchId: `websearch_${cryptoRandom()}`,
    started: false,
    ended: false,
    query,
    sources: [],
  };
}

function createResponsesStreamState(provider?: string): ResponsesStreamState {
  return {
    provider,
    webSearches: new Map(),
  };
}

function chatWebSearchEvents(json: unknown, state: WebSearchRuntimeState): ModelStreamEvent[] {
  const sources = extractWebSearchSources(json);
  const query = extractWebSearchQuery(json);
  if (query) state.query = query;
  if (sources.length === 0) return [];
  mergeSources(state, sources);
  const events: ModelStreamEvent[] = [];
  if (!state.started) {
    state.started = true;
    events.push({
      type: 'web_search_start',
      webSearchId: state.webSearchId,
      query: state.query,
      provider: state.provider,
      raw: json,
    });
  }
  events.push({
    type: 'web_search_progress',
    webSearchId: state.webSearchId,
    query: state.query,
    resultCount: state.sources.length,
    sources: state.sources,
    raw: json,
  });
  if (!state.ended) {
    state.ended = true;
    events.push({
      type: 'web_search_end',
      webSearchId: state.webSearchId,
      query: state.query,
      resultCount: state.sources.length,
      sources: state.sources,
      raw: json,
    });
  }
  return events;
}

function responsesModelEvents(
  json: ResponsesStreamChunk,
  state: ResponsesStreamState,
  modelOutput: ReturnType<typeof createAggregatedModelOutput>,
  diagnostics: ModelStreamDiagnostics,
): ModelStreamEvent[] {
  const out: ModelStreamEvent[] = [];
  const type = typeof json?.type === 'string' ? json.type : '';
  const item = json?.item;

  if (typeof json?.usage === 'object' && json.usage) modelOutput.usage = json.usage;

  if (type === 'response.output_text.delta' && typeof json.delta === 'string') {
    modelOutput.text += json.delta;
    out.push({ type: 'text_delta', text: json.delta, raw: json });
  }
  if (type.includes('reasoning') && type.endsWith('.delta') && typeof json.delta === 'string') {
    modelOutput.reasoning += json.delta;
    out.push({ type: 'thinking_delta', text: json.delta, raw: json });
  }

  if (
    (type === 'response.output_item.added' || type === 'response.output_item.done') &&
    isWebSearchItem(item)
  ) {
    const webSearchState = responsesWebSearchState(state, json);
    const query = extractWebSearchQuery(item);
    if (query) webSearchState.query = query;
    const sources = extractWebSearchSources(item);
    if (sources.length > 0) mergeSources(webSearchState, sources);
    if (!webSearchState.started) {
      webSearchState.started = true;
      out.push({
        type: 'web_search_start',
        webSearchId: webSearchState.webSearchId,
        query: webSearchState.query,
        provider: webSearchState.provider,
        raw: json,
      });
    }
    if (sources.length > 0) {
      out.push({
        type: 'web_search_progress',
        webSearchId: webSearchState.webSearchId,
        query: webSearchState.query,
        resultCount: webSearchState.sources.length,
        sources: webSearchState.sources,
        raw: json,
      });
    }
    if (type === 'response.output_item.done' && !webSearchState.ended) {
      webSearchState.ended = true;
      out.push({
        type: 'web_search_end',
        webSearchId: webSearchState.webSearchId,
        query: webSearchState.query,
        resultCount: webSearchState.sources.length,
        sources: webSearchState.sources,
        raw: json,
      });
    }
  }

  const annotationSources = extractWebSearchSources(json);
  if (annotationSources.length > 0) {
    const webSearchState = firstOrCreateResponsesWebSearchState(state);
    mergeSources(webSearchState, annotationSources);
    if (!webSearchState.started) {
      webSearchState.started = true;
      out.push({
        type: 'web_search_start',
        webSearchId: webSearchState.webSearchId,
        query: webSearchState.query,
        provider: webSearchState.provider,
        raw: json,
      });
    }
    out.push({
      type: 'web_search_progress',
      webSearchId: webSearchState.webSearchId,
      query: webSearchState.query,
      resultCount: webSearchState.sources.length,
      sources: webSearchState.sources,
      raw: json,
    });
  }

  if (
    (type === 'response.output_item.added' || type === 'response.output_item.done') &&
    isFunctionCallItem(item)
  ) {
    const id = stringValue(item.id) ?? stringValue(item.call_id) ?? stringValue(json.item_id);
    const index = typeof json.output_index === 'number' ? json.output_index : undefined;
    const name = stringValue(item.name);
    const argumentsText = stringValue(item.arguments) ?? stringValue(item.input);
    out.push({
      type: 'tool_use_delta',
      index,
      toolUseId: id,
      name,
      inputMode: 'snapshot',
      source: 'message',
      raw: json,
    });
    if (type === 'response.output_item.done' && argumentsText !== undefined) {
      addModelOutputToolCall(modelOutput, {
        index,
        id,
        name,
        inputDelta: argumentsText,
        inputMode: 'snapshot',
        source: 'message',
      });
      out.push({
        type: 'tool_use_delta',
        index,
        toolUseId: id,
        name,
        inputDelta: argumentsText,
        inputMode: 'snapshot',
        source: 'message',
        raw: json,
      });
    }
  }

  if (type === 'response.function_call_arguments.delta' && typeof json.delta === 'string') {
    const id = stringValue(json.item_id) ?? stringValue(json.call_id);
    const index = typeof json.output_index === 'number' ? json.output_index : undefined;
    addModelOutputToolCall(modelOutput, {
      index,
      id,
      inputDelta: json.delta,
      inputMode: 'append',
      source: 'delta',
    });
    out.push({
      type: 'tool_use_delta',
      index,
      toolUseId: id,
      inputDelta: json.delta,
      inputMode: 'append',
      source: 'delta',
      raw: json,
    });
  }

  if (type === 'response.completed') {
    modelOutput.stopReason = responseStopReason(json);
    const usage = json.response?.usage ?? json.usage;
    if (usage !== undefined && usage !== null) modelOutput.usage = usage;
    diagnostics.transportEnd = 'terminal';
    diagnostics.protocolOutcome = protocolOutcomeForStopReason(modelOutput.stopReason);
    if (modelOutput.toolCalls.size > 0 && diagnostics.protocolOutcome === 'completed') {
      diagnostics.protocolOutcome = 'tool_calls';
    }
    diagnostics.sawProtocolTerminal = true;
    if (
      diagnostics.protocolOutcome === 'tool_calls' &&
      hasMalformedToolCallArguments(modelOutput)
    ) {
      const error = malformedToolCallError(diagnostics, modelOutput);
      out.push({ type: 'error', error, diagnostics: error.diagnostics, raw: json });
      return out;
    }
    out.push({
      type: 'message_stop',
      stopReason: modelOutput.stopReason,
      usage: modelOutput.usage,
      reasoning: modelOutput.reasoning || undefined,
      diagnostics: snapshotModelStreamDiagnostics(diagnostics),
      raw: json,
    });
  }

  if (type === 'response.failed' || type === 'response.incomplete') {
    const incomplete = type === 'response.incomplete';
    modelOutput.stopReason = incomplete ? 'incomplete' : 'error';
    diagnostics.transportEnd = 'terminal';
    diagnostics.protocolOutcome = incomplete ? 'provider_incomplete' : 'provider_failed';
    diagnostics.sawProtocolTerminal = true;
    const error = createStructuredModelError({
      code: incomplete ? MODEL_PROVIDER_INCOMPLETE_CODE : MODEL_PROVIDER_FAILED_CODE,
      message: responsesErrorMessage(json, incomplete),
      source: 'provider',
      retryable: incomplete,
      diagnostics: snapshotModelStreamDiagnostics(diagnostics),
      details: {
        responseId: stringValue(json?.response?.id) ?? stringValue(json?.id),
        status: incomplete ? 'incomplete' : 'failed',
      },
    });
    out.push({ type: 'error', error, diagnostics: error.diagnostics, raw: json });
  }

  return out;
}

function responsesWebSearchState(
  state: ResponsesStreamState,
  json: ResponsesStreamChunk,
): WebSearchRuntimeState {
  const id =
    stringValue(json?.item?.id) ??
    stringValue(json?.item_id) ??
    `websearch_${state.webSearches.size}`;
  const existing = state.webSearches.get(id);
  if (existing) return existing;
  const created = {
    provider: state.provider,
    webSearchId: id,
    started: false,
    ended: false,
    sources: [],
  };
  state.webSearches.set(id, created);
  return created;
}

function firstOrCreateResponsesWebSearchState(state: ResponsesStreamState): WebSearchRuntimeState {
  const first = state.webSearches.values().next().value as WebSearchRuntimeState | undefined;
  if (first) return first;
  const created = {
    provider: state.provider,
    webSearchId: `websearch_${cryptoRandom()}`,
    started: false,
    ended: false,
    sources: [],
  };
  state.webSearches.set(created.webSearchId, created);
  return created;
}

function mergeSources(state: WebSearchRuntimeState, sources: WebSearchSource[]): void {
  const seen = new Set(state.sources.map((source) => source.url));
  for (const source of sources) {
    if (seen.has(source.url)) continue;
    seen.add(source.url);
    state.sources.push(source);
  }
}

function isWebSearchItem(value: unknown): boolean {
  const record = objectValue(value);
  const type = stringValue(record?.type);
  return Boolean(type?.includes('web_search'));
}

function isFunctionCallItem(value: unknown): value is Record<string, unknown> {
  const record = objectValue(value);
  return stringValue(record?.type) === 'function_call';
}

function responseStopReason(json: ResponsesStreamChunk): string | null {
  const status = stringValue(json?.response?.status) ?? stringValue(json?.status);
  if (status === 'completed') return 'stop';
  if (status === 'failed') return 'error';
  if (status === 'incomplete') return 'incomplete';
  return status ?? null;
}

function responsesErrorMessage(json: ResponsesStreamChunk, incomplete: boolean): string {
  const error = objectValue(json?.response?.error) ?? objectValue(json?.error);
  const message = stringValue(error?.message) ?? stringValue(json?.message);
  if (message) return message;
  return incomplete
    ? 'The model provider reported an incomplete response.'
    : 'The model provider reported a failed response.';
}

function summarizeResponsesChunk(json: ResponsesStreamChunk): Record<string, unknown> {
  return {
    id: json?.response?.id ?? json?.id,
    type: json?.type,
    hasDelta: typeof json?.delta === 'string' && json.delta.length > 0,
    itemType: json?.item?.type,
    usage: json?.response?.usage ?? json?.usage,
    raw: json,
  };
}

function objectValue(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function diagnosticsForResponse(requestId: string, response: Response): ModelStreamDiagnostics {
  const contentType = response.headers.get('content-type') ?? undefined;
  return createModelStreamDiagnostics(requestId, {
    contentType,
    providerRequestId:
      response.headers.get('x-request-id') ??
      response.headers.get('request-id') ??
      response.headers.get('openai-request-id') ??
      undefined,
  });
}

function incompleteStreamError(diagnostics: ModelStreamDiagnostics) {
  diagnostics.protocolOutcome = 'missing_terminal';
  diagnostics.sawProtocolTerminal = false;
  return createStructuredModelError({
    code: MODEL_STREAM_INCOMPLETE_CODE,
    message: 'Model stream ended before a protocol-level terminal event was received.',
    source: 'protocol',
    retryable: true,
    diagnostics: snapshotModelStreamDiagnostics(diagnostics),
  });
}

function malformedToolCallError(
  diagnostics: ModelStreamDiagnostics,
  modelOutput: ReturnType<typeof createAggregatedModelOutput>,
) {
  const details = malformedToolCallDetails(modelOutput);
  const assemblyConflict = isToolCallAssemblyConflictDiagnostics(details);
  diagnostics.protocolOutcome = 'malformed_tool_json';
  return createStructuredModelError({
    code: assemblyConflict
      ? MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE
      : MODEL_MALFORMED_TOOL_CALL_CODE,
    message: assemblyConflict
      ? 'Model returned conflicting streamed tool-call fragments.'
      : 'Model returned a malformed tool call JSON payload.',
    source: 'protocol',
    retryable: true,
    diagnostics: snapshotModelStreamDiagnostics(diagnostics),
    details: details
      ? {
          ...details,
          primaryErrorCode: assemblyConflict
            ? MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE
            : MODEL_MALFORMED_TOOL_CALL_CODE,
        }
      : undefined,
  });
}

function normalizeStreamingError(
  error: unknown,
  diagnostics: ModelStreamDiagnostics | undefined,
  controller: AbortController,
  requestSignal: AbortSignal | undefined,
) {
  if (isStructuredModelError(error)) return error;
  const state = diagnostics ?? createModelStreamDiagnostics('unknown');
  if (controller.signal.aborted) {
    state.transportEnd = requestSignal?.aborted ? 'client_abort' : 'server_abort';
    state.protocolOutcome = 'aborted';
    return createStructuredModelError({
      code: requestSignal?.aborted ? 'MODEL_REQUEST_ABORTED' : 'MODEL_REQUEST_TIMEOUT',
      message: requestSignal?.aborted
        ? 'Model request was cancelled by the client.'
        : 'Model request timed out or was aborted.',
      source: 'transport',
      retryable: !requestSignal?.aborted,
      diagnostics: snapshotModelStreamDiagnostics(state),
      cause: error,
    });
  }
  state.transportEnd = 'network_error';
  return createStructuredModelError({
    code: 'MODEL_STREAM_NETWORK_ERROR',
    message: error instanceof Error ? error.message : String(error),
    source: 'transport',
    retryable: true,
    diagnostics: snapshotModelStreamDiagnostics(state),
    cause: error,
  });
}
