import { useTranslation } from '@shenbi/i18n';
import type { ThinkingEffortOption } from '../protocol.js';

export function RuntimeControls({
  hostStatus,
  running,
  subagentsEnabled,
  thinkingEnabled,
  thinkingEffort,
  subagentCounts,
  subagentDetailsOpen,
  onToggleSubagentDetails,
  showSubagents = true,
  showThinking = true,
  onSubagentsEnabledChange,
  onThinkingEnabledChange,
  onThinkingEffortChange,
}: {
  hostStatus: 'loading' | 'ready' | 'error';
  running: boolean;
  subagentsEnabled: boolean;
  thinkingEnabled: boolean;
  thinkingEffort: ThinkingEffortOption;
  subagentCounts: { active: number; total: number; completed: number; failed: number };
  subagentDetailsOpen: boolean;
  onToggleSubagentDetails(): void;
  showSubagents?: boolean;
  showThinking?: boolean;
  onSubagentsEnabledChange(enabled: boolean): void;
  onThinkingEnabledChange(enabled: boolean): void;
  onThinkingEffortChange(effort: ThinkingEffortOption): void;
}) {
  const { t } = useTranslation('agentChat');
  const disabled = running || hostStatus === 'loading';
  return (
    <div className="chat-runtime-controls">
      {showSubagents && (
        <>
          <SwitchButton
            label={t('runtime.subagents')}
            enabled={subagentsEnabled}
            disabled={disabled}
            title={t('runtime.allowSubagents')}
            onToggle={() => onSubagentsEnabledChange(!subagentsEnabled)}
          />
          <button
            type="button"
            className="subagent-status-button"
            aria-label={t('runtime.subagentStatus', subagentCounts)}
            title={t('runtime.subagentStatus', subagentCounts)}
            aria-expanded={subagentDetailsOpen}
            aria-haspopup="dialog"
            disabled={!subagentsEnabled && subagentCounts.total === 0}
            onClick={onToggleSubagentDetails}
          >
            <strong className="subagent-status-active">{subagentCounts.active}</strong>
            <span aria-hidden="true">/</span>
            <span className="subagent-status-completed">{subagentCounts.completed}</span>
            <span aria-hidden="true">/</span>
            <span className="subagent-status-failed">{subagentCounts.failed}</span>
          </button>
        </>
      )}
      {showThinking && (
        <ThinkingEffortControl
          value={thinkingEnabled ? thinkingEffort : 'off'}
          disabled={disabled}
          onChange={(value) => {
            if (value === 'off') {
              onThinkingEnabledChange(false);
            } else {
              onThinkingEffortChange(value);
              if (!thinkingEnabled) onThinkingEnabledChange(true);
            }
          }}
        />
      )}
    </div>
  );
}

type ThinkingMode = ThinkingEffortOption | 'off';
const THINKING_EFFORT_OPTIONS: Array<{ value: ThinkingMode }> = [
  { value: 'high' },
  { value: 'medium' },
  { value: 'low' },
  { value: 'off' },
];

function ThinkingEffortControl({
  value,
  disabled,
  onChange,
}: {
  value: ThinkingMode;
  disabled: boolean;
  onChange(value: ThinkingMode): void;
}) {
  const { t } = useTranslation('agentChat');
  return (
    <div className="thinking-effort-control" role="group" aria-label={t('runtime.thinkingEffort')}>
      <span className="thinking-mode-label">{t('runtime.think')}</span>
      {THINKING_EFFORT_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          className={option.value === value ? 'selected' : undefined}
          aria-pressed={option.value === value}
          disabled={disabled}
          onClick={() => onChange(option.value)}
          title={t('runtime.thinkingEffortTitle', {
            label: t(`runtime.effort.${option.value}`),
          })}
        >
          {t(`runtime.effort.${option.value}`)}
        </button>
      ))}
    </div>
  );
}

function SwitchButton({
  label,
  enabled,
  disabled,
  title,
  onToggle,
}: {
  label: string;
  enabled: boolean;
  disabled: boolean;
  title: string;
  onToggle(): void;
}) {
  return (
    <button
      type="button"
      className={enabled ? 'runtime-toggle enabled' : 'runtime-toggle'}
      role="switch"
      aria-checked={enabled}
      disabled={disabled}
      onClick={onToggle}
      title={title}
    >
      <span>{label}</span>
      <i aria-hidden="true" />
    </button>
  );
}
