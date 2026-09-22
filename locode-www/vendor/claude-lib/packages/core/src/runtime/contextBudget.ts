import type { ModelAdapter } from '../adapters/types.js';
import type { ContextUsageEvent, RuntimeMessage } from '../protocol/events.js';
import type { RuntimeToolSchema } from '../protocol/tools.js';
import type { ContextRuntimeOptions } from './types.js';
import { measureModelContext } from './contextMeasurement.js';

export type ContextRequestShape = {
  sessionId: string;
  model?: string;
  system: string;
  messages: RuntimeMessage[];
  tools: RuntimeToolSchema[];
  agentId?: string;
  modelRequestId?: string;
};

export async function analyzeContextUsage(input: {
  adapter: ModelAdapter;
  context?: ContextRuntimeOptions;
  request: ContextRequestShape;
  compacted?: boolean;
}): Promise<ContextUsageEvent> {
  const measurement = await measureModelContext(input.adapter, input.request);
  const thresholds = resolveThresholds(input.context);
  const status = resolveStatus(measurement.inputTokensEstimate, thresholds);

  return {
    type: 'context_usage',
    sessionId: input.request.sessionId,
    messageCount: input.request.messages.length,
    ...measurement,
    measuredAt: Date.now(),
    modelRequestId: input.request.modelRequestId,
    maxInputTokens: thresholds.maxInputTokens,
    warnAt: thresholds.warnAt,
    compactAt: thresholds.compactAt,
    blockAt: thresholds.blockAt,
    status,
    mode: input.context?.mode ?? 'observe',
    compacted: input.compacted,
    agentId: input.request.agentId,
  };
}

export function shouldAutoCompact(event: ContextUsageEvent): boolean {
  return event.mode === 'compact' && event.status !== 'ok' && event.status !== 'warning';
}

export function shouldBlockContext(event: ContextUsageEvent): boolean {
  return (
    event.status === 'blocked' &&
    (event.mode === 'block' || (event.mode === 'compact' && event.compacted === true))
  );
}

function resolveThresholds(context?: ContextRuntimeOptions): {
  maxInputTokens?: number;
  warnAt?: number;
  compactAt?: number;
  blockAt?: number;
} {
  const maxInputTokens = context?.maxInputTokens;
  return {
    maxInputTokens,
    warnAt: context?.warnAt ?? scaled(maxInputTokens, 0.8),
    compactAt: context?.compactAt ?? scaled(maxInputTokens, 0.9),
    blockAt: context?.blockAt ?? scaled(maxInputTokens, 0.98),
  };
}

function scaled(value: number | undefined, factor: number): number | undefined {
  return value === undefined ? undefined : Math.floor(value * factor);
}

function resolveStatus(
  tokens: number,
  thresholds: { warnAt?: number; compactAt?: number; blockAt?: number },
): ContextUsageEvent['status'] {
  if (thresholds.blockAt !== undefined && tokens >= thresholds.blockAt) return 'blocked';
  if (thresholds.compactAt !== undefined && tokens >= thresholds.compactAt) return 'compact';
  if (thresholds.warnAt !== undefined && tokens >= thresholds.warnAt) return 'warning';
  return 'ok';
}
