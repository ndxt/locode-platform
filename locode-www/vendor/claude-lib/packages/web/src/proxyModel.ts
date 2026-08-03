import type { ModelAdapter } from '@local/claude-code-agent-runtime/browser';
import {
  calculateAiRequestCost,
  calculateAiRequestCredits,
  normalizeModelUsage,
  type ModelPricingMetadata,
} from './aiUsage.js';
import type { ClaudeWebDatabase, WebAiRequestLogRecord, WebAiRequestStatus } from './database.js';

type ModelRequest = Parameters<ModelAdapter['stream']>[0];
type ModelStreamEvent = ModelAdapter['stream'] extends (
  request: never,
) => AsyncIterable<infer Event>
  ? Event
  : never;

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
  headers?: Record<string, string>;
  usageLog?: ProxyModelUsageLogOptions;
}

export function createProxyModelAdapter(options: ProxyModelAdapterOptions = {}): ModelAdapter {
  const endpoint = options.endpoint ?? '/api/model/stream';
  return {
    async *stream(request: ModelRequest): AsyncIterable<ModelStreamEvent> {
      const usageLog = createPendingUsageLog(options, request);
      const serializableRequest = { ...request, signal: undefined };
      let response: Response;
      try {
        response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(options.headers ?? {}),
          },
          body: JSON.stringify({
            provider: options.provider,
            model: request.model ?? options.model,
            request: serializableRequest,
          }),
          signal: request.signal,
        });
      } catch (error) {
        usageLog.finish(request.signal?.aborted ? 'aborted' : 'error', undefined, error);
        yield { type: 'error', error };
        return;
      }
      if (!response.ok || !response.body) {
        const error = new Error(`Model proxy failed: ${response.status} ${response.statusText}`);
        usageLog.finish('error', undefined, error);
        yield {
          type: 'error',
          error,
        };
        return;
      }

      const decoder = new TextDecoder();
      const reader = response.body.getReader();
      let buffer = '';
      let failed: unknown;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let newline = buffer.indexOf('\n');
          while (newline !== -1) {
            const line = buffer.slice(0, newline).trim();
            buffer = buffer.slice(newline + 1);
            if (line) {
              const event = parseModelEvent(line);
              usageLog.observe(event);
              if (event.type === 'error') failed = event.error;
              yield event;
            }
            newline = buffer.indexOf('\n');
          }
        }
        buffer += decoder.decode();
        if (buffer.trim()) {
          const event = parseModelEvent(buffer.trim());
          usageLog.observe(event);
          if (event.type === 'error') failed = event.error;
          yield event;
        }
      } catch (error) {
        failed = error;
        yield { type: 'error', error };
      } finally {
        usageLog.finish(
          request.signal?.aborted ? 'aborted' : failed ? 'error' : 'success',
          undefined,
          failed,
        );
      }
    },
  };
}

function parseModelEvent(line: string): ModelStreamEvent {
  const parsed = JSON.parse(line) as ModelStreamEvent;
  if (parsed.type === 'error') {
    const raw = parsed.error;
    return {
      type: 'error',
      error: raw instanceof Error ? raw : new Error(errorMessage(raw)),
    } as ModelStreamEvent;
  }
  return parsed;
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
): {
  observe(event: ModelStreamEvent): void;
  finish(status: WebAiRequestStatus, endedAt?: Date, error?: unknown): void;
} {
  const usageLog = options.usageLog;
  const started = new Date();
  const multiplier = positiveNumber(usageLog?.creditMultiplier) ?? 1;
  let firstTokenAt: Date | undefined;
  let streamed = false;
  let usage: unknown;
  let stopReason: string | null | undefined;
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
      }
    },
    finish(status, ended = new Date(), error) {
      if (finished) return;
      finished = true;
      if (!usageLog?.db) return;
      const normalized = normalizeModelUsage(usage);
      const cost = calculateAiRequestCost(normalized, usageLog.pricing);
      const contextBreakdown = estimateContextBreakdown(request);
      const record: WebAiRequestLogRecord = {
        id: `ai_req_${started.getTime().toString(36)}_${Math.random().toString(36).slice(2)}`,
        sessionId: resolveMaybeFunction(usageLog.sessionId),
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
        errorMessage: status === 'success' ? undefined : errorMessage(error),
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
