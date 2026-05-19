import { type CSSProperties } from 'react';
import { useTranslation } from '@shenbi/i18n';
import type { ChatContextUsage } from './chatPanelTypes.js';
import { statusText, type AgentChatTranslator } from './i18n.js';

export function ContextUsageRing({ usage }: { usage?: ChatContextUsage }) {
  const { t } = useTranslation('agentChat');
  const percent = usage?.maxInputTokens
    ? Math.max(0, Math.min(100, (usage.inputTokensEstimate / usage.maxInputTokens) * 100))
    : undefined;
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
    percent === undefined
      ? t('timeline.contextUsage', { inputTokens: usage.inputTokensEstimate.toLocaleString() })
      : t('timeline.contextUsageWithMax', {
          inputTokens: usage.inputTokensEstimate.toLocaleString(),
          maxTokens: usage.maxInputTokens?.toLocaleString(),
          percent: Math.round(percent),
        }),
    t('timeline.contextStatus', { status: statusText(usage.status, t) }),
  ];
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
