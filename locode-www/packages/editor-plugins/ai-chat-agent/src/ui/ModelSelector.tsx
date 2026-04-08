import type { ModelGroup } from '../hooks/useAgentModels';

interface ModelSelectorProps {
  groups: ModelGroup[];
  value: string;
  onChange(value: string): void;
  disabled?: boolean;
}

export function ModelSelector({
  groups,
  value,
  onChange,
  disabled = false,
}: ModelSelectorProps) {
  return (
    <label className="flex min-w-0 flex-1 flex-col gap-1">
      <span className="text-[10px] uppercase tracking-wider text-text-secondary">Model</span>
      <select
        className="h-8 rounded border border-border-ide bg-bg-canvas px-2 text-[12px] text-text-primary outline-none"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
      >
        {groups.map((group) => (
          <optgroup key={group.provider} label={group.label}>
            {group.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
