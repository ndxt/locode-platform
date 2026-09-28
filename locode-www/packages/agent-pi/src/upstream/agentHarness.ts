/**
 * Browser-safe adaptation of the Pi v0.83.0 Agent/AgentHarness lifecycle.
 * Upstream commit 845d6ff, MIT licensed; see ../../UPSTREAM.md and ../../LICENSE.
 */
import type {
  AgentTraceContext,
  ModelAdapter,
  ModelRequest,
  ModelStreamEvent,
  RuntimeMessage,
  RuntimeTool,
} from '@shenbi/agent-runtime';
import {
  MODEL_PROVIDER_INCOMPLETE_CODE,
  MODEL_STREAM_INCOMPLETE_CODE,
  ToolCallAccumulator,
  isStructuredModelError,
  parseRuntimeToolInput,
  protocolOutcomeForStopReason,
  projectResourceMessages,
  type AssembledToolCall,
} from '@local/claude-code-agent-runtime/browser';

export interface PiToolCall {
  id: string;
  name: string;
  input: unknown;
}

export type PiToolStreamErrorCode = 'PI_MALFORMED_TOOL_CALL' | 'PI_MALFORMED_TOOL_INPUT';

export interface PiToolStreamDiagnostics {
  index: number;
  hasId: boolean;
  hasName: boolean;
  inputLength: number;
}

export class PiToolStreamError extends Error {
  readonly code: PiToolStreamErrorCode;
  readonly diagnostics: PiToolStreamDiagnostics;

  constructor(code: PiToolStreamErrorCode, message: string, diagnostics: PiToolStreamDiagnostics) {
    super(message);
    this.name = 'PiToolStreamError';
    this.code = code;
    this.diagnostics = diagnostics;
  }
}

export interface PiAssistantTurn {
  createdAt?: number;
  messageId: string;
  text: string;
  reasoning?: string;
  toolCalls: PiToolCall[];
  stopReason?: string | null;
  usage?: unknown;
}

export type PiHarnessEvent =
  | Extract<ModelStreamEvent, { type: 'scheduler_status' }>
  | { type: 'message_start'; messageId: string }
  | { type: 'text_delta'; messageId: string; text: string; createdAt?: number }
  | {
      type: 'thinking_delta';
      messageId: string;
      text?: string;
      redacted?: boolean;
    }
  | { type: 'message_end'; turn: PiAssistantTurn };

export interface PiHarnessTurnRequest {
  model?: string;
  system: string;
  messages: RuntimeMessage[];
  tools: RuntimeTool[];
  toolChoice?: ModelRequest['toolChoice'];
  thinking?: ModelRequest['thinking'];
  signal: AbortSignal;
  metadata?: Record<string, unknown>;
  trace?: AgentTraceContext;
}

export class PiPartialTurnError extends Error {
  readonly partialTurn: PiAssistantTurn;
  readonly originalError: unknown;
  readonly trace?: AgentTraceContext;
  readonly code?: string;
  readonly source?: string;
  readonly retryable?: boolean;

  constructor(error: unknown, partialTurn: PiAssistantTurn, trace?: AgentTraceContext) {
    super(error instanceof Error ? error.message : String(error));
    this.name = 'PiPartialTurnError';
    this.originalError = error;
    this.partialTurn = partialTurn;
    this.trace = trace;
    const structured = error as { code?: unknown; source?: unknown; retryable?: unknown };
    if (typeof structured?.code === 'string') this.code = structured.code;
    if (typeof structured?.source === 'string') {
      this.source = structured.source;
    }
    if (typeof structured?.retryable === 'boolean') {
      this.retryable = structured.retryable;
    }
    (this as Error & { cause?: unknown }).cause = error;
  }
}

/**
 * Browser-safe adaptation of Pi's AgentHarness turn lifecycle. The surrounding
 * Locode session owns persistence and tool execution; this class owns only the
 * provider stream and current transcript snapshot.
 */
export class PiAgentHarness {
  private messages: RuntimeMessage[];
  private activeAbortController?: AbortController;
  private activePromise?: Promise<void>;

  constructor(
    private readonly modelAdapter: ModelAdapter,
    initialMessages: RuntimeMessage[] = [],
  ) {
    this.messages = cloneMessages(initialMessages);
  }

  getMessages(): RuntimeMessage[] {
    return cloneMessages(this.messages);
  }

