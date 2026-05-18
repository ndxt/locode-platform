import type { ChatContextUsage } from './chatPanelTypes.js'
import { ContextUsageRing } from './ContextUsageRing.js'
import type { ThinkingEffortOption } from '../protocol.js'

export function RuntimeControls({
  hostStatus,
  rawEventCount,
  running,
  subagentsEnabled,
  thinkingEnabled,
  thinkingEffort,
  contextUsage,
  onSubagentsEnabledChange,
  onThinkingEnabledChange,
  onThinkingEffortChange,
}: {
  hostStatus: 'loading' | 'ready' | 'error'
  rawEventCount: number
  running: boolean
  subagentsEnabled: boolean
  thinkingEnabled: boolean
  thinkingEffort: ThinkingEffortOption
  contextUsage?: ChatContextUsage
  onSubagentsEnabledChange(enabled: boolean): void
  onThinkingEnabledChange(enabled: boolean): void
  onThinkingEffortChange(effort: ThinkingEffortOption): void
}) {
  const disabled = running || hostStatus === 'loading'
  return (
    <div className="chat-runtime-controls">
      <SwitchButton
        label="Subagents"
        enabled={subagentsEnabled}
        disabled={disabled}
        title="Allow subagents"
        onToggle={() => onSubagentsEnabledChange(!subagentsEnabled)}
      />
      <ThinkingEffortControl
        value={thinkingEffort}
        disabled={!thinkingEnabled || disabled}
        onChange={onThinkingEffortChange}
      />
      <SwitchButton
        label="Think"
        enabled={thinkingEnabled}
        disabled={disabled}
        title="Use provider-native thinking"
        onToggle={() => onThinkingEnabledChange(!thinkingEnabled)}
      />
      <span className="chat-event-count">{hostStatus === 'ready' ? `${rawEventCount} events` : hostStatus}</span>
      <ContextUsageRing usage={contextUsage} />
    </div>
  )
}

const THINKING_EFFORT_OPTIONS: Array<{ value: ThinkingEffortOption; label: string }> = [
  { value: 'high', label: '高' },
  { value: 'medium', label: '中' },
  { value: 'low', label: '低' },
]

function ThinkingEffortControl({
  value,
  disabled,
  onChange,
}: {
  value: ThinkingEffortOption
  disabled: boolean
  onChange(value: ThinkingEffortOption): void
}) {
  return (
    <div className="thinking-effort-control" role="group" aria-label="Thinking effort">
      {THINKING_EFFORT_OPTIONS.map(option => (
        <button
          key={option.value}
          type="button"
          className={option.value === value ? 'selected' : undefined}
          aria-pressed={option.value === value}
          disabled={disabled}
          onClick={() => onChange(option.value)}
          title={`Thinking effort: ${option.value}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

function SwitchButton({
  label,
  enabled,
  disabled,
  title,
  onToggle,
}: {
  label: string
  enabled: boolean
  disabled: boolean
  title: string
  onToggle(): void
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
  )
}
