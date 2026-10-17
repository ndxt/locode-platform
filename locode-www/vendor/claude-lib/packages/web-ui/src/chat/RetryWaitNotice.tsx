import { useEffect, useRef, useState } from 'react';
import { useTranslation } from '@shenbi/i18n';
import type { RuntimeEventRecord } from './types.js';

interface NetworkRetryWait {
  id: string;
  requestId: string;
  retryAt: number;
  attempt: number;
}

/** Root model waits stay visible even if child events fill the bounded debug event window. */
export function RetryWaitNotice({
  events,
  runStartedAt,
  onStop,
}: {
  events: RuntimeEventRecord[];
  runStartedAt?: number;
  onStop(): void;
}) {
  const [wait, setWait] = useState<NetworkRetryWait>();
  const lastRecordId = useRef<string | undefined>(undefined);

  useEffect(() => {
    const previousIndex = events.findIndex((record) => record.id === lastRecordId.current);
    const incoming = previousIndex < 0 ? events : events.slice(previousIndex + 1);
    lastRecordId.current = events.at(-1)?.id;
    setWait((current) => {
      let next = current;
      for (const record of incoming) {
        if (runStartedAt !== undefined && record.createdAt < runStartedAt) continue;
        const event = record.event;
        // Child events remain wrapped and have their own run controls in AgentSquadDetails.
        if (event.type === 'result' || event.type === 'runtime_error') next = undefined;
        if (event.type !== 'scheduler_status') continue;
        if (
          event.retryReason === 'network' &&
          event.phase === 'retrying' &&
          event.state === 'queued' &&
          typeof event.requestId === 'string' &&
          event.requestId.length > 0
        ) {
          const retryAt = Date.parse(event.retryAt ?? '');
          if (Number.isFinite(retryAt) && event.attempt !== undefined && event.attempt >= 1) {
            next = { id: record.id, requestId: event.requestId, retryAt, attempt: event.attempt };
          }
        } else if (
          next &&
          event.requestId === next.requestId &&
          ['resumed', 'failed', 'released'].includes(event.phase)
        ) {
          next = undefined;
        }
      }
      return next;
    });
  }, [events, runStartedAt]);

  return wait ? (
    <RetryWaitCountdown
      key={wait.id}
      retryAt={wait.retryAt}
      attempt={wait.attempt}
      onStop={onStop}
    />
  ) : null;
}

export function RetryWaitCountdown({
  retryAt,
  attempt,
  scopeLabel,
  now: externalNow,
  onStop,
}: {
  retryAt: number;
  attempt: number;
  scopeLabel?: string;
  now?: number;
  onStop(): void;
}) {
  const { t } = useTranslation('agentChat');
  const [now, setNow] = useState(() => Date.now());
  const [stopping, setStopping] = useState(false);
  const stopRequested = useRef(false);
  const hasExternalClock = externalNow !== undefined;

  useEffect(() => {
    if (hasExternalClock) return;
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, 1_000);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', update);
    };
  }, [hasExternalClock]);

  const seconds = Math.max(0, Math.ceil((retryAt - (externalNow ?? now)) / 1_000));
  return (
    <div className="retry-wait-notice">
      <span role="status" aria-live="polite">
        {scopeLabel && <strong>{t('retryWait.subagent', { name: scopeLabel })} </strong>}
        {stopping
          ? t('retryWait.stopping')
          : seconds > 0
            ? t('retryWait.countdown', { seconds, attempt })
            : t('retryWait.retrying', { attempt })}
      </span>
      <button
        type="button"
        className="secondary-button"
        disabled={stopping}
        onClick={() => {
          if (stopRequested.current) return;
          stopRequested.current = true;
          setStopping(true);
          onStop();
        }}
      >
        {t(scopeLabel ? 'retryWait.stopChild' : 'retryWait.stop')}
      </button>
    </div>
  );
}
