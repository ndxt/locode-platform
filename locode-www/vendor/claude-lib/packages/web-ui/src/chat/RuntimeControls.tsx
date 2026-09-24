import { useTranslation } from '@shenbi/i18n';
import type { ChatContextUsage } from './chatPanelTypes.js';
import { ContextUsageRing } from './ContextUsageRing.js';
import type { ThinkingEffortOption } from '../protocol.js';

export function RuntimeControls({
  hostStatus,
  rawEventCount,
  showEventCount = true,
  running,
  subagentsEnabled,
  thinkingEnabled,
  thinkingEffort,
  contextUsage,
  showSubagents = true,
  showThinking = true,
  onSubagentsEnabledChange,
  onThinkingEnabledChange,
  onThinkingEffortChange,
}: {
  hostStatus: 'loading' | 'ready' | 'error';
  rawEventCount: number;
  showEventCount?: boolean;
  running: boolean;
  subagentsEnabled: boolean;
  thinkingEnabled: boolean;
  thinkingEffort: ThinkingEffortOption;
  contextUsage?: ChatContextUsage;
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
        <SwitchButton
          label={t('runtime.subagents')}
          enabled={subagentsEnabled}
          disabled={disabled}
          title={t('runtime.allowSubagents')}
          onToggle={() => onSubagentsEnabledChange(!subagentsEnabled)}
        />
      )}
      {showThinking && (
        <>
          <ThinkingEffortControl
            value={thinkingEffort}
            disabled={!thinkingEnabled || disabled}
            onChange={onThinkingEffortChange}
          />
          <SwitchButton
            label={t('runtime.think')}
            enabled={thinkingEnabled}
            disabled={disabled}
            title={t('runtime.useThinking')}
            onToggle={() => onThinkingEnabledChange(!thinkingEnabled)}
          />
        </>
      )}
      {(showEventCount || hostStatus !== 'ready') && (
        <span className="chat-event-count">
          {hostStatus === 'ready'
            ? t('runtime.events', { count: rawEventCount })
            : t(`runtime.hostStatus.${hostStatus}`)}
        </span>
      )}
      <ContextUsageRing usage={contextUsage} />
    </div>
  );
}

const THINKING_EFFORT_OPTIONS: Array<{ value: ThinkingEffortOption }> = [
  { value: 'high' },
  { value: 'medium' },
  { value: 'low' },
];

function ThinkingEffortControl({
  value,
  disabled,
  onChange,
}: {
  value: ThinkingEffortOption;
  disabled: boolean;
  onChange(value: ThinkingEffortOption): void;
}) {
  const { t } = useTranslation('agentChat');
  return (
    <div className="thinking-effort-control" role="group" aria-label={t('runtime.thinkingEffort')}>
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
