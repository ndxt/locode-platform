import { type CSSProperties } from 'react';
import { useTranslation } from '@shenbi/i18n';
import type { ChatContextUsage } from './chatPanelTypes.js';
import { statusText, type AgentChatTranslator } from './i18n.js';
import {
  contextBreakdownRows,
  contextMeasurementLabel,
  contextSourceRows,
  contextUsagePercent,
  validMeasurementTime,
} from './contextUsage.js';

export function ContextUsageRing({ usage }: { usage?: ChatContextUsage }) {
  const { t } = useTranslation('agentChat');
  const percent = contextUsagePercent(usage);
  const status = usage?.status ?? 'unknown';
  const title = formatContextRingTitle(usage, percent, t);
  return (
    <div
      className={`context-ring status-${status}`}
      style={{ '--context-progress': `${percent ?? 0}%` } as CSSProperties}
      role="meter"
      aria-label={title}
      aria-valuemin={0}
      aria-valuemax={usage?.maxInputTokens}
      aria-valuenow={usage?.inputTokensEstimate}
      title={title}
    />
  );
}

function formatContextRingTitle(
  usage: ChatContextUsage | undefined,
  percent: number | undefined,
  t: AgentChatTranslator,
): string {
  if (!usage) return t('timeline.contextNotMeasured');
  const pieces = [
    contextMeasurementLabel(usage, t),
    percent === undefined
      ? t('timeline.contextUsage', { inputTokens: usage.inputTokensEstimate.toLocaleString() })
      : t('timeline.contextUsageWithMax', {
          inputTokens: usage.inputTokensEstimate.toLocaleString(),
          maxTokens: usage.maxInputTokens?.toLocaleString(),
          percent: Math.round(percent),
        }),
    t('timeline.contextStatus', { status: statusText(usage.status, t) }),
  ];
  const measuredAt = validMeasurementTime(usage.measuredAt);
  if (measuredAt !== undefined) {
    pieces.push(t('timeline.contextUpdatedAt', { time: new Date(measuredAt).toLocaleString() }));
  }
  pieces.push(
    ...contextBreakdownRows(usage, t).map(
      ({ label, tokens }) => `${label}: ${tokens.toLocaleString()}`,
    ),
  );
  const sources = contextSourceRows(usage, t);
  if (sources.length) {
    pieces.push(t('timeline.contextSourceScope'));
    pieces.push(...sources.map(({ label, tokens }) => `${label}: ${tokens.toLocaleString()}`));
  } else pieces.push(t('timeline.contextSourcesUnavailable'));
  if (usage.providerInputTokens !== undefined) {
    pieces.push(
      `${t('timeline.contextProviderInput')}: ${usage.providerInputTokens.toLocaleString()}`,
    );
  }
  if (usage.compactAt !== undefined) {
    pieces.push(t('timeline.autoCompactAt', { tokens: usage.compactAt.toLocaleString() }));
    pieces.push(
      t('timeline.remainingToCompact', {
        tokens: Math.max(0, usage.compactAt - usage.inputTokensEstimate).toLocaleString(),
      }),
    );
  }
  if (usage.blockAt !== undefined)
    pieces.push(t('timeline.blockAt', { tokens: usage.blockAt.toLocaleString() }));
  return pieces.join('\n');
}
