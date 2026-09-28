import type { ChatContextUsage } from './chatPanelTypes.js';
import type { LatestContextUsage } from './commands/commandTypes.js';
import type { AgentChatTranslator } from './i18n.js';
import type { ContextTimelineItem, RuntimeEventRecord, TimelineItem } from './types.js';

export function isContextSnapshot(item: ContextTimelineItem): boolean {
  return item.snapshot === true || item.id.startsWith('local_context_');
}

export function selectLatestContextUsage(
  timelineItems: TimelineItem[],
  rawEvents: RuntimeEventRecord[],
  sessionId?: string,
): LatestContextUsage | undefined {
  let latest: LatestContextUsage | undefined;
  let latestAt = -Infinity;
  const accept = (value: LatestContextUsage & { agentId?: string }, receivedAt: number) => {
    if (value.agentId || (sessionId && value.sessionId !== sessionId)) return;
    const measuredAt = validMeasurementTime(value.measuredAt) ?? receivedAt;
    if (measuredAt < latestAt) return;
    latestAt = measuredAt;
    latest = {
      sessionId: value.sessionId,
      status: value.status,
      messageCount: value.messageCount,
      inputTokensEstimate: value.inputTokensEstimate,
      maxInputTokens: value.maxInputTokens,
      warnAt: value.warnAt,
      compactAt: value.compactAt,
      blockAt: value.blockAt,
      mode: value.mode,
      breakdown: value.breakdown,
      sourceBreakdown: value.sourceBreakdown,
      estimateSource: value.estimateSource,
      providerInputTokens: value.providerInputTokens,
      measuredAt,
      modelRequestId: value.modelRequestId,
    };
  };
  for (const item of timelineItems) {
    if (item.type === 'context' && !isContextSnapshot(item)) accept(item, item.updatedAt);
  }
  // Prefer the actual event when both representations refer to the same measurement.
  for (const record of rawEvents) {
    if (record.event.type === 'context_usage') accept(record.event, record.createdAt);
  }
  return latest;
}

export function contextUsagePercent(usage?: ChatContextUsage): number | undefined {
  return usage?.maxInputTokens
    ? Math.max(0, Math.min(100, (usage.inputTokensEstimate / usage.maxInputTokens) * 100))
    : undefined;
}

export function validMeasurementTime(value: number | undefined): number | undefined {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : undefined;
}

export function contextMeasurementLabel(usage: ChatContextUsage, t: AgentChatTranslator): string {
  return t(
    usage.estimateSource === 'adapter'
      ? 'timeline.contextAdapterEstimate'
      : usage.estimateSource === 'local'
        ? 'timeline.contextLocalEstimate'
        : 'timeline.contextEstimate',
  );
}

export function contextBreakdownRows(usage: ChatContextUsage, t: AgentChatTranslator) {
  if (!usage.breakdown) return [];
  const fields = [
    ['systemTokens', 'timeline.contextSystem'],
    ['toolSchemaTokens', 'timeline.contextToolSchemas'],
    ['messageTokens', 'timeline.contextMessages'],
    ['toolResultTokens', 'timeline.contextToolResults'],
    ['reasoningTokens', 'timeline.contextReasoning'],
    ['imageTokens', 'timeline.contextImages'],
  ] as const;
  return fields.map(([field, label]) => ({
    label: t(label),
    tokens: usage.breakdown![field],
  }));
}

export function contextSourceRows(usage: ChatContextUsage, t: AgentChatTranslator) {
  if (!usage.sourceBreakdown) return [];
  const fields = [
    ['skillEntryTokens', 'timeline.contextSkillEntries'],
    ['skillReferenceTokens', 'timeline.contextSkillReferences'],
    ['toolResultTokens', 'timeline.contextOtherToolResults'],
    ['historyTokens', 'timeline.contextHistory'],
    ['unattributedTokens', 'timeline.contextUnattributed'],
  ] as const;
  return fields.map(([field, label]) => ({
    label: t(label),
    tokens: usage.sourceBreakdown![field],
  }));
}
