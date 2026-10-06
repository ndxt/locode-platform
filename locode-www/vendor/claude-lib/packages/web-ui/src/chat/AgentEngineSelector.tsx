import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from '@shenbi/i18n/core';
import type { AgentEngineId } from '@local/claude-code-agent-runtime/browser';
import type { ChatEngineOption } from './chatPanelTypes.js';

export function AgentEngineSelector({
  value,
  options,
  disabled,
  onChange,
}: {
  value: AgentEngineId;
  options: ChatEngineOption[];
  disabled: boolean;
  onChange(engineId: AgentEngineId): void;
}) {
  useCurrentLocale();
  const current = options.find((option) => option.id === value);
  return (
    <label
      className="agent-engine-selector"
      title={current?.description}
      aria-label={i18n.t('engine.label', { ns: 'agentChat' })}
    >
      <span aria-hidden="true">{value === 'pi' ? 'π' : 'C'}</span>
      <select
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value as AgentEngineId)}
      >
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
