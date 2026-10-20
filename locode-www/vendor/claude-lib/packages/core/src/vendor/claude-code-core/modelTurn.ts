import type { WebSearchSource } from '../../adapters/types.js';
import type { AgentStreamEvent, RuntimeMessage } from '../../protocol/events.js';
import type { RuntimeToolCall } from '../../protocol/tools.js';
import type { RuntimeContainer } from '../../runtime/RuntimeContainer.js';
import { randomUUID } from '../../runtime/ids.js';
import { projectResourceMessages } from '../../runtime/resourceProjection.js';
import { projectModelRecoveryMessages } from '../../runtime/modelRecoveryProjection.js';
import {
  analyzeContextUsage,
  shouldAutoCompact,
  shouldBlockContext,
} from '../../runtime/contextBudget.js';
import type { CompactSessionOptions } from '../../runtime/types.js';
import type { RuntimeTool } from '../../tools/types.js';
import {
  MODEL_TOOL_IDENTITY_MISSING_CODE,
  ToolInputAdmissionError,
  parseRuntimeToolInput,
} from '../../tools/toolInputAdmission.js';
import { buildSystemPrompt } from './systemPrompt.js';
import {
  MODEL_STREAM_INCOMPLETE_CODE,
  MODEL_PROVIDER_INCOMPLETE_CODE,
  isStructuredModelError,
  protocolOutcomeForStopReason,
  type ModelStreamDiagnostics,
} from '../../adapters/modelErrors.js';
import { ToolCallAccumulator, type AssembledToolCall } from '../../adapters/toolCallAccumulator.js';
import { emitAgentTrace, toAgentTraceError, type AgentTraceContext } from '../../protocol/trace.js';
import { assertNeverModelEvent, createMessageId } from './queryHelpers.js';
import type { CompactMeasurement } from './transcript.js';

type WebSearchAccumulator = {
  id: string;
  provider?: string;
  query?: string;
  resultCount?: number;
  sources: WebSearchSource[];
  started: boolean;
  ended: boolean;
};

export type TurnWebSearch = {
  id: string;
  provider?: string;
  query?: string;
  resultCount?: number;
  sources?: WebSearchSource[];
};

export type TurnResult = {
  createdAt: number;
  messageId: string;
  text: string;
  reasoning?: string;
  toolCalls: RuntimeToolCall[];
  webSearches?: TurnWebSearch[];
  stopReason?: string | null;
  usage?: unknown;
  diagnostics?: ModelStreamDiagnostics;
};

export type RunModelTurnOptions = {
  toolChoice?: unknown;
};

