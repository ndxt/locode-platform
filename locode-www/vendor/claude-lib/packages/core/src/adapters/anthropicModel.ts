import type {
  ModelAdapter,
  ModelContextMessageSource,
  ModelRequest,
  ModelStreamEvent,
  WebSearchSource,
} from './types.js';
import { runtimeMessageContextSource } from './contextSource.js';
import { collectImmediateToolResults } from './toolResultGroups.js';
import type { RuntimeContentBlock, RuntimeMessage } from '../protocol/events.js';
import type { RuntimeToolSchema } from '../protocol/tools.js';
import { isRawToolInput } from '../tools/toolInputAdmission.js';
import { debug, normalizeError, type ModelDebugOptions } from './modelDebug.js';
import { createModelRequestHeaders } from './modelHeaders.js';
import {
  MODEL_STREAM_INCOMPLETE_CODE,
  MODEL_MALFORMED_TOOL_CALL_CODE,
  MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE,
  MODEL_STREAM_PARSE_ERROR_CODE,
  createModelStreamDiagnostics,
  createStructuredModelError,
  isStructuredModelError,
  isToolCallAssemblyConflictDiagnostics,
  protocolOutcomeForStopReason,
  snapshotModelStreamDiagnostics,
  type ModelStreamDiagnostics,
} from './modelErrors.js';
import { createAgentTraceContext, emitAgentTrace, toAgentTraceError } from '../protocol/trace.js';
import {
  addModelOutputToolCall,
  createAggregatedModelOutput,
  formatAggregatedModelOutput,
  hasMalformedToolCallArguments,
  malformedToolCallDetails,
  parseModelStream,
  shouldEmitThinking,
  summarizeToolCallAssembly,
} from './modelStreamParser.js';
import { appendWebSearchSystemPrompt, type ModelNativeWebSearchOptions } from './modelWebSearch.js';
import {
  abortableDelay,
  retryDelayFromHeaders,
  retryLimitDimension,
  type ModelAdmissionController,
  type ModelAdmissionLease,
  type ModelAdmissionPoolDescriptor,
  type ModelAdmissionPriority,
  type ModelAdmissionReleaseOutcome,
  type ModelAdmissionRequest,
} from './modelRetry.js';

export interface AnthropicCompatibleModelAdapterOptions extends ModelDebugOptions {
  provider?: string;
  baseURL?: string;
  apiKey?: string;
  model: string;
  temperature?: number;
  topP?: number;
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxTokens?: number;
  toolChoice?: unknown;
  maxRetries?: number;
  retryBaseDelayMs?: number;
  retryMaxDelayMs?: number;
  retryStatusCodes?: number[];
  admission?: ModelAdmissionController;
  fallbackModel?: string;
  anthropicVersion?: string;
  anthropicBeta?: string | string[];
  webSearch?: ModelNativeWebSearchOptions;
}

type AnthropicContentBlockState = {
  index: number;
  type?: string;
  id?: string;
  name?: string;
  inputText: string;
};

type AnthropicWebSearchState = {
  webSearchId: string;
  provider?: string;
  started: boolean;
  ended: boolean;
  query?: string;
  sources: WebSearchSource[];
};

type AnthropicStreamState = {
  contentBlocks: Map<number, AnthropicContentBlockState>;
  webSearches: Map<string, AnthropicWebSearchState>;
  stopReason?: string | null;
  usage?: unknown;
};

type AnthropicStreamChunk = Record<string, unknown> & {
  type?: unknown;
  index?: unknown;
  message?: Record<string, unknown>;
  content_block?: Record<string, unknown>;
  delta?: Record<string, unknown>;
  error?: Record<string, unknown>;
  usage?: unknown;
};

const DEFAULT_ANTHROPIC_BASE_URL = 'https://api.anthropic.com';
const DEFAULT_ANTHROPIC_VERSION = '2023-06-01';
const DEFAULT_ANTHROPIC_MAX_TOKENS = 8192;
const EFFORT_BETA_HEADER = 'effort-2025-11-24';

