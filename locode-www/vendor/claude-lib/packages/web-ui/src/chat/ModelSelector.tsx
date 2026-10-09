import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, LetterText, RotateCw, Sparkles } from 'lucide-react';
import { useTranslation } from '@shenbi/i18n';
import {
  modelContextForSelection,
  type ModelContextMetadata,
  type ModelOptions,
  type ModelSelection,
} from './modelOptions.js';

export function ModelSelector({
  options,
  selection,
  focusToken,
  disabled,
  onApply,
  status = 'ready',
  onRetry,
}: {
  options: ModelOptions;
  selection: ModelSelection;
  focusToken: number;
  disabled: boolean;
  onApply(selection: ModelSelection): void;
  status?: 'loading' | 'ready' | 'error';
  onRetry?(): void;
}) {
  const { t } = useTranslation('agentChat');
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const value = modelSelectionKey(selection);
  const label =
    status === 'loading'
      ? t('model.loading')
      : status === 'error'
        ? t('model.loadFailed')
        : `${selection.provider}/${selection.model}`;
  const unavailable = disabled || status !== 'ready';
  const selectedMetadata = modelContextForSelection(options, selection);
  const hasCurrentOption = options.providers.some(
    (provider) =>
      provider.provider === selection.provider && provider.models.includes(selection.model),
  );

  useEffect(() => {
    if (focusToken > 0 && !unavailable) triggerRef.current?.focus();
  }, [unavailable, focusToken]);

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
    if (unavailable) setOpen(false);
  }, [unavailable]);

  function openWithKeyboard(event: KeyboardEvent<HTMLButtonElement>) {
    if (!['Enter', ' ', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    if (!unavailable) setOpen(true);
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
        disabled={unavailable}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={openWithKeyboard}
        title={t('model.label')}
      >
        <ModelModalityIcon metadata={selectedMetadata} />
        <span>{label}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {status === 'error' && onRetry && (
        <button
          type="button"
          className="icon-button subtle-button model-selector-retry"
          onClick={onRetry}
          title={t('model.retry')}
        >
          <RotateCw size={15} aria-hidden="true" />
          <span>{t('model.retry')}</span>
        </button>
      )}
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
              options={options}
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
              options={options}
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
  options,
  onApply,
}: {
  label: string;
  selection: ModelSelection;
  selectedValue: string;
  models: string[];
  options: ModelOptions;
  onApply(selection: ModelSelection): void;
}) {
  return (
    <div className="model-selector-group">
      <div className="model-selector-group-label">{label}</div>
      {models.map((model) => {
        const optionSelection = { provider: selection.provider, model };
        const optionValue = modelSelectionKey(optionSelection);
        const selected = optionValue === selectedValue;
        const metadata = modelContextForSelection(options, optionSelection);
        return (
          <button
            key={optionValue}
            type="button"
            role="option"
            aria-selected={selected}
            className={selected ? 'model-selector-option selected' : 'model-selector-option'}
            onClick={() => onApply(optionSelection)}
          >
            <span className="model-selector-option-main">
              <ModelModalityIcon metadata={metadata} />
              <span>{model}</span>
            </span>
            {selected && <Check size={14} aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}

function ModelModalityIcon({ metadata }: { metadata?: ModelContextMetadata }) {
  const multimodal = hasVisualInput(metadata?.modalities);
  const label = multimodal ? '多模态：支持图像/视频输入' : '纯文本模型';
  const Icon = multimodal ? Sparkles : LetterText;
  return (
    <span
      className={multimodal ? 'model-modality-icon multimodal' : 'model-modality-icon text'}
      title={label}
      aria-label={label}
    >
      <Icon size={13} aria-hidden="true" />
    </span>
  );
}

function hasVisualInput(modalities: string[] | undefined): boolean {
  return Boolean(
    modalities?.some((item) => ['image', 'video', 'audio', 'vision'].includes(item.toLowerCase())),
  );
}

function modelSelectionKey(selection: ModelSelection): string {
  return `${selection.provider}\u0000${selection.model}`;
}