export async function* runModelTurn(input: {
  container: RuntimeContainer;
  tools: RuntimeTool[];
  messages: RuntimeMessage[];
  agentId?: string;
  parentToolUseId?: string;
  agentPrompt?: string;
  batchTargets?: ReadonlySet<string>;
  options?: RunModelTurnOptions;
  activeToolInputRecoveryGroupId?: string;
  trace?: AgentTraceContext;
  compactMessages(
    options: CompactSessionOptions,
    measurement?: CompactMeasurement,
  ): Promise<AgentStreamEvent>;
  persistTranscript(): Promise<void>;
  onRequestStarted?(): Promise<AgentStreamEvent[]>;
}): AsyncGenerator<AgentStreamEvent, TurnResult> {
  const { container, tools, messages, agentId, parentToolUseId, agentPrompt } = input;
  const createdAt = Date.now();
  const memory = await container.memoryLoader?.loadSystemPromptBlock();
  const appState = container.appState.get();
  const system = buildSystemPrompt({
    cwd: container.currentDirectory,
    tools,
    agents: container.agents,
    skills: container.skills,
    agentPrompt,
    memory,
    appState,
    batchTargets: input.batchTargets,
    planMode: container.planMode,
    subagents: container.subagents,
  });
  if (appState.planModeExitNotice) {
    container.appState.set((prev) => ({ ...prev, planModeExitNotice: undefined }));
  }
  const toolAccumulators = new ToolCallAccumulator();
  const lastStreamedWriteContents = new Map<number, string>();
  const webSearchAccumulators = new Map<string, WebSearchAccumulator>();
  let messageId = createMessageId('assistant');
  let text = '';
  let reasoning = '';
  let stopReason: string | null | undefined;
  let usage: unknown;
  let diagnostics: ModelStreamDiagnostics | undefined;
  const modelTools = tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
  }));
  const analyze = (candidateMessages: RuntimeMessage[], compacted?: boolean) =>
    analyzeContextUsage({
      adapter: container.adapters.model,
      context: container.context,
      compacted,
      request: {
        sessionId: container.sessionId,
        model: container.model,
        system,
        messages: projectResourceMessages(
          projectModelRecoveryMessages(candidateMessages, input.activeToolInputRecoveryGroupId),
        ),
        tools: modelTools,
        agentId,
        modelRequestId: input.trace?.modelRequestId,
      },
    });
  const measurement: CompactMeasurement = {
    measureInputTokens: async (candidateMessages) =>
      (await analyze(candidateMessages)).inputTokensEstimate,
  };
  const compactOptions: CompactSessionOptions = {
    reason: 'auto',
    ...container.context?.compact,
    targetInputTokens:
      container.context?.compact?.targetInputTokens ??
      (container.context?.maxInputTokens === undefined
        ? undefined
        : Math.floor(container.context.maxInputTokens * 0.6)),
  };
  let contextUsage = await analyze(messages);
  let compactionAttempted = false;
  if (shouldAutoCompact(contextUsage)) {
    compactionAttempted = true;
    if (input.trace) {
      emitAgentTrace(container.adapters.trace, {
        source: 'core.runtime',
        level: 'info',
        category: 'compaction',
        name: 'context.compaction.started',
        context: input.trace,
        data: { reason: 'auto', messageCount: messages.length },
      });
    }
    const compactEvent = await input.compactMessages(compactOptions, measurement);
    yield compactEvent;
    await input.persistTranscript();
    if (input.trace) {
      emitAgentTrace(container.adapters.trace, {
        source: 'core.runtime',
        level: 'info',
        category: 'compaction',
        name: 'context.compaction.completed',
        context: input.trace,
        data: {
          reason: 'auto',
          metadata: compactEvent.type === 'compact_boundary' ? compactEvent.metadata : undefined,
        },
      });
    }
    contextUsage = await analyze(messages, compactEventCompacted(compactEvent));
  }
  yield contextUsage;
  if (input.trace) {
    emitAgentTrace(container.adapters.trace, {
      source: 'core.runtime',
      level:
        contextUsage.status === 'blocked'
          ? 'error'
          : contextUsage.status === 'warning'
            ? 'warn'
            : 'debug',
      category: 'context',
      name: 'context.analyzed',
      context: input.trace,
      data: {
        status: contextUsage.status,
        inputTokensEstimate: contextUsage.inputTokensEstimate,
        breakdown: contextUsage.breakdown,
        sourceBreakdown: contextUsage.sourceBreakdown,
        toolResultBreakdown: contextUsage.toolResultBreakdown,
        estimateSource: contextUsage.estimateSource,
        maxInputTokens: contextUsage.maxInputTokens,
        compacted: contextUsage.compacted,
      },
    });
  }
  if (shouldBlockContext({ ...contextUsage, compacted: compactionAttempted })) {
    throw new Error(
      `Context budget exceeded: estimated ${contextUsage.inputTokensEstimate} input tokens, blockAt=${contextUsage.blockAt}.`,
    );
  }

  let promptTooLongRetried = false;
  let requestStarted = false;
  while (true) {
    try {
      for await (const event of container.adapters.model.stream({
        model: container.model,
        system,
        messages: projectResourceMessages(
          projectModelRecoveryMessages(messages, input.activeToolInputRecoveryGroupId),
        ),
        tools: modelTools,
        toolChoice: input.options?.toolChoice,
        thinking: container.thinking,
        signal: container.abortController.signal,
        metadata: {
          ...(container.metadata ?? {}),
          ...(input.trace
            ? {
                traceId: input.trace.traceId,
                runId: input.trace.runId,
                rootRunId: input.trace.rootRunId,
                subagent: Boolean(agentId),
                priority: agentId ? 'subagent' : 'foreground',
              }
            : {}),
        },
        trace: input.trace,
      })) {
        if (!requestStarted) {
          requestStarted = true;
          for (const status of (await input.onRequestStarted?.()) ?? []) yield status;
        }
        if (event.type === 'scheduler_status') {
          yield { ...event, agentId };
          continue;
        }
        if (event.type === 'message_start') {
          messageId = event.messageId;
          continue;
        }
        if (event.type === 'text_delta') {
          text += event.text;
          yield {
            type: 'assistant_text_delta',
            createdAt,
            messageId,
            text: event.text,
            agentId,
            parentToolUseId,
          };
          continue;
        }
        if (event.type === 'thinking_delta') {
          if (event.text) reasoning += event.text;
          yield {
            type: 'thinking_delta',
            messageId,
            text: event.text,
            redacted: event.redacted,
            agentId,
          };
          continue;
        }
        if (event.type === 'tool_use_delta') {
          const accumulator = toolAccumulators.add({
            ...(event.index === undefined ? {} : { index: event.index }),
            ...(event.toolUseId ? { id: event.toolUseId } : {}),
            ...(event.name ? { name: event.name } : {}),
            ...(event.inputDelta === undefined ? {} : { inputText: event.inputDelta }),
            inputMode:
              event.inputMode ??
              (event.source === 'message' || event.source === 'root' ? 'snapshot' : 'append'),
            source: event.source ?? 'legacy',
          });
          const streamEvent = await maybeCreateFileWriteStreamEvent({
            accumulator,
            lastStreamedWriteContents,
            container,
            agentId,
            complete: false,
          });
          if (streamEvent) yield streamEvent;
          continue;
        }
        if (event.type === 'web_search_start') {
          const accumulator = upsertWebSearch(webSearchAccumulators, event.webSearchId, {
            provider: event.provider,
            query: event.query,
          });
          if (!accumulator.started) {
            accumulator.started = true;
            yield {
              type: 'tool_use_start',
              toolUseId: accumulator.id,
              toolName: 'WebSearch',
              input: webSearchInput(accumulator),
              agentId,
            };
          }
          continue;
        }
        if (event.type === 'web_search_progress') {
          const accumulator = upsertWebSearch(webSearchAccumulators, event.webSearchId, {
            query: event.query,
            resultCount: event.resultCount,
            sources: event.sources,
          });
          if (!accumulator.started) {
            accumulator.started = true;
            yield {
              type: 'tool_use_start',
              toolUseId: accumulator.id,
              toolName: 'WebSearch',
              input: webSearchInput(accumulator),
              agentId,
            };
          }
          yield {
            type: 'tool_progress',
            toolUseId: accumulator.id,
            toolName: 'WebSearch',
            progress: webSearchProgress(accumulator),
            agentId,
          };
          if (accumulator.ended) {
            yield {
              type: 'tool_result',
              toolUseId: accumulator.id,
              toolName: 'WebSearch',
              result: webSearchResult(accumulator),
              agentId,
            };
          }
          continue;
        }
        if (event.type === 'web_search_end') {
          const accumulator = upsertWebSearch(webSearchAccumulators, event.webSearchId, {
            query: event.query,
            resultCount: event.resultCount,
            sources: event.sources,
          });
          if (!accumulator.started) {
            accumulator.started = true;
            yield {
              type: 'tool_use_start',
              toolUseId: accumulator.id,
              toolName: 'WebSearch',
              input: webSearchInput(accumulator),
              agentId,
            };
          }
          if (!accumulator.ended) {
            accumulator.ended = true;
            yield {
              type: 'tool_result',
              toolUseId: accumulator.id,
              toolName: 'WebSearch',
              result: webSearchResult(accumulator),
              agentId,
            };
          }
          continue;
        }
        if (event.type === 'message_stop') {
          stopReason = event.stopReason;
          usage = event.usage;
          if (event.reasoning !== undefined) reasoning = event.reasoning;
          diagnostics = event.diagnostics;
          const providerInputTokens = readProviderInputTokens(event.usage);
          if (providerInputTokens !== undefined) {
            contextUsage = {
              ...contextUsage,
              providerInputTokens,
              measuredAt: Date.now(),
              modelRequestId: input.trace?.modelRequestId ?? event.diagnostics?.requestId,
            };
            yield contextUsage;
          }
          continue;
        }
        if (event.type === 'error') {
          throw event.error;
        }
        assertNeverModelEvent(event);
      }
      if (!isOutputLimitStopReason(stopReason)) {
        for (const accumulator of toolAccumulators.values()) {
          const streamEvent = await maybeCreateFileWriteStreamEvent({
            accumulator,
            lastStreamedWriteContents,
            container,
            agentId,
            complete: true,
          });
          if (streamEvent) yield streamEvent;
        }
      }
      break;
    } catch (error) {
      const canRetry =
        !promptTooLongRetried &&
        isPromptTooLongError(error) &&
        text.length === 0 &&
        reasoning.length === 0 &&
        toolAccumulators.size === 0 &&
        webSearchAccumulators.size === 0;
      if (!canRetry) {
        if (text.length > 0 || reasoning.length > 0) {
          const structured = isStructuredModelError(error) ? error : undefined;
          const aborted =
            structured?.diagnostics?.transportEnd === 'client_abort' ||
            structured?.diagnostics?.protocolOutcome === 'aborted' ||
            (error instanceof Error && error.name === 'AbortError');
          const incomplete =
            !aborted &&
            Boolean(
              structured &&
              (structured.code === MODEL_STREAM_INCOMPLETE_CODE ||
                structured.code === MODEL_PROVIDER_INCOMPLETE_CODE ||
                structured.diagnostics?.protocolOutcome === 'missing_terminal' ||
                structured.diagnostics?.protocolOutcome === 'provider_incomplete'),
            );
          const partialStatus = aborted ? 'aborted' : incomplete ? 'incomplete' : 'error';
          const partialMessage: RuntimeMessage = {
            id: messageId,
            createdAt,
            role: 'assistant',
            content: text,
            toolCalls: [],
            metadata: {
              incomplete,
              partialResponseStatus: partialStatus,
              ...(aborted ? { aborted: true } : {}),
              stopReason: partialStatus,
              errorCode:
                structured?.code ?? (aborted ? 'MODEL_STREAM_ABORTED' : 'MODEL_STREAM_ERROR'),
              traceId: input.trace?.traceId,
              runId: input.trace?.runId,
              turnId: input.trace?.turnId,
              modelRequestId: input.trace?.modelRequestId ?? structured?.diagnostics?.requestId,
              ...(structured?.diagnostics
                ? { modelStreamDiagnostics: structured.diagnostics }
                : {}),
              ...(reasoning ? { reasoningContent: reasoning } : {}),
              ...(toolAccumulators.size > 0
                ? incomplete
                  ? { droppedToolCallsDueToIncompleteStream: toolAccumulators.size }
                  : { droppedToolCallsDueToFailedStream: toolAccumulators.size }
                : {}),
            },
          };
          messages.push(partialMessage);
          if (error && typeof error === 'object') {
            const errorWithDetails = error as Error & { details?: Record<string, unknown> };
            errorWithDetails.details = {
              ...(errorWithDetails.details ?? {}),
              partialAssistant: {
                messageId,
                text,
                status: partialStatus,
                modelRequestId: input.trace?.modelRequestId ?? structured?.diagnostics?.requestId,
                spanId: input.trace?.spanId,
                parentSpanId: input.trace?.parentSpanId,
              },
            };
          }
          await input.persistTranscript();
          if (input.trace) {
            emitAgentTrace(container.adapters.trace, {
              source: 'core.runtime',
              level: aborted ? 'warn' : 'error',
              category: 'checkpoint',
              name: `session.checkpoint.${partialStatus}_assistant`,
              context: input.trace,
              data: {
                messageId,
                textLength: text.length,
                reasoningLength: reasoning.length,
                status: partialStatus,
                droppedToolCalls: toolAccumulators.size,
                modelStreamDiagnostics: structured?.diagnostics,
              },
              error: toAgentTraceError(error),
            });
          }
        }
        throw error;
      }
      promptTooLongRetried = true;
      const compactEvent = await input.compactMessages(compactOptions, measurement);
      yield compactEvent;
      await input.persistTranscript();
      if (!compactEventCompacted(compactEvent)) throw error;
      contextUsage = await analyze(messages, true);
      yield contextUsage;
      if (shouldBlockContext(contextUsage)) {
        throw new Error(
          `Context budget exceeded: estimated ${contextUsage.inputTokensEstimate} input tokens, blockAt=${contextUsage.blockAt}.`,
          { cause: error },
        );
      }
    }
  }

  return {
    createdAt,
    messageId,
    text,
    reasoning,
    stopReason,
    usage,
    diagnostics,
    toolCalls: isOutputLimitStopReason(stopReason)
      ? []
      : parseToolCalls(toolAccumulators, stopReason),
    webSearches: webSearchResults(webSearchAccumulators),
  };
}

