import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { useTranslation } from '@shenbi/i18n';
import type { ModelOptions, ModelSelection } from './modelOptions.js';

export function ModelSelector({
  options,
  selection,
  focusToken,
  disabled,
  onApply,
}: {
  options: ModelOptions;
  selection: ModelSelection;
  focusToken: number;
  disabled: boolean;
  onApply(selection: ModelSelection): void;
}) {
  const { t } = useTranslation('agentChat');
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const value = modelSelectionKey(selection);
  const label = `${selection.provider}/${selection.model}`;
  const hasCurrentOption = options.providers.some(
    (provider) =>
      provider.provider === selection.provider && provider.models.includes(selection.model),
  );

  useEffect(() => {
    if (focusToken > 0 && !disabled) triggerRef.current?.focus();
  }, [disabled, focusToken]);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  function openWithKeyboard(event: KeyboardEvent<HTMLButtonElement>) {
    if (!['Enter', ' ', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    if (!disabled) setOpen(true);
  }

  function applySelection(nextSelection: ModelSelection) {
    onApply(nextSelection);
    setOpen(false);
    triggerRef.current?.focus();
  }

  return (
    <div className="model-selector" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="model-selector-trigger"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={openWithKeyboard}
        title={t('model.label')}
      >
        <span>{label}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <div
          className="model-selector-menu"
          id={menuId}
          role="listbox"
          aria-label={t('model.label')}
        >
          {!hasCurrentOption && (
            <ModelSelectorGroup
              label={t('model.current')}
              selection={selection}
              selectedValue={value}
              models={[selection.model]}
              onApply={applySelection}
            />
          )}
          {options.providers.map((provider) => (
            <ModelSelectorGroup
              key={provider.provider}
              label={provider.provider}
              selection={{ provider: provider.provider, model: '' }}
              selectedValue={value}
              models={provider.models}
              onApply={applySelection}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ModelSelectorGroup({
  label,
  selection,
  selectedValue,
  models,
  onApply,
}: {
  label: string;
  selection: ModelSelection;
  selectedValue: string;
  models: string[];
  onApply(selection: ModelSelection): void;
}) {
  return (
    <div className="model-selector-group">
      <div className="model-selector-group-label">{label}</div>
      {models.map((model) => {
        const optionSelection = { provider: selection.provider, model };
        const optionValue = modelSelectionKey(optionSelection);
        const selected = optionValue === selectedValue;
        return (
          <button
            key={optionValue}
            type="button"
            role="option"
            aria-selected={selected}
            className={selected ? 'model-selector-option selected' : 'model-selector-option'}
            onClick={() => onApply(optionSelection)}
          >
            <span>{model}</span>
            {selected && <Check size={14} aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}

function modelSelectionKey(selection: ModelSelection): string {
  return `${selection.provider}\u0000${selection.model}`;
}