export function createAnthropicCompatibleModelAdapter(
  options: AnthropicCompatibleModelAdapterOptions,
): ModelAdapter {
  let requestCounter = 0;
  const resolveRequestHeaders = createModelRequestHeaders(options);

  return {
    contextProjection(request) {
      const messageSources: ModelContextMessageSource[] = [];
      const body = buildAnthropicRequestBody(
        options,
        request,
        request.model ?? options.model,
        messageSources,
      );
      return {
        system: body.system,
        messages: body.messages as unknown[],
        messageSources,
        tools: (body.tools as unknown[] | undefined) ?? [],
      };
    },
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
      const activeModel = request.model ?? options.model;
      const body = buildAnthropicRequestBody(options, request, activeModel);
      const url = anthropicMessagesUrl(options.baseURL);

      emitAgentTrace(options.trace, {
        source: 'core.model.anthropic',
        level: 'info',
        category: 'model',
        name: 'model.request.started',
        context: traceContext,
        data: {
          provider: options.provider ?? 'anthropic',
          model: activeModel,
          messageCount: request.messages.length,
          toolCount: request.tools.length,
        },
      });

      let diagnostics: ModelStreamDiagnostics | undefined;
      let releaseAdmission:
        | ((outcome?: Pick<ModelAdmissionReleaseOutcome, 'success' | 'aborted'>) => void)
        | undefined;
      let admissionSucceeded = false;
      try {
        debug(options, 'request', {
          requestId,
          url,
          model: activeModel,
          provider: options.provider,
          messageCount: request.messages.length,
          toolCount: request.tools.length,
          toolChoice: body.tool_choice,
          maxTokens: body.max_tokens,
          temperature: options.temperature,
          topP: options.topP,
        });
        debug(options, 'input', { requestId, url, body });
        const response = await fetchAnthropicResponse({
          options: { ...options, headers: resolveRequestHeaders(request) },
          url,
          body,
          signal: controller.signal,
          model: activeModel,
          request: { ...request, trace: traceContext },
          requestId,
        });
        if (response.type === 'error') {
          debug(options, 'output', {
            ...formatAggregatedModelOutput(modelOutput),
            error: normalizeError(response.error),
          });
          emitAgentTrace(options.trace, {
            source: 'core.model.anthropic',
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

        diagnostics = diagnosticsForAnthropicResponse(requestId, response.response);

        const state: AnthropicStreamState = {
          contentBlocks: new Map(),
          webSearches: new Map(),
        };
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
          modelOutput.chunks += 1;
          let json: AnthropicStreamChunk;
          try {
            json = JSON.parse(payload);
          } catch (cause) {
            diagnostics.malformedFrameCount += 1;
            diagnostics.transportEnd = 'parse_error';
            throw createStructuredModelError({
              code: MODEL_STREAM_PARSE_ERROR_CODE,
              message: 'Anthropic stream contained a malformed JSON frame.',
              source: 'protocol',
              retryable: true,
              diagnostics: snapshotModelStreamDiagnostics(diagnostics),
              cause,
            });
          }
          if (!sawFirstEvent) {
            sawFirstEvent = true;
            emitAgentTrace(options.trace, {
              source: 'core.model.anthropic',
              level: 'debug',
              category: 'model',
              name: 'model.stream.first_event',
              context: traceContext,
              durationMs: Math.max(0, Date.now() - startedAt),
            });
          }
          debug(options, 'chunk', summarizeAnthropicChunk(json));
          for (const event of anthropicModelEvents(
            json,
            state,
            modelOutput,
            options,
            request,
            diagnostics,
          )) {
            if (event.type === 'message_stop' || event.type === 'error') sawTerminal = true;
            if (event.type === 'message_stop') admissionSucceeded = true;
            if (event.type === 'error') terminalError = event.error;
            yield event;
          }
          if (sawTerminal) break;
        }
        if (!sawTerminal) {
          const error = incompleteAnthropicStreamError(diagnostics);
          emitAgentTrace(options.trace, {
            source: 'core.model.anthropic',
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
        emitAgentTrace(options.trace, {
          source: 'core.model.anthropic',
          level: terminalError ? 'error' : 'info',
          category: 'model',
          name: terminalError ? 'model.request.failed' : 'model.request.completed',
          context: traceContext,
          data: {
            stopReason: modelOutput.stopReason,
            diagnostics: snapshotModelStreamDiagnostics(diagnostics),
            toolAssembly: summarizeToolCallAssembly(modelOutput, modelOutput.stopReason),
          },
          durationMs: Math.max(0, Date.now() - startedAt),
          ...(terminalError ? { error: toAgentTraceError(terminalError) } : {}),
        });
        debug(options, 'output', formatAggregatedModelOutput(modelOutput));
      } catch (error) {
        const structured = normalizeAnthropicStreamingError(
          error,
          diagnostics,
          controller,
          request.signal,
        );
        debug(options, 'output', {
          ...formatAggregatedModelOutput(modelOutput),
          error: normalizeError(structured),
        });
        emitAgentTrace(options.trace, {
          source: 'core.model.anthropic',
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

export function buildAnthropicRequestBody(
  options: AnthropicCompatibleModelAdapterOptions,
  request: ModelRequest,
  model: string,
  messageSources?: ModelContextMessageSource[],
): Record<string, unknown> {
  const webSearchTools = anthropicWebSearchTools(options.webSearch);
  const tools = [...webSearchTools, ...request.tools.map(toAnthropicTool)];
  const maxTokens = options.maxTokens ?? DEFAULT_ANTHROPIC_MAX_TOKENS;
  const glmCodingControls = supportsGlmCodingAnthropicControls(options, model);
  const thinking = glmCodingControls
    ? glmCodingThinkingConfig(request)
    : anthropicThinkingConfig(request, model, maxTokens);
  const effort = glmCodingControls
    ? glmCodingEffortConfig(request)
    : anthropicEffortConfig(request, model);
  return {
    model,
    stream: true,
    system: appendWebSearchSystemPrompt(
      request.system,
      webSearchTools.length > 0 ? { mode: 'responses_web_search' } : undefined,
    ),
    messages: toAnthropicMessages(request.messages, messageSources),
    max_tokens: maxTokens,
    ...(thinking ? { thinking } : {}),
    ...(effort ? { output_config: { effort } } : {}),
    ...(tools.length > 0 ? { tools } : {}),
    ...(tools.length > 0
      ? { tool_choice: toAnthropicToolChoice(request.toolChoice ?? options.toolChoice) }
      : {}),
    ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
    ...(options.topP !== undefined ? { top_p: options.topP } : {}),
  };
}

export function toAnthropicMessages(
  messages: RuntimeMessage[],
  messageSources?: ModelContextMessageSource[],
): unknown[] {
  const out: unknown[] = [];

  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index];
    if (message.role === 'assistant') {
      const allToolCalls = (message.toolCalls ?? []).filter((call) => call.id && call.name);
      const ignoredToolCallIds = new Set(
        allToolCalls.filter((call) => isRawToolInput(call.input)).map((call) => call.id),
      );
      const toolCalls = allToolCalls.filter((call) => !ignoredToolCallIds.has(call.id));
      const hasText = typeof message.content === 'string' && message.content.length > 0;
      const toolResultGroup =
        toolCalls.length > 0
          ? collectImmediateToolResults(
              messages,
              index,
              toolCalls.map((call) => call.id),
              ignoredToolCallIds,
            )
          : undefined;
      const content: unknown[] = [];
      if (hasText) content.push({ type: 'text', text: message.content });
      if (toolCalls.length > 0 && !toolResultGroup?.complete) {
        content.push({
          type: 'text',
          text:
            'Historical tool-call group has no complete contiguous observed result set. ' +
            'Outcome unknown/unobserved; do not replay these calls. ' +
            JSON.stringify(toolCalls.map((call) => ({ id: call.id, name: call.name }))),
        });
      }
      if (toolResultGroup?.complete) {
        for (const call of toolCalls) {
          content.push({
            type: 'tool_use',
            id: call.id,
            name: call.name,
            input: call.input ?? {},
          });
        }
      }
      if (content.length > 0) {
        out.push({ role: 'assistant', content });
        messageSources?.push({ source: runtimeMessageContextSource(message) });
      }
      if (toolResultGroup?.complete) {
        out.push({
          role: 'user',
          content: toolResultGroup.messages.map((toolMessage) => ({
            type: 'tool_result',
            tool_use_id: toolMessage.toolCallId,
            content: toolMessage.content,
          })),
        });
        messageSources?.push({
          source: 'unattributed',
          contentSources: toolResultGroup.messages.map(runtimeMessageContextSource),
        });
        index = toolResultGroup.endIndex;
      }
      continue;
    }

    if (message.role === 'tool') continue;

    out.push({
      role: message.role,
      content: message.contentBlocks?.length
        ? message.contentBlocks.map(toAnthropicContentBlock)
        : [{ type: 'text', text: message.content }],
    });
    messageSources?.push({ source: runtimeMessageContextSource(message) });
  }

  return out;
}

function toAnthropicContentBlock(block: RuntimeContentBlock): unknown {
  if (block.type === 'text') return { type: 'text', text: block.text };
  if (block.data) {
    return {
      type: 'image',
      source: {
        type: 'base64',
        media_type: block.mimeType ?? 'image/png',
        data: block.data,
      },
    };
  }
  return {
    type: 'image',
    source: {
      type: 'url',
      url: block.uri,
    },
  };
}

function toAnthropicTool(tool: RuntimeToolSchema): unknown {
  return {
    name: tool.name,
    description: tool.description,
    input_schema: tool.inputSchema,
  };
}

function toAnthropicToolChoice(value: unknown): unknown {
  if (value === 'required') return { type: 'any' };
  if (value === 'auto' || value === undefined || value === null) return { type: 'auto' };
  return value;
}

function supportsGlmCodingAnthropicControls(
  options: AnthropicCompatibleModelAdapterOptions,
  model: string,
): boolean {
  const provider = options.provider?.toLowerCase();
  return (provider === 'zhipu' || provider === 'zai') && normalizeModelName(model) === 'glm-5-3';
}

function glmCodingThinkingConfig(request: ModelRequest): Record<string, unknown> | undefined {
  const thinking = request.thinking;
  if (!thinking) return undefined;
  if (thinking.enabled === false || thinking.type === 'disabled' || thinking.mode === 'none') {
    return { type: 'disabled' };
  }
  if (
    thinking.enabled === true ||
    thinking.type !== undefined ||
    thinking.effort !== undefined ||
    thinking.budgetTokens !== undefined
  ) {
    return { type: 'enabled' };
  }
  return undefined;
}

function glmCodingEffortConfig(request: ModelRequest): string | undefined {
  const thinking = request.thinking;
  if (thinking?.enabled === false || thinking?.type === 'disabled' || thinking?.mode === 'none') {
    return undefined;
  }
  return thinking?.effort;
}

function anthropicThinkingConfig(
  request: ModelRequest,
  model: string,
  maxTokens: number,
): Record<string, unknown> | undefined {
  const options = request.thinking;
  if (!options) return undefined;
  if (options.enabled === false || options.type === 'disabled') return undefined;
  if (!modelSupportsAnthropicThinking(model)) return undefined;

  if (options.type === 'adaptive') {
    return modelSupportsAnthropicAdaptiveThinking(model) ? { type: 'adaptive' } : undefined;
  }

  if (options.type === 'enabled' || options.budgetTokens !== undefined) {
    const budgetTokens = clampThinkingBudget(options.budgetTokens ?? maxTokens - 1, maxTokens);
    return budgetTokens > 0 ? { type: 'enabled', budget_tokens: budgetTokens } : undefined;
  }

  if (options.enabled === true) {
    if (modelSupportsAnthropicAdaptiveThinking(model)) return { type: 'adaptive' };
    const budgetTokens = clampThinkingBudget(maxTokens - 1, maxTokens);
    return budgetTokens > 0 ? { type: 'enabled', budget_tokens: budgetTokens } : undefined;
  }

  return undefined;
}

function anthropicEffortConfig(request: ModelRequest, model: string): string | undefined {
  const effort = request.thinking?.effort;
  if (!effort || request.thinking?.enabled === false || request.thinking?.type === 'disabled') {
    return undefined;
  }
  if (!modelSupportsAnthropicEffort(model)) return undefined;
  if (effort === 'max' && !modelSupportsAnthropicMaxEffort(model)) return 'high';
  return effort;
}

function clampThinkingBudget(value: number, maxTokens: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(Math.floor(value), maxTokens - 1));
}

function modelSupportsAnthropicThinking(model: string): boolean {
  const normalized = normalizeModelName(model);
  if (normalized.includes('claude-3-')) return false;
  return (
    normalized.includes('sonnet-4') ||
    normalized.includes('opus-4') ||
    normalized.includes('haiku-4-5')
  );
}

function modelSupportsAnthropicAdaptiveThinking(model: string): boolean {
  const normalized = normalizeModelName(model);
  return (
    normalized.includes('sonnet-4-6') ||
    normalized.includes('opus-4-6') ||
    normalized.includes('sonnet-4-7') ||
    normalized.includes('opus-4-7')
  );
}

function modelSupportsAnthropicEffort(model: string): boolean {
  const normalized = normalizeModelName(model);
  return (
    normalized.includes('sonnet-4-6') ||
    normalized.includes('opus-4-6') ||
    normalized.includes('sonnet-4-7') ||
    normalized.includes('opus-4-7')
  );
}

function modelSupportsAnthropicMaxEffort(model: string): boolean {
  const normalized = normalizeModelName(model);
  return normalized.includes('opus-4-6') || normalized.includes('opus-4-7');
}

function normalizeModelName(model: string): string {
  return model.toLowerCase().replace(/[_.]/g, '-');
}

function anthropicWebSearchTools(options: ModelNativeWebSearchOptions | undefined): unknown[] {
  if (!options || options.enabled === false) return [];
  if (options.enabled !== true && !options.mode) return [];
  if (options.mode && options.mode !== 'auto') return [];
  const searchOptions = options.searchOptions ?? {};
  return [
    {
      type: 'web_search_20250305',
      name: 'web_search',
      ...normalizeAnthropicWebSearchOptions(searchOptions),
    },
  ];
}

function normalizeAnthropicWebSearchOptions(
  options: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  copyOption(out, options, 'max_uses', 'maxUses');
  copyOption(out, options, 'allowed_domains', 'allowedDomains');
  copyOption(out, options, 'blocked_domains', 'blockedDomains');
  copyOption(out, options, 'user_location', 'userLocation');
  return out;
}

function copyOption(
  out: Record<string, unknown>,
  options: Record<string, unknown>,
  snakeKey: string,
  camelKey: string,
): void {
  if (options[snakeKey] !== undefined) out[snakeKey] = options[snakeKey];
  else if (options[camelKey] !== undefined) out[snakeKey] = options[camelKey];
}

function anthropicModelEvents(
  json: AnthropicStreamChunk,
  state: AnthropicStreamState,
  modelOutput: ReturnType<typeof createAggregatedModelOutput>,
  options: AnthropicCompatibleModelAdapterOptions,
  request: ModelRequest,
  diagnostics: ModelStreamDiagnostics,
): ModelStreamEvent[] {
  const out: ModelStreamEvent[] = [];
  const type = stringValue(json?.type);

  if (type === 'message_start') {
    const messageId = stringValue(json?.message?.id) ?? `msg_${cryptoRandom()}`;
    modelOutput.messageId = messageId;
    const usage = json?.message?.usage;
    if (usage !== undefined && usage !== null) {
      state.usage = usage;
      modelOutput.usage = usage;
    }
    out.push({ type: 'message_start', messageId, raw: json });
    return out;
  }

  if (type === 'content_block_start') {
    const index = typeof json?.index === 'number' ? json.index : state.contentBlocks.size;
    const block = objectValue(json?.content_block);
    const blockType = stringValue(block?.type);
    const blockState: AnthropicContentBlockState = {
      index,
      type: blockType,
      id: stringValue(block?.id) ?? stringValue(block?.tool_use_id),
      name: stringValue(block?.name),
      inputText: isEmptyObject(block?.input) ? '' : serializePartialInput(block?.input),
    };
    state.contentBlocks.set(index, blockState);

    if (blockType === 'tool_use') {
      addModelOutputToolCall(modelOutput, {
        index,
        id: blockState.id,
        name: blockState.name,
        inputDelta: blockState.inputText,
        inputMode: 'snapshot',
        source: 'message',
      });
      out.push({
        type: 'tool_use_delta',
        index,
        toolUseId: blockState.id,
        name: blockState.name,
        inputDelta: blockState.inputText,
        inputMode: 'snapshot',
        source: 'message',
        raw: json,
      });
    }

    if (blockType === 'server_tool_use' && blockState.name === 'web_search') {
      const webSearchState = upsertAnthropicWebSearch(
        state,
        blockState.id ?? `websearch_${index}`,
        {
          provider: options.provider,
          query: extractQuery(block?.input),
        },
      );
      emitWebSearchStart(out, webSearchState, json);
    }

    if (blockType === 'web_search_tool_result') {
      const webSearchState = upsertAnthropicWebSearch(
        state,
        stringValue(block?.tool_use_id) ?? stringValue(block?.id) ?? `websearch_${index}`,
        {
          provider: options.provider,
          sources: extractAnthropicWebSearchSources(block),
        },
      );
      emitWebSearchStart(out, webSearchState, json);
      emitWebSearchProgress(out, webSearchState, json);
      emitWebSearchEnd(out, webSearchState, json);
    }
    return out;
  }

  if (type === 'content_block_delta') {
    const index = typeof json?.index === 'number' ? json.index : 0;
    const blockState = state.contentBlocks.get(index);
    const delta = objectValue(json?.delta);
    const deltaType = stringValue(delta?.type);

    if (deltaType === 'text_delta' && typeof delta?.text === 'string') {
      modelOutput.text += delta.text;
      out.push({ type: 'text_delta', text: delta.text, raw: json });
    }
    if (deltaType === 'thinking_delta' && typeof delta?.thinking === 'string') {
      modelOutput.reasoning += delta.thinking;
      if (shouldEmitThinking(request.thinking)) {
        out.push({ type: 'thinking_delta', text: delta.thinking, raw: json });
      }
    }
    if (deltaType === 'input_json_delta' && typeof delta?.partial_json === 'string') {
      if (blockState?.type === 'tool_use') {
        blockState.inputText += delta.partial_json;
        addModelOutputToolCall(modelOutput, {
          index,
          id: blockState.id,
          name: blockState.name,
          inputDelta: delta.partial_json,
          inputMode: 'append',
          source: 'delta',
        });
        out.push({
          type: 'tool_use_delta',
          index,
          toolUseId: blockState.id,
          name: blockState.name,
          inputDelta: delta.partial_json,
          inputMode: 'append',
          source: 'delta',
          raw: json,
        });
      }
      if (blockState?.type === 'server_tool_use' && blockState.name === 'web_search') {
        blockState.inputText += delta.partial_json;
        const parsed = parseJsonObject(blockState.inputText);
        const query = extractQuery(parsed);
        if (query) {
          const webSearchState = upsertAnthropicWebSearch(
            state,
            blockState.id ?? `websearch_${index}`,
            { query },
          );
          emitWebSearchStart(out, webSearchState, json);
        }
      }
    }

    const sources = extractAnthropicWebSearchSources(json);
    if (sources.length > 0) {
      const webSearchState = firstOrCreateAnthropicWebSearch(state, options.provider);
      mergeSources(webSearchState, sources);
      emitWebSearchStart(out, webSearchState, json);
      emitWebSearchProgress(out, webSearchState, json);
    }
    return out;
  }

  if (type === 'content_block_stop') {
    const index = typeof json?.index === 'number' ? json.index : 0;
    const blockState = state.contentBlocks.get(index);
    if (blockState?.type === 'web_search_tool_result') {
      const webSearchState = firstOrCreateAnthropicWebSearch(state, options.provider);
      emitWebSearchEnd(out, webSearchState, json);
    }
    return out;
  }

  if (type === 'message_delta') {
    state.stopReason = stringValue(json?.delta?.stop_reason) ?? state.stopReason;
    state.usage = json?.usage ?? state.usage;
    modelOutput.stopReason = state.stopReason;
    if (state.usage !== undefined && state.usage !== null) modelOutput.usage = state.usage;
    return out;
  }

  if (type === 'message_stop') {
    modelOutput.stopReason = state.stopReason ?? modelOutput.stopReason;
    modelOutput.usage = state.usage ?? modelOutput.usage;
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
      const details = malformedToolCallDetails(modelOutput);
      const assemblyConflict = isToolCallAssemblyConflictDiagnostics(details);
      diagnostics.protocolOutcome = 'malformed_tool_json';
      const error = createStructuredModelError({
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
    return out;
  }

  if (type === 'error') {
    diagnostics.transportEnd = 'terminal';
    diagnostics.protocolOutcome = 'provider_failed';
    diagnostics.sawProtocolTerminal = true;
    const error = anthropicStreamError(json, diagnostics);
    out.push({ type: 'error', error, diagnostics: error.diagnostics, raw: json });
  }

  return out;
}

async function fetchAnthropicResponse(input: {
  options: AnthropicCompatibleModelAdapterOptions;
  url: string;
  body: Record<string, unknown>;
  signal: AbortSignal;
  model: string;
  request: ModelRequest;
  requestId: string;
}): Promise<
  | {
      type: 'ok';
      response: Response;
      releaseAdmission(outcome?: Pick<ModelAdmissionReleaseOutcome, 'success' | 'aborted'>): void;
    }
  | { type: 'error'; error: Error }
> {
  const maxRetries = Math.max(0, input.options.maxRetries ?? 0);
  const retryStatusCodes = new Set(
    input.options.retryStatusCodes ?? [429, 500, 502, 503, 504, 529],
  );
  let model = input.model;
  let usingFallback = false;
  let attempt = 0;

  while (true) {
    const attemptStartedAt = Date.now();
    const traceContext = createAgentTraceContext({
      ...input.request.trace,
      modelRequestId: input.requestId,
      spanId: `span_${input.requestId}_attempt_${attempt}`,
      parentSpanId: input.request.trace?.spanId,
    });
    const body = { ...input.body, model };
    const pool = anthropicAdmissionPool(input.options, model);
    const admissionRequest = createAdmissionRequest(
      input.request,
      input.requestId,
      pool,
      attempt,
      input.signal,
    );
    let lease: ModelAdmissionLease | undefined;
    emitAgentTrace(input.options.trace, {
      source: 'core.model.upstream',
      level: 'debug',
      category: 'model',
      name: 'model.upstream.attempt.started',
      context: traceContext,
      data: { attempt, model, profile: 'anthropic' },
    });
    try {
      if (input.options.admission) {
        emitSchedulerTrace(input.options, traceContext, 'model.scheduler.queued', 'debug', {
          attempt,
          priority: admissionRequest.priority,
        });
        lease = await input.options.admission.acquire(admissionRequest);
        emitSchedulerTrace(input.options, traceContext, 'model.scheduler.admitted', 'debug', {
          attempt,
          priority: admissionRequest.priority,
          poolId: lease.poolId,
          endpointKind: lease.endpointKind,
          queueWaitMs: lease.queueWaitMs,
          active: lease.active,
          limit: lease.limit,
        });
      }
      const response = await fetch(input.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'anthropic-version': input.options.anthropicVersion ?? DEFAULT_ANTHROPIC_VERSION,
          ...anthropicBetaHeader(input.options, input.request, model),
          ...(input.options.apiKey ? { 'x-api-key': input.options.apiKey } : {}),
          ...input.options.headers,
        },
        body: JSON.stringify(body),
        signal: input.signal,
      });
      if (response.ok && response.body) {
        emitAgentTrace(input.options.trace, {
          source: 'core.model.upstream',
          level: 'debug',
          category: 'model',
          name: 'model.upstream.attempt.completed',
          context: traceContext,
          durationMs: Math.max(0, Date.now() - attemptStartedAt),
          data: {
            attempt,
            model,
            status: response.status,
            providerRequestId:
              response.headers.get('request-id') ??
              response.headers.get('x-request-id') ??
              undefined,
          },
        });
        const releaseAdmission = once(
          (outcome?: Pick<ModelAdmissionReleaseOutcome, 'success' | 'aborted'>) => {
            lease?.release({
              success: outcome?.success ?? true,
              status: response.status,
              headers: response.headers,
              aborted: outcome?.aborted,
            });
            emitSchedulerTrace(input.options, traceContext, 'model.scheduler.released', 'debug', {
              attempt,
              poolId: lease?.poolId,
              status: response.status,
              success: outcome?.success ?? true,
              aborted: outcome?.aborted,
            });
          },
        );
        return { type: 'ok', response, releaseAdmission };
      }

      const text = await response.text().catch(() => '');
      lease?.release({ success: false, status: response.status, headers: response.headers });
      lease = undefined;
      if (attempt < maxRetries && retryStatusCodes.has(response.status)) {
        emitAgentTrace(input.options.trace, {
          source: 'core.model.upstream',
          level: 'warn',
          category: 'model',
          name: 'model.upstream.attempt.retrying',
          context: traceContext,
          data: { attempt, model, status: response.status },
        });
        const retryError = await delayForRetry({
          options: input.options,
          request: input.request,
          requestId: input.requestId,
          admissionRequest,
          attempt,
          status: response.status,
          headers: response.headers,
          signal: input.signal,
          traceContext,
        });
        if (retryError) return { type: 'error', error: retryError };
        attempt += 1;
        continue;
      }
      if (input.options.fallbackModel && !usingFallback) {
        emitAgentTrace(input.options.trace, {
          source: 'core.model.upstream',
          level: 'warn',
          category: 'model',
          name: 'model.upstream.fallback.selected',
          context: traceContext,
          data: { fromModel: model, toModel: input.options.fallbackModel },
        });
        usingFallback = true;
        model = input.options.fallbackModel;
        attempt = 0;
        continue;
      }
      const structured = modelRequestError(input.requestId, response.status, text);
      emitAgentTrace(input.options.trace, {
        source: 'core.model.upstream',
        level: 'error',
        category: 'model',
        name: 'model.upstream.attempt.failed',
        context: traceContext,
        durationMs: Math.max(0, Date.now() - attemptStartedAt),
        data: { attempt, model, status: response.status },
        error: toAgentTraceError(structured),
      });
      return { type: 'error', error: structured };
    } catch (error) {
      lease?.release({ success: false, aborted: input.signal.aborted });
      lease = undefined;
      if (isAdmissionError(error)) {
        const structured = admissionOrAbortError(
          input.requestId,
          error,
          input.signal,
          input.request.signal,
        );
        emitSchedulerTrace(
          input.options,
          traceContext,
          'model.scheduler.failed',
          'warn',
          {
            attempt,
          },
          structured,
        );
        return { type: 'error', error: structured };
      }
      if (input.signal.aborted) {
        const structured = anthropicTransportError(
          input.requestId,
          error,
          input.request.signal?.aborted ? 'client_abort' : 'server_abort',
        );
        emitAgentTrace(input.options.trace, {
          source: 'core.model.upstream',
          level: input.request.signal?.aborted ? 'warn' : 'error',
          category: 'model',
          name: 'model.upstream.attempt.failed',
          context: traceContext,
          durationMs: Math.max(0, Date.now() - attemptStartedAt),
          data: { attempt, model },
          error: toAgentTraceError(structured),
        });
        return {
          type: 'error',
          error: structured,
        };
      }
      if (
        input.request.networkRetryPolicy !== 'continuous-5-10-20' &&
        attempt < maxRetries &&
        isRetryableNetworkError(error)
      ) {
        const retryError = await delayForRetry({
          options: input.options,
          request: input.request,
          requestId: input.requestId,
          admissionRequest,
          attempt,
          signal: input.signal,
          traceContext,
        });
        if (retryError) return { type: 'error', error: retryError };
        attempt += 1;
        continue;
      }
      if (
        input.request.networkRetryPolicy !== 'continuous-5-10-20' &&
        input.options.fallbackModel &&
        !usingFallback
      ) {
        usingFallback = true;
        model = input.options.fallbackModel;
        attempt = 0;
        continue;
      }
      const structured = anthropicTransportError(input.requestId, error, 'network_error');
      emitAgentTrace(input.options.trace, {
        source: 'core.model.upstream',
        level: 'error',
        category: 'model',
        name: 'model.upstream.attempt.failed',
        context: traceContext,
        durationMs: Math.max(0, Date.now() - attemptStartedAt),
        data: { attempt, model },
        error: toAgentTraceError(structured),
      });
      return { type: 'error', error: structured };
    }
  }
}

function anthropicMessagesUrl(baseURL = DEFAULT_ANTHROPIC_BASE_URL): string {
  const normalized = baseURL.replace(/\/$/, '');
  if (normalized.endsWith('/messages')) return normalized;
  if (normalized.endsWith('/v1')) return `${normalized}/messages`;
  return `${normalized}/v1/messages`;
}

function anthropicBetaHeader(
  options: AnthropicCompatibleModelAdapterOptions,
  request: ModelRequest,
  model: string,
): Record<string, string> {
  const values = betaHeaderValues(options.anthropicBeta);
  if (anthropicEffortConfig(request, model)) values.push(EFFORT_BETA_HEADER);
  const unique = [...new Set(values.map((value) => value.trim()).filter(Boolean))];
  return unique.length > 0 ? { 'anthropic-beta': unique.join(',') } : {};
}

function betaHeaderValues(value: string | string[] | undefined): string[] {
  if (!value) return [];
  return Array.isArray(value) ? value : value.split(',');
}

function modelRequestError(requestId: string, status: number, body: string): Error {
  const normalized = body.toLowerCase();
  const code =
    normalized.includes('prompt') &&
    (normalized.includes('too long') || normalized.includes('maximum context'))
      ? 'prompt_too_long'
      : `http_${status}`;
  return createStructuredModelError({
    code,
    message: `Model request failed (${code}): HTTP ${status}.`,
    source: 'provider',
    retryable: status === 429 || status >= 500,
    diagnostics: createModelStreamDiagnostics(requestId, {
      transportEnd: 'http_error',
      protocolOutcome: 'provider_failed',
    }),
    details: { status, body },
  });
}

function anthropicTransportError(
  requestId: string,
  cause: unknown,
  transportEnd: 'client_abort' | 'server_abort' | 'network_error',
): Error {
  return createStructuredModelError({
    code:
      transportEnd === 'client_abort'
        ? 'MODEL_REQUEST_ABORTED'
        : transportEnd === 'server_abort'
          ? 'MODEL_REQUEST_TIMEOUT'
          : 'MODEL_NETWORK_ERROR',
    message: cause instanceof Error ? cause.message : String(cause),
    source: 'transport',
    retryable: transportEnd !== 'client_abort',
    diagnostics: createModelStreamDiagnostics(requestId, {
      transportEnd,
      protocolOutcome: transportEnd === 'network_error' ? 'unknown' : 'aborted',
    }),
    cause,
  });
}

function isRetryableNetworkError(error: unknown): boolean {
  if (!(error instanceof Error)) return true;
  return error.name !== 'AbortError';
}

async function delayForRetry(input: {
  options: AnthropicCompatibleModelAdapterOptions;
  request: ModelRequest;
  requestId: string;
  admissionRequest: ModelAdmissionRequest;
  attempt: number;
  status?: number;
  headers?: Headers;
  signal: AbortSignal;
  traceContext: ReturnType<typeof createAgentTraceContext>;
}): Promise<Error | undefined> {
  try {
    const baseDelayMs = Math.max(0, input.options.retryBaseDelayMs ?? 500);
    const maxDelayMs = Math.max(baseDelayMs, input.options.retryMaxDelayMs ?? 8000);
    const retryAfterMs = retryDelayFromHeaders(input.headers);
    const dimension = retryLimitDimension(input.headers);
    emitSchedulerTrace(
      input.options,
      input.traceContext,
      input.status === 429 || input.status === 503 || input.status === 529
        ? 'model.scheduler.rate_limited'
        : 'model.scheduler.backing_off',
      'warn',
      {
        attempt: input.attempt,
        status: input.status,
        retryAfterMs,
        retryAt:
          retryAfterMs === undefined
            ? undefined
            : new Date(Date.now() + retryAfterMs).toISOString(),
        dimension,
      },
    );
    if (input.options.admission) {
      const result = await input.options.admission.waitForRetry({
        ...input.admissionRequest,
        status: input.status,
        headers: input.headers,
        baseDelayMs,
        maxDelayMs,
      });
      emitSchedulerTrace(input.options, input.traceContext, 'model.scheduler.retrying', 'warn', {
        attempt: input.attempt,
        status: input.status,
        delayMs: Math.round(result.delayMs),
        retryAfterMs: result.retryAfterMs,
        dimension: result.dimension,
        poolId: result.poolId,
        limit: result.limit,
        retryBudgetRemaining: result.retryBudgetRemaining,
        retryWaitRemainingMs: result.retryWaitRemainingMs,
      });
    } else {
      const jitterCap = Math.min(maxDelayMs, baseDelayMs * 2 ** input.attempt);
      await abortableDelay(Math.max(retryAfterMs ?? 0, Math.random() * jitterCap), input.signal);
    }
    return undefined;
  } catch (error) {
    return isAdmissionError(error)
      ? admissionOrAbortError(input.requestId, error, input.signal, input.request.signal)
      : anthropicTransportError(
          input.requestId,
          error,
          input.signal.aborted ? 'client_abort' : 'network_error',
        );
  }
}

function anthropicAdmissionPool(
  options: AnthropicCompatibleModelAdapterOptions,
  model: string,
): ModelAdmissionPoolDescriptor {
  return {
    provider: options.provider ?? 'anthropic',
    baseURL: options.baseURL ?? DEFAULT_ANTHROPIC_BASE_URL,
    credential:
      options.apiKey ??
      headerValue(options.headers, 'x-api-key') ??
      headerValue(options.headers, 'authorization'),
    organization: headerValue(options.headers, 'anthropic-organization-id'),
    modelFamily: model,
  };
}

function createAdmissionRequest(
  request: ModelRequest,
  requestId: string,
  pool: ModelAdmissionPoolDescriptor,
  attempt: number,
  signal: AbortSignal,
): ModelAdmissionRequest {
  return {
    pool,
    requestId,
    rootRunId: request.trace?.rootRunId ?? request.trace?.runId ?? requestId,
    priority: modelAdmissionPriority(request),
    attempt,
    signal,
  };
}

function modelAdmissionPriority(request: ModelRequest): ModelAdmissionPriority {
  const requested = request.metadata?.modelAdmissionPriority;
  if (requested === 'foreground' || requested === 'background') return requested;
  return request.trace?.parentRunId ||
    request.metadata?.subagent === true ||
    request.metadata?.isSubagent === true ||
    request.metadata?.agentRole === 'subagent'
    ? 'background'
    : 'foreground';
}

function emitSchedulerTrace(
  options: AnthropicCompatibleModelAdapterOptions,
  context: ReturnType<typeof createAgentTraceContext>,
  name: string,
  level: 'debug' | 'info' | 'warn' | 'error',
  data?: Record<string, unknown>,
  error?: unknown,
): void {
  emitAgentTrace(options.trace, {
    source: 'core.model.scheduler',
    level,
    category: 'scheduler',
    name,
    context,
    data,
    ...(error === undefined ? {} : { error: toAgentTraceError(error) }),
  });
}

function admissionOrAbortError(
  requestId: string,
  error: unknown,
  signal: AbortSignal,
  clientSignal: AbortSignal | undefined,
): Error {
  const record =
    error && typeof error === 'object'
      ? (error as { code?: unknown; message?: unknown; retryable?: unknown })
      : undefined;
  if (record?.code === 'AGENT_CANCELED' && signal.aborted && !clientSignal?.aborted) {
    return anthropicTransportError(requestId, error, 'server_abort');
  }
  const canceled = record?.code === 'AGENT_CANCELED';
  return createStructuredModelError({
    code: typeof record?.code === 'string' ? record.code : 'AGENT_MODEL_ADMISSION_FAILED',
    message: typeof record?.message === 'string' ? record.message : String(error),
    source: 'scheduler',
    retryable: typeof record?.retryable === 'boolean' ? record.retryable : false,
    diagnostics: createModelStreamDiagnostics(requestId, {
      transportEnd: canceled ? 'client_abort' : 'http_error',
      protocolOutcome: canceled ? 'aborted' : 'provider_failed',
    }),
    cause: error,
  });
}

function isAdmissionError(error: unknown): boolean {
  const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined;
  return typeof code === 'string' && code.startsWith('AGENT_');
}

function headerValue(
  headers: Record<string, string> | undefined,
  name: string,
): string | undefined {
  const normalized = name.toLowerCase();
  return Object.entries(headers ?? {}).find(([key]) => key.toLowerCase() === normalized)?.[1];
}

function once<Args extends unknown[]>(callback: (...args: Args) => void): (...args: Args) => void {
  let called = false;
  return (...args) => {
    if (called) return;
    called = true;
    callback(...args);
  };
}

function summarizeAnthropicChunk(json: AnthropicStreamChunk): Record<string, unknown> {
  return {
    id: json?.message?.id,
    type: json?.type,
    index: json?.index,
    blockType: json?.content_block?.type,
    deltaType: json?.delta?.type,
    stopReason: json?.delta?.stop_reason,
    usage: json?.usage ?? json?.message?.usage,
    raw: json,
  };
}

function upsertAnthropicWebSearch(
  state: AnthropicStreamState,
  id: string,
  update: {
    provider?: string;
    query?: string;
    sources?: WebSearchSource[];
  },
): AnthropicWebSearchState {
  const existing = state.webSearches.get(id) ?? {
    webSearchId: id,
    provider: update.provider,
    started: false,
    ended: false,
    sources: [],
  };
  if (update.provider) existing.provider = update.provider;
  if (update.query) existing.query = update.query;
  if (update.sources?.length) mergeSources(existing, update.sources);
  state.webSearches.set(id, existing);
  return existing;
}

function firstOrCreateAnthropicWebSearch(
  state: AnthropicStreamState,
  provider?: string,
): AnthropicWebSearchState {
  const first = state.webSearches.values().next().value as AnthropicWebSearchState | undefined;
  if (first) return first;
  return upsertAnthropicWebSearch(state, `websearch_${cryptoRandom()}`, { provider });
}

function emitWebSearchStart(
  out: ModelStreamEvent[],
  state: AnthropicWebSearchState,
  raw: unknown,
): void {
  if (state.started) return;
  state.started = true;
  out.push({
    type: 'web_search_start',
    webSearchId: state.webSearchId,
    query: state.query,
    provider: state.provider,
    raw,
  });
}

function emitWebSearchProgress(
  out: ModelStreamEvent[],
  state: AnthropicWebSearchState,
  raw: unknown,
): void {
  if (state.sources.length === 0) return;
  out.push({
    type: 'web_search_progress',
    webSearchId: state.webSearchId,
    query: state.query,
    resultCount: state.sources.length,
    sources: state.sources,
    raw,
  });
}

function emitWebSearchEnd(
  out: ModelStreamEvent[],
  state: AnthropicWebSearchState,
  raw: unknown,
): void {
  if (state.ended) return;
  state.ended = true;
  out.push({
    type: 'web_search_end',
    webSearchId: state.webSearchId,
    query: state.query,
    resultCount: state.sources.length,
    sources: state.sources,
    raw,
  });
}

function mergeSources(state: AnthropicWebSearchState, sources: WebSearchSource[]): void {
  const seen = new Set(state.sources.map((source) => source.url));
  for (const source of sources) {
    if (seen.has(source.url)) continue;
    seen.add(source.url);
    state.sources.push(source);
  }
}

function extractAnthropicWebSearchSources(value: unknown): WebSearchSource[] {
  const sources: WebSearchSource[] = [];
  const seen = new Set<string>();
  for (const candidate of anthropicSourceCandidates(value)) {
    const source = normalizeAnthropicSource(candidate);
    if (!source || seen.has(source.url)) continue;
    seen.add(source.url);
    sources.push(source);
  }
  return sources;
}

function anthropicSourceCandidates(value: unknown): unknown[] {
  const record = objectValue(value);
  if (!record) return [];
  const out: unknown[] = [];
  collectArray(out, record.content);
  collectArray(out, record.citations);
  const delta = objectValue(record.delta);
  if (delta?.citation !== undefined) out.push(delta.citation);
  collectArray(out, delta?.citations);
  collectArray(out, objectValue(record.content_block)?.content);
  collectArray(out, objectValue(record.content_block)?.citations);
  return out;
}

function normalizeAnthropicSource(value: unknown): WebSearchSource | undefined {
  const record = objectValue(value);
  if (!record) return undefined;
  const type = stringValue(record.type);
  if (
    type &&
    type !== 'web_search_result' &&
    type !== 'web_search_result_location' &&
    type !== 'citation'
  ) {
    return undefined;
  }
  const url = stringValue(record.url);
  if (!url) return undefined;
  return {
    url,
    title: stringValue(record.title),
    snippet:
      stringValue(record.cited_text) ?? stringValue(record.text) ?? stringValue(record.snippet),
  };
}

function collectArray(out: unknown[], value: unknown): void {
  if (Array.isArray(value)) out.push(...value);
}

function extractQuery(value: unknown): string | undefined {
  const record = objectValue(value);
  if (!record) return undefined;
  return (
    stringValue(record.query) ?? stringValue(record.search_query) ?? stringValue(record.searchQuery)
  );
}

function serializePartialInput(input: unknown): string {
  if (typeof input === 'string') return input;
  if (input === undefined || input === null) return '';
  return JSON.stringify(input);
}

function isEmptyObject(value: unknown): boolean {
  return Boolean(
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value as Record<string, unknown>).length === 0,
  );
}

function parseJsonObject(value: string): unknown {
  if (!value.trim()) return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function anthropicStreamError(json: AnthropicStreamChunk, diagnostics: ModelStreamDiagnostics) {
  const error = json?.error;
  const message =
    stringValue(error?.message) ?? stringValue(json?.message) ?? 'Anthropic stream error';
  return createStructuredModelError({
    code: stringValue(error?.type) ?? 'MODEL_PROVIDER_FAILED',
    message,
    source: 'provider',
    retryable: false,
    diagnostics: snapshotModelStreamDiagnostics(diagnostics),
  });
}

function cryptoRandom(): string {
  return Math.random().toString(36).slice(2);
}

function diagnosticsForAnthropicResponse(
  requestId: string,
  response: Response,
): ModelStreamDiagnostics {
  return createModelStreamDiagnostics(requestId, {
    contentType: response.headers.get('content-type') ?? undefined,
    providerRequestId:
      response.headers.get('request-id') ?? response.headers.get('x-request-id') ?? undefined,
  });
}

function incompleteAnthropicStreamError(diagnostics: ModelStreamDiagnostics) {
  diagnostics.protocolOutcome = 'missing_terminal';
  diagnostics.sawProtocolTerminal = false;
  return createStructuredModelError({
    code: MODEL_STREAM_INCOMPLETE_CODE,
    message: 'Anthropic stream ended before message_stop was received.',
    source: 'protocol',
    retryable: true,
    diagnostics: snapshotModelStreamDiagnostics(diagnostics),
  });
}

function normalizeAnthropicStreamingError(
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

function objectValue(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}