function readProviderInputTokens(usage: unknown): number | undefined {
  if (!usage || typeof usage !== 'object') return undefined;
  const value = usage as Record<string, unknown>;
  const tokenCount = (candidate: unknown) =>
    typeof candidate === 'number' && Number.isFinite(candidate) && candidate >= 0
      ? candidate
      : undefined;
  // OpenAI prompt_tokens already includes cached input. Anthropic reports
  // fresh input and cache read/write tokens separately; never include output.
  const promptTokens = tokenCount(value.prompt_tokens);
  if (promptTokens !== undefined) return promptTokens;
  const inputTokens = tokenCount(value.input_tokens);
  if (inputTokens === undefined) return undefined;
  return (
    inputTokens +
    (tokenCount(value.cache_read_input_tokens) ?? 0) +
    (tokenCount(value.cache_creation_input_tokens) ?? 0)
  );
}

function compactEventCompacted(event: AgentStreamEvent): boolean {
  if (event.type !== 'compact_boundary') return false;
  const metadata = event.metadata;
  return Boolean(
    metadata && typeof metadata === 'object' && 'compacted' in metadata && metadata.compacted,
  );
}

function isPromptTooLongError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const normalized = `${error.name} ${error.message}`.toLowerCase();
  return (
    normalized.includes('prompt_too_long') ||
    (normalized.includes('prompt') && normalized.includes('too long')) ||
    normalized.includes('maximum context') ||
    normalized.includes('context length')
  );
}

