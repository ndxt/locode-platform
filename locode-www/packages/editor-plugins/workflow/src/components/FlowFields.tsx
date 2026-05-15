import React from 'react';
import { Button, Dropdown, Input, Switch } from 'antd';
import type { MenuProps } from 'antd';
import { ExpressionDialog } from '@shenbi/expression-dialog';
import type { ExpressionVariable } from '@shenbi/expression-dialog';
import { ChevronDown } from 'lucide-react';
import { flowExpressionFunctions } from './flow-expression-functions';

const FLOW_CUSTOM_FUNCTION_GROUPS = [
  { title: '流程接口调用', items: flowExpressionFunctions },
];

const FlowExpressionVariablesContext = React.createContext<ExpressionVariable[]>([]);

export function FlowExpressionVariablesProvider({
  variables,
  children,
}: {
  variables: ExpressionVariable[];
  children: React.ReactNode;
}) {
  return (
    <FlowExpressionVariablesContext.Provider value={variables}>
      {children}
    </FlowExpressionVariablesContext.Provider>
  );
}

export interface BaseFieldProps {
  label: string;
  value: unknown;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  placeholder?: string | undefined;
  textarea?: boolean | undefined;
  expression?: boolean | undefined;
  required?: boolean | undefined;
  error?: string | undefined;
  onChange: (value: string) => void;
}

export interface SelectFieldProps {
  label: string;
  value: unknown;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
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
  readOnly?: boolean | undefined;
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
  readOnly?: boolean | undefined;
  onChange: (value: boolean) => void;
}

export function Field({
  label,
  value,
  disabled,
  readOnly,
  placeholder,
  textarea,
  expression,
  required,
  error,
  onChange,
}: BaseFieldProps) {
  const stringValue = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  const expressionVariables = React.useContext(FlowExpressionVariablesContext);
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
    if (disabled || readOnly || isComposingRef.current || draftValue === lastCommittedValueRef.current) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      lastCommittedValueRef.current = draftValue;
      onChange(draftValue);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [disabled, readOnly, draftValue, onChange]);

  const flushDraft = React.useCallback(() => {
    if (draftValue === lastCommittedValueRef.current) {
      return;
    }
    lastCommittedValueRef.current = draftValue;
    onChange(draftValue);
  }, [draftValue, onChange]);

  const controlClassName = `${textarea ? 'flow-config__textarea' : 'flow-config__input'}${error ? ' flow-config__control--invalid' : ''}`;

  if (readOnly) {
    return (
      <label className="flow-config__field">
        <span className="flow-config__field-label">
          {label}
          {required ? <span className="flow-config__field-required">*</span> : null}
        </span>
        <div className={textarea ? 'flow-config__readonly-textarea' : 'flow-config__readonly'}>
          {stringValue || '-'}
        </div>
      </label>
    );
  }

  return (
    <label className="flow-config__field">
      <span className="flow-config__field-label">
        {label}
        {required ? <span className="flow-config__field-required">*</span> : null}
      </span>
      {textarea && expression ? (
        <ExpressionDialog
          value={draftValue}
          disabled={disabled}
          readOnly={readOnly}
          placeholder={placeholder}
          variables={expressionVariables.length > 0 ? expressionVariables : undefined}
          customFunctionGroups={FLOW_CUSTOM_FUNCTION_GROUPS}
          includeDefaultCheckValue={false}
          variableValueEditable
          variableValuePlaceholder="请输入"
          onChange={(nextValue) => {
            setDraftValue(nextValue);
            if (nextValue !== lastCommittedValueRef.current) {
              lastCommittedValueRef.current = nextValue;
              onChange(nextValue);
            }
          }}
          trigger={({ value: triggerValue, openDialog }) => (
            <textarea
              value={triggerValue}
              disabled={disabled}
              placeholder={placeholder}
              className={controlClassName}
              aria-invalid={Boolean(error)}
              onBlur={flushDraft}
              onClick={openDialog}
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
        />
      ) : textarea ? (
        <textarea
          value={draftValue}
          disabled={disabled}
          readOnly={readOnly}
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
  readOnly,
  onChange,
}: SwitchFieldProps) {
  if (readOnly) {
    return (
      <label className="flow-config__field">
        <span className="flow-config__field-label">{label}</span>
        <div className="flow-config__readonly">{value === true ? '开启' : '关闭'}</div>
      </label>
    );
  }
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
  readOnly,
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

  if (readOnly) {
    const displayValue = resolvedOptions.find((opt) => opt.value === value)?.label || value || '-';
    return (
      <label className="flow-config__field">
        <span className="flow-config__field-label">
          {label}
          {required ? <span className="flow-config__field-required">*</span> : null}
        </span>
        <div className="flow-config__readonly">{String(displayValue)}</div>
      </label>
    );
  }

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
  readOnly,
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
    if (disabled || readOnly || isComposingRef.current || draftValue === lastCommittedValueRef.current) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      lastCommittedValueRef.current = draftValue;
      onChange(draftValue);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [disabled, readOnly, draftValue, onChange]);

  const flushDraft = React.useCallback(() => {
    if (draftValue === lastCommittedValueRef.current) {
      return;
    }
    lastCommittedValueRef.current = draftValue;
    onChange(draftValue);
  }, [draftValue, onChange]);

  if (readOnly) {
    return (
      <label className="flow-config__field">
        <span className="flow-config__field-label">
          {label}
          {required ? <span className="flow-config__field-required">*</span> : null}
        </span>
        <div className="flow-config__readonly">{stringValue || '-'}</div>
      </label>
    );
  }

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
