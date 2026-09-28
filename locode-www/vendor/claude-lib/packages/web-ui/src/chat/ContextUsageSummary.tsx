import { useTranslation } from '@shenbi/i18n';
import { ChevronDown, Layers } from 'lucide-react';
import type { ChatContextUsage } from './chatPanelTypes.js';
import {
  contextBreakdownRows,
  contextMeasurementLabel,
  contextSourceRows,
  contextUsagePercent,
  validMeasurementTime,
} from './contextUsage.js';
import { statusText } from './i18n.js';

export function ContextUsageSummary({
  usage,
  snapshot = false,
}: {
  usage: ChatContextUsage;
  snapshot?: boolean;
}) {
  const { t } = useTranslation('agentChat');
  const percent = contextUsagePercent(usage);
  const measuredAt = validMeasurementTime(usage.measuredAt);
  const rows = contextBreakdownRows(usage, t);
  const sources = contextSourceRows(usage, t);
  const sourceTotal = sources.reduce((sum, row) => sum + row.tokens, 0);
  return (
    <details className={`context-usage ${usage.status}`}>
      <summary>
        <Layers size={15} />
        <span className="card-main">
          <span>{t(snapshot ? 'timeline.contextSnapshot' : 'timeline.currentContext')}</span>
          <small>{statusText(usage.status, t)}</small>
        </span>
        <span className="context-token-count">
          <strong>
            {usage.inputTokensEstimate.toLocaleString()}
            {usage.maxInputTokens !== undefined && ` / ${usage.maxInputTokens.toLocaleString()}`}
          </strong>
          <small>{contextMeasurementLabel(usage, t)}</small>
        </span>
        <ChevronDown size={14} />
        {measuredAt !== undefined && (
          <time className="context-updated-at" dateTime={new Date(measuredAt).toISOString()}>
            {t(snapshot ? 'timeline.contextMeasuredAt' : 'timeline.contextUpdatedAt', {
              time: new Date(measuredAt).toLocaleString(),
            })}
          </time>
        )}
        {percent !== undefined && (
          <div className="context-meter">
            <span style={{ width: `${percent}%` }} />
          </div>
        )}
      </summary>
      <div className="context-details">
        {rows.length > 0 && (
          <>
            <div className="context-detail-label">{t('timeline.contextBreakdown')}</div>
            <dl className="context-breakdown">
              {rows.map(({ label, tokens }) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{tokens.toLocaleString()}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
        {sources.length > 0 ? (
          <>
            <div className="context-detail-label">{t('timeline.contextSources')}</div>
            <small>{t('timeline.contextSourceScope')}</small>
            <dl className="context-breakdown context-source-breakdown">
              {sources.map(({ label, tokens }) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>
                    <meter min={0} max={sourceTotal || 1} value={tokens} aria-label={label} />
                    {tokens.toLocaleString()}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        ) : (
          <small>{t('timeline.contextSourcesUnavailable')}</small>
        )}
        {usage.providerInputTokens !== undefined && (
          <div className="context-provider-usage">
            <span>{t('timeline.contextProviderInput')}</span>
            <strong>{usage.providerInputTokens.toLocaleString()}</strong>
          </div>
        )}
        <div>{t('timeline.contextMessageCount', { count: usage.messageCount })}</div>
        {usage.compactAt !== undefined && (
          <div>{t('timeline.autoCompactAt', { tokens: usage.compactAt.toLocaleString() })}</div>
        )}
        {usage.blockAt !== undefined && (
          <div>{t('timeline.blockAt', { tokens: usage.blockAt.toLocaleString() })}</div>
        )}
      </div>
    </details>
  );
}