function parseToolCalls(
  accumulators: ToolCallAccumulator,
  stopReason?: string | null,
): RuntimeToolCall[] {
  accumulators.assertConsistent({ stopReason });
  return accumulators.values().map((accumulator) => {
    const name = accumulator.name;
    if (!name) {
      throw new ToolInputAdmissionError({
        code: MODEL_TOOL_IDENTITY_MISSING_CODE,
        toolName: '<missing>',
        issues: ['model output did not include a stable tool identity'],
        retryable: false,
        message: '模型工具调用缺少可验证的工具名称；未执行任何工具，也未尝试猜测或恢复。',
        diagnosticDetails: {
          ...accumulators.diagnosticsFor(accumulator, {
            inputUnavailable: !accumulator.inputText,
          }),
        },
      });
    }
    return {
      id: accumulator.id ?? `toolu_${randomUUID()}`,
      name,
      input: parseRuntimeToolInput(name, accumulator.inputText),
    };
  });
}

async function maybeCreateFileWriteStreamEvent(input: {
  accumulator: AssembledToolCall;
  lastStreamedWriteContents: Map<number, string>;
  container: RuntimeContainer;
  agentId?: string;
  complete: boolean;
}): Promise<AgentStreamEvent | undefined> {
  const { accumulator, lastStreamedWriteContents, container, agentId, complete } = input;
  if (accumulator.name !== 'Write') return undefined;
  const filePath = readJsonStringField(accumulator.inputText, 'file_path');
  if (!filePath) return undefined;
  const content = readJsonStringField(accumulator.inputText, 'content', true);
  if (content === undefined) return undefined;
  const resolvedPath = await container.adapters.workspace.resolvePath(
    filePath,
    container.currentDirectory,
  );
  if (!isStreamableDocumentPath(resolvedPath)) return undefined;
  if (!complete && lastStreamedWriteContents.get(accumulator.ordinal) === content) return undefined;
  lastStreamedWriteContents.set(accumulator.ordinal, content);
  const toolUseId = accumulator.id ?? `toolu_${randomUUID()}`;
  accumulator.id = toolUseId;
  return {
    type: 'file_write_stream',
    toolUseId,
    filePath: resolvedPath,
    content,
    complete,
    agentId,
  };
}