  getModelMessages(): RuntimeMessage[] {
    return projectResourceMessages(this.getMessages());
  }

  replaceMessages(messages: RuntimeMessage[]): void {
    this.messages = cloneMessages(messages);
  }

  appendMessages(messages: RuntimeMessage[]): void {
    this.messages.push(
      ...cloneMessages(messages).map((message) => ({
        ...message,
        createdAt: message.createdAt ?? Date.now(),
      })),
    );
  }

  abort(reason?: string): void {
    this.activeAbortController?.abort(reason ?? 'ShenBi Mini interrupted.');
  }

  waitForIdle(): Promise<void> {
    return this.activePromise ?? Promise.resolve();
  }

  async *streamTurn(
    input: Omit<PiHarnessTurnRequest, 'messages'>,
  ): AsyncGenerator<PiHarnessEvent, PiAssistantTurn> {
    if (this.activePromise) {
      throw new Error('ShenBi Mini is already processing a turn.');
    }
    const controller = new AbortController();
    const abortFromParent = () => controller.abort(input.signal.reason);
    if (input.signal.aborted) controller.abort(input.signal.reason);
    else input.signal.addEventListener('abort', abortFromParent, { once: true });
    this.activeAbortController = controller;
    let settle!: () => void;
    this.activePromise = new Promise<void>((resolve) => {
      settle = resolve;
    });
    try {
      return yield* streamAssistantTurn(this.modelAdapter, {
        ...input,
        messages: this.getModelMessages(),
        signal: controller.signal,
      });
    } catch (error) {
      if (error instanceof PiPartialTurnError && hasPartialTurnContent(error.partialTurn)) {
        this.messages.push(partialRuntimeMessage(error));
      }
      throw error;
    } finally {
      input.signal.removeEventListener('abort', abortFromParent);
      this.activeAbortController = undefined;
      this.activePromise = undefined;
      settle();
    }
  }
}

export async function* streamAssistantTurn(
  modelAdapter: ModelAdapter,
  request: PiHarnessTurnRequest,
): AsyncGenerator<PiHarnessEvent, PiAssistantTurn> {
  const accumulators = new ToolCallAccumulator();
  const createdAt = Date.now();
  let messageId = `pi_assistant_${randomId()}`;
  let text = '';
  let reasoning = '';
  let stopReason: string | null | undefined;
  let usage: unknown;

  for await (const event of modelAdapter.stream({
    model: request.model,
    system: request.system,
    messages: request.messages,
    tools: request.tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
    })),
    toolChoice: request.toolChoice,
    thinking: request.thinking,
    signal: request.signal,
    metadata: {
      ...(request.metadata ?? {}),
      engineId: 'pi',
    },
    trace: request.trace,
  })) {
    if (event.type === 'scheduler_status') {
      yield event;
      continue;
    }
    if (event.type === 'message_start') {
      messageId = event.messageId;
      yield { type: 'message_start', messageId };
      continue;
    }
    if (event.type === 'text_delta') {
      text += event.text;
      yield { type: 'text_delta', messageId, text: event.text, createdAt };
      continue;
    }
    if (event.type === 'thinking_delta') {
      if (event.text) reasoning += event.text;
      yield {
        type: 'thinking_delta',
        messageId,
        text: event.text,
        redacted: event.redacted,
      };
      continue;
    }
    if (event.type === 'tool_use_delta') {
      accumulators.add({
        ...(event.index === undefined ? {} : { index: event.index }),
        ...(event.toolUseId ? { id: event.toolUseId } : {}),
        ...(event.name ? { name: event.name } : {}),
        ...(event.inputDelta === undefined ? {} : { inputText: event.inputDelta }),
        inputMode:
          event.inputMode ??
          (event.source === 'message' || event.source === 'root' ? 'snapshot' : 'append'),
        source: event.source ?? 'legacy',
      });
      continue;
    }
    if (
      event.type === 'web_search_start' ||
      event.type === 'web_search_progress' ||
      event.type === 'web_search_end'
    ) {
      continue;
    }
    if (event.type === 'message_stop') {
      stopReason = event.stopReason;
      usage = event.usage;
      if (event.reasoning !== undefined) reasoning = event.reasoning;
      continue;
    }
    if (event.type === 'error') {
      throw new PiPartialTurnError(
        event.error,
        {
          messageId,
          createdAt,
          text,
          reasoning: reasoning || undefined,
          toolCalls: [],
          stopReason:
            event.diagnostics?.protocolOutcome === 'missing_terminal' ? 'incomplete' : undefined,
          usage,
        },
        request.trace,
      );
    }
    assertNever(event);
  }

  const turn: PiAssistantTurn = {
    createdAt,
    messageId,
    text,
    reasoning: reasoning || undefined,
    toolCalls:
      protocolOutcomeForStopReason(stopReason) === 'max_tokens'
        ? []
        : parseToolCalls(accumulators, stopReason),
    stopReason,
    usage,
  };
  yield { type: 'message_end', turn };
  return turn;
}

