import React from 'react';
import { Button, Dropdown, Input, Switch } from 'antd';
import type { MenuProps } from 'antd';
import { ChevronDown } from 'lucide-react';

export interface BaseFieldProps {
  label: string;
  value: unknown;
  disabled?: boolean | undefined;
  placeholder?: string | undefined;
  textarea?: boolean | undefined;
  required?: boolean | undefined;
  error?: string | undefined;
  onChange: (value: string) => void;
}

export interface SelectFieldProps {
  label: string;
  value: unknown;
  disabled?: boolean | undefined;
  options: Array<{ value: string; label: string }>;
  error?: string | undefined;
  required?: boolean | undefined;
  showRequiredEmptyOption?: boolean | undefined;
  onChange: (value: string) => void;
}

export interface SuggestFieldProps {
  label: string;
  value: unknown;
  disabled?: boolean | undefined;
  placeholder?: string | undefined;
  options: Array<{ value: string; label: string }>;
  error?: string | undefined;
  required?: boolean | undefined;
  onChange: (value: string) => void;
}

export interface SwitchFieldProps {
  label: string;
  value: boolean | undefined;
  disabled?: boolean | undefined;
  onChange: (value: boolean) => void;
}

export function Field({
  label,
  value,
  disabled,
  placeholder,
  textarea,
  required,
  error,
  onChange,
}: BaseFieldProps) {
  const stringValue = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  const [draftValue, setDraftValue] = React.useState(stringValue);
  const isComposingRef = React.useRef(false);
  const lastCommittedValueRef = React.useRef(stringValue);

  React.useEffect(() => {
    if (stringValue !== lastCommittedValueRef.current && !isComposingRef.current) {
      setDraftValue(stringValue);
      lastCommittedValueRef.current = stringValue;
    }
  }, [stringValue]);

  React.useEffect(() => {
    if (disabled || isComposingRef.current || draftValue === lastCommittedValueRef.current) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      lastCommittedValueRef.current = draftValue;
      onChange(draftValue);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [disabled, draftValue, onChange]);

  const flushDraft = React.useCallback(() => {
    if (draftValue === lastCommittedValueRef.current) {
      return;
    }
    lastCommittedValueRef.current = draftValue;
    onChange(draftValue);
  }, [draftValue, onChange]);

  const controlClassName = `${textarea ? 'flow-config__textarea' : 'flow-config__input'}${error ? ' flow-config__control--invalid' : ''}`;
  return (
    <label className="flow-config__field">
      <span className="flow-config__field-label">
        {label}
        {required ? <span className="flow-config__field-required">*</span> : null}
      </span>
      {textarea ? (
        <textarea
          value={draftValue}
          disabled={disabled}
          placeholder={placeholder}
          className={controlClassName}
          aria-invalid={Boolean(error)}
          onBlur={flushDraft}
          onChange={(event) => setDraftValue(event.target.value)}
          onCompositionStart={() => {
            isComposingRef.current = true;
          }}
          onCompositionEnd={(event) => {
            isComposingRef.current = false;
            setDraftValue(event.currentTarget.value);
          }}
        />
      ) : (
        <input
          value={draftValue}
          disabled={disabled}
          placeholder={placeholder}
          className={controlClassName}
          aria-invalid={Boolean(error)}
          onBlur={flushDraft}
          onChange={(event) => setDraftValue(event.target.value)}
          onCompositionStart={() => {
            isComposingRef.current = true;
          }}
          onCompositionEnd={(event) => {
            isComposingRef.current = false;
            setDraftValue(event.currentTarget.value);
          }}
        />
      )}
      {error ? <span className="flow-config__field-error">{error}</span> : null}
    </label>
  );
}

export function SwitchField({
  label,
  value,
  disabled,
  onChange,
}: SwitchFieldProps) {
  return (
    <label className="flow-config__field">
      <span className="flow-config__field-label">{label}</span>
      <Switch
        className="flow-config__field--switch"
        size="small"
        checked={value === true}
        disabled={disabled === true}
        onChange={(checked) => onChange(checked)}
      />
    </label>
  );
}

export function SelectField({
  label,
  value,
  disabled,
  options,
  error,
  required,
  showRequiredEmptyOption = true,
  onChange,
}: SelectFieldProps) {
  const resolvedOptions = React.useMemo(() => {
    if (!required || !showRequiredEmptyOption || options.some((option) => option.value === '')) {
      return options;
    }
    return [{ value: '', label: `请选择${label}` }, ...options];
  }, [label, options, required, showRequiredEmptyOption]);

  return (
    <label className="flow-config__field">
      <span className="flow-config__field-label">
        {label}
        {required ? <span className="flow-config__field-required">*</span> : null}
      </span>
      <select
        value={typeof value === 'string' ? value : ''}
        disabled={disabled}
        className={`flow-config__select${error ? ' flow-config__control--invalid' : ''}`}
        aria-invalid={Boolean(error)}
        onChange={(event) => onChange(event.target.value)}
      >
        {resolvedOptions.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {error ? <span className="flow-config__field-error">{error}</span> : null}
    </label>
  );
}

export function SuggestField({
  label,
  value,
  disabled,
  placeholder,
  options,
  error,
  required,
  onChange,
}: SuggestFieldProps) {
  const stringValue = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  const [draftValue, setDraftValue] = React.useState(stringValue);
  const isComposingRef = React.useRef(false);
  const lastCommittedValueRef = React.useRef(stringValue);

  React.useEffect(() => {
    if (stringValue !== lastCommittedValueRef.current && !isComposingRef.current) {
      setDraftValue(stringValue);
      lastCommittedValueRef.current = stringValue;
    }
  }, [stringValue]);

  React.useEffect(() => {
    if (disabled || isComposingRef.current || draftValue === lastCommittedValueRef.current) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      lastCommittedValueRef.current = draftValue;
      onChange(draftValue);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [disabled, draftValue, onChange]);

  const flushDraft = React.useCallback(() => {
    if (draftValue === lastCommittedValueRef.current) {
      return;
    }
    lastCommittedValueRef.current = draftValue;
    onChange(draftValue);
  }, [draftValue, onChange]);

  const menuItems = React.useMemo<NonNullable<MenuProps['items']>>(
    () =>
      options.map((option) => ({
        key: option.value,
        label: option.label,
      })),
    [options],
  );

  const handleMenuClick = React.useCallback<NonNullable<MenuProps['onClick']>>(
    ({ key }) => {
      const nextValue = String(key);
      setDraftValue(nextValue);
      lastCommittedValueRef.current = nextValue;
      onChange(nextValue);
    },
    [onChange],
  );

  return (
    <label className="flow-config__field">
      <span className="flow-config__field-label">
        {label}
        {required ? <span className="flow-config__field-required">*</span> : null}
      </span>
      <div className="flow-config__suggest">
        <Input
          value={draftValue}
          disabled={Boolean(disabled)}
          placeholder={placeholder}
          {...(error ? { status: 'error' as const } : {})}
          className={`flow-config__suggest-input${error ? ' flow-config__control--invalid' : ''}`}
          aria-invalid={Boolean(error)}
          onBlur={flushDraft}
          onChange={(event) => setDraftValue(event.target.value)}
          onCompositionStart={() => {
            isComposingRef.current = true;
          }}
          onCompositionEnd={(event) => {
            isComposingRef.current = false;
            setDraftValue(event.currentTarget.value);
          }}
        />
        <Dropdown
          menu={{ items: menuItems, onClick: handleMenuClick }}
          trigger={['click']}
          disabled={disabled || menuItems.length === 0}
          classNames={{ root: 'flow-config__suggest-dropdown' }}
        >
          <Button
            type="default"
            disabled={Boolean(disabled)}
            className={`flow-config__suggest-trigger${error ? ' flow-config__control--invalid' : ''}`}
            aria-label="选择内置机构表达式"
            icon={<ChevronDown size={14} />}
          />
        </Dropdown>
      </div>
      {error ? <span className="flow-config__field-error">{error}</span> : null}
    </label>
  );
}