function isStreamableDocumentPath(filePath: string): boolean {
  const normalized = filePath.toLowerCase();
  return normalized.endsWith('.md') || normalized.endsWith('.markdown');
}

function readJsonStringField(
  source: string,
  field: string,
  allowPartial = false,
): string | undefined {
  const key = `"${field}"`;
  const keyIndex = source.indexOf(key);
  if (keyIndex < 0) return undefined;
  const colonIndex = source.indexOf(':', keyIndex + key.length);
  if (colonIndex < 0) return undefined;
  let cursor = colonIndex + 1;
  while (cursor < source.length && /\s/.test(source[cursor] ?? '')) cursor += 1;
  if (source[cursor] !== '"') return undefined;
  cursor += 1;

  let value = '';
  while (cursor < source.length) {
    const char = source[cursor];
    if (char === '"') return value;
    if (char === '\\') {
      const next = source[cursor + 1];
      if (next === undefined) return allowPartial ? value : undefined;
      if (next === 'u') {
        const hex = source.slice(cursor + 2, cursor + 6);
        if (/^[0-9a-fA-F]{4}$/.test(hex)) {
          value += String.fromCharCode(Number.parseInt(hex, 16));
          cursor += 6;
          continue;
        }
        return allowPartial ? value : undefined;
      }
      const escapes: Record<string, string> = {
        '"': '"',
        '\\': '\\',
        '/': '/',
        b: '\b',
        f: '\f',
        n: '\n',
        r: '\r',
        t: '\t',
      };
      value += escapes[next] ?? next;
      cursor += 2;
      continue;
    }
    value += char;
    cursor += 1;
  }
  return allowPartial ? value : undefined;
}