function hasPartialTurnContent(turn: PiAssistantTurn): boolean {
  return Boolean(turn.text || turn.reasoning || turn.toolCalls.length > 0);
}

function partialRuntimeMessage(error: PiPartialTurnError): RuntimeMessage {
  const turn = error.partialTurn;
  const structured = isStructuredModelError(error.originalError) ? error.originalError : undefined;
  const aborted =
    structured?.diagnostics?.protocolOutcome === 'aborted' ||
    structured?.diagnostics?.transportEnd === 'client_abort';
  const incomplete =
    !aborted &&
    Boolean(
      structured &&
      (structured.code === MODEL_STREAM_INCOMPLETE_CODE ||
        structured.code === MODEL_PROVIDER_INCOMPLETE_CODE ||
        structured.diagnostics?.protocolOutcome === 'missing_terminal' ||
        structured.diagnostics?.protocolOutcome === 'provider_incomplete'),
    );
  const partialResponseStatus = aborted ? 'aborted' : incomplete ? 'incomplete' : 'error';
  return {
    id: turn.messageId,
    createdAt: turn.createdAt,
    engineId: 'pi',
    role: 'assistant',
    content: turn.text,
    metadata: {
      runtime: 'pi_partial_turn',
      incomplete,
      partialResponseStatus,
      ...(aborted ? { aborted: true } : {}),
      stopReason: partialResponseStatus,
      ...(turn.reasoning ? { reasoningContent: turn.reasoning } : {}),
      errorCode: structured?.code ?? (aborted ? 'PI_ABORTED' : 'PI_MODEL_STREAM_ERROR'),
      ...(structured?.diagnostics ? { modelStreamDiagnostics: structured.diagnostics } : {}),
      ...(error.trace
        ? {
            traceId: error.trace.traceId,
            runId: error.trace.runId,
            turnId: error.trace.turnId,
            modelRequestId: error.trace.modelRequestId,
            agentId: error.trace.agentId,
          }
        : {}),
    },
  };
}

function parseToolCalls(
  accumulators: ToolCallAccumulator,
  stopReason?: string | null,
): PiToolCall[] {
  accumulators.assertConsistent({ stopReason });
  return accumulators.values().map((entry) => {
    if (!entry.name) {
      throw malformedToolCallError(
        entry,
        `Tool call at stream index ${entry.index ?? entry.ordinal} is missing a name.`,
      );
    }
    return {
      id: entry.id ?? `pi_tool_${randomId()}`,
      name: entry.name,
      input: parseToolInput(entry),
    };
  });
}

function parseToolInput(entry: AssembledToolCall): unknown {
  return parseRuntimeToolInput(
    entry.name ?? `stream index ${entry.index ?? entry.ordinal}`,
    entry.inputText,
  );
}

function malformedToolCallError(entry: AssembledToolCall, message: string): PiToolStreamError {
  return new PiToolStreamError('PI_MALFORMED_TOOL_CALL', message, toolStreamDiagnostics(entry));
}

function toolStreamDiagnostics(entry: AssembledToolCall): PiToolStreamDiagnostics {
  return {
    index: entry.index ?? entry.ordinal,
    hasId: Boolean(entry.id),
    hasName: Boolean(entry.name),
    inputLength: entry.inputText.length,
  };
}

function cloneMessages(messages: RuntimeMessage[]): RuntimeMessage[] {
  return messages.map((message) => ({
    ...message,
    contentBlocks: message.contentBlocks?.map((block) => ({ ...block })),
    toolCalls: message.toolCalls?.map((call) => ({ ...call })),
    metadata: message.metadata ? { ...message.metadata } : undefined,
  }));
}

function randomId(): string {
  return globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);
}

function assertNever(value: never): never {
  throw new Error(`Unsupported Pi model stream event: ${JSON.stringify(value)}`);
}
