import { useState } from 'react';
import { useTranslation } from '@shenbi/i18n';
import type { PermissionDecision } from '@local/claude-code-agent-runtime/browser';

export function TurnLimitPermissionPanel({
  input,
  active,
  decision,
  onResolvePermission,
}: {
  input: unknown;
  active: boolean;
  decision?: PermissionDecision;
  onResolvePermission(decision: PermissionDecision): void;
}) {
  const { t } = useTranslation('agentChat');
  const data = (input ?? {}) as { segmentTurns?: number; completedTurns?: number };
  const defaultTurns =
    Number.isSafeInteger(data.segmentTurns) && data.segmentTurns! > 0 ? data.segmentTurns! : 80;
  const completedTurns = data.completedTurns ?? 0;
  const [turns, setTurns] = useState(String(defaultTurns));
  const count = Number(turns);
  const valid =
    Number.isSafeInteger(count) && count > 0 && Number.isSafeInteger(completedTurns + count);
  const choice =
    decision?.behavior === 'allow'
      ? (decision.updatedInput as { mode?: string; additionalTurns?: number } | undefined)
      : undefined;
  return (
    <div className="turn-limit-permission">
      <p>{t('turnLimit.message', { count: defaultTurns, total: completedTurns })}</p>
      {active ? (
        <>
          <label className="turn-limit-count">
            {t('turnLimit.additionalTurns')}
            <input
              type="number"
              min={1}
              step={1}
              value={turns}
              aria-label={t('turnLimit.additionalTurns')}
              aria-invalid={!valid}
              onChange={(event) => setTurns(event.target.value)}
            />
          </label>
          <div className="permission-actions">
            <button
              className="secondary-button"
              onClick={() =>
                onResolvePermission({ behavior: 'deny', message: t('turnLimit.stopped') })
              }
            >
              {t('turnLimit.stop')}
            </button>
            <button
              className="primary-button"
              disabled={!valid}
              onClick={() =>
                onResolvePermission({
                  behavior: 'allow',
                  updatedInput: { mode: 'reset', additionalTurns: count },
                })
              }
            >
              {t('turnLimit.reset')}
            </button>
            <button
              className="secondary-button"
              onClick={() =>
                onResolvePermission({ behavior: 'allow', updatedInput: { mode: 'unlimited' } })
              }
            >
              {t('turnLimit.unlimited')}
            </button>
          </div>
          <p className="turn-limit-hint">{t('turnLimit.hint')}</p>
        </>
      ) : decision?.behavior === 'allow' ? (
        <p>
          {choice?.mode === 'unlimited'
            ? t('turnLimit.unlimitedGranted')
            : t('turnLimit.resetGranted', { count: choice?.additionalTurns ?? defaultTurns })}
        </p>
      ) : decision?.behavior === 'deny' ? (
        <p>{t('turnLimit.stopped')}</p>
      ) : null}
    </div>
  );
}