function isOutputLimitStopReason(stopReason: string | null | undefined): boolean {
  return protocolOutcomeForStopReason(stopReason) === 'max_tokens';
}

function upsertWebSearch(
  accumulators: Map<string, WebSearchAccumulator>,
  id: string,
  update: {
    provider?: string;
    query?: string;
    resultCount?: number;
    sources?: WebSearchSource[];
  },
): WebSearchAccumulator {
  const accumulator = accumulators.get(id) ?? {
    id,
    sources: [],
    started: false,
    ended: false,
  };
  if (update.provider) accumulator.provider = update.provider;
  if (update.query) accumulator.query = update.query;
  if (update.resultCount !== undefined) accumulator.resultCount = update.resultCount;
  if (update.sources?.length) {
    const seen = new Set(accumulator.sources.map((source) => source.url));
    for (const source of update.sources) {
      if (seen.has(source.url)) continue;
      seen.add(source.url);
      accumulator.sources.push(source);
    }
    accumulator.resultCount = update.resultCount ?? accumulator.sources.length;
  }
  accumulators.set(id, accumulator);
  return accumulator;
}

function webSearchInput(accumulator: WebSearchAccumulator): Record<string, unknown> {
  return {
    ...(accumulator.query ? { query: accumulator.query } : {}),
    ...(accumulator.provider ? { provider: accumulator.provider } : {}),
  };
}

function webSearchProgress(accumulator: WebSearchAccumulator): Record<string, unknown> {
  if (accumulator.sources.length > 0 || accumulator.resultCount !== undefined) {
    return {
      type: 'search_results_received',
      ...(accumulator.query ? { query: accumulator.query } : {}),
      resultCount: accumulator.resultCount ?? accumulator.sources.length,
      sources: accumulator.sources,
    };
  }
  return {
    type: 'query_update',
    ...(accumulator.query ? { query: accumulator.query } : {}),
  };
}

function webSearchResult(accumulator: WebSearchAccumulator): Record<string, unknown> {
  return {
    ...(accumulator.query ? { query: accumulator.query } : {}),
    ...(accumulator.provider ? { provider: accumulator.provider } : {}),
    resultCount: accumulator.resultCount ?? accumulator.sources.length,
    sources: accumulator.sources,
  };
}

function webSearchResults(
  accumulators: Map<string, WebSearchAccumulator>,
): TurnWebSearch[] | undefined {
  const results = [...accumulators.values()]
    .filter((accumulator) => accumulator.started || accumulator.sources.length > 0)
    .map((accumulator) => ({
      id: accumulator.id,
      ...(accumulator.provider ? { provider: accumulator.provider } : {}),
      ...(accumulator.query ? { query: accumulator.query } : {}),
      resultCount: accumulator.resultCount ?? accumulator.sources.length,
      ...(accumulator.sources.length > 0 ? { sources: accumulator.sources } : {}),
    }));
  return results.length > 0 ? results : undefined;
}
