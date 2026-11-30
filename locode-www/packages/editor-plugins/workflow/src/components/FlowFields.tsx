import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import React from 'react';
import { Button, Dropdown, Input, Switch, Tooltip } from 'antd';
import type { MenuProps } from 'antd';
import { ExpressionDialog } from '@shenbi/expression-tools';
import type { ExpressionVariable } from '@shenbi/expression-tools';
import { FormulaDialog } from '@shenbi/formula-tools';
import type { FormulaExpressionValue } from '@shenbi/formula-tools';
import { ChevronDown, FunctionSquare } from 'lucide-react';
import { flowExpressionFunctions } from './flow-expression-functions';
import { FlowBusinessOptionsContext } from './flow-business-options-context';
import type {
  BaseFieldProps,
  SelectFieldProps,
  SuggestFieldProps,
  SwitchFieldProps,
  UnitSuggestFieldProps,
} from '../types';

const FLOW_CUSTOM_FUNCTION_GROUPS = [
  {
    key: 'workflow-api-calls',
    get title() {
      return workflowText('flowFields.FLOW_CUSTOM_FUNCTION_GROUPS.title.workflowApiCalls');
    },
    items: flowExpressionFunctions,
  },
];

const FlowExpressionVariablesContext = React.createContext<ExpressionVariable[]>([]);

export function FlowExpressionVariablesProvider({
  variables,
  children,
}: {
  variables: ExpressionVariable[];
  children: React.ReactNode;
}) {
  const locale = useCurrentLocale();
  return (
    <FlowExpressionVariablesContext.Provider value={variables}>
      {children}
    </FlowExpressionVariablesContext.Provider>
  );
}

export function Field({
  label,
  value,
  disabled,
  placeholder,
  textarea,
  expression,
  required,
  error,
  onChange,
}: BaseFieldProps) {
  const locale = useCurrentLocale();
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
      {textarea && expression ? (
        <ExpressionDialog
          value={draftValue}
          disabled={disabled}
          variables={expressionVariables.length > 0 ? expressionVariables : undefined}
          customFunctionGroups={FLOW_CUSTOM_FUNCTION_GROUPS}
          includeDefaultCheckValue={false}
          variableValueEditable
          variableValuePlaceholder={workflowText(
            'flowFields.Field.variableValuePlaceholder.enterAValue',
          )}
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

export function SwitchField({ label, value, disabled, onChange }: SwitchFieldProps) {
  const locale = useCurrentLocale();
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
  labelAction,
  value,
  disabled,
  options,
  error,
  required,
  showRequiredEmptyOption = true,
  onChange,
}: SelectFieldProps) {
  const locale = useCurrentLocale();
  const controlId = React.useId();
  const resolvedOptions = React.useMemo(() => {
    if (!required || !showRequiredEmptyOption || options.some((option) => option.value === '')) {
      return options;
    }
    return [
      { value: '', label: workflowText('flowFields.selectField', { label: label }) },
      ...options,
    ];
  }, [label, options, required, showRequiredEmptyOption, locale]);

  return (
    <div className="flow-config__field">
      <div className="flow-config__field-header">
        <label htmlFor={controlId} className="flow-config__field-label">
          {label}
          {required ? <span className="flow-config__field-required">*</span> : null}
        </label>
        {labelAction}
      </div>
      <select
        id={controlId}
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
    </div>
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
  const locale = useCurrentLocale();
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
            aria-label={workflowText(
              'flowFields.SuggestField.aria-label.selectABuiltInOrganizationExpression',
            )}
            icon={<ChevronDown size={14} />}
          />
        </Dropdown>
      </div>
      {error ? <span className="flow-config__field-error">{error}</span> : null}
    </label>
  );
}

export function UnitSuggestField({
  label,
  value,
  disabled,
  placeholder,
  options,
  error,
  required,
  onChange,
}: UnitSuggestFieldProps) {
  const locale = useCurrentLocale();
  const { pluginContext } = React.useContext(FlowBusinessOptionsContext);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const stringValue = typeof value === 'string' || typeof value === 'number' ? String(value) : '';

  const handleFormulaConfirm = React.useCallback(
    (formulaValue: FormulaExpressionValue) => {
      onChange(formulaValue.expression);
      setDialogOpen(false);
    },
    [onChange],
  );

  const handleFormulaCancel = React.useCallback(() => {
    setDialogOpen(false);
  }, []);

  const currentFormulaValue = React.useMemo<FormulaExpressionValue>(
    () => ({
      id: '',
      name: label,
      expression: stringValue,
      description: '',
    }),
    [label, stringValue],
  );

  return (
    <>
      <div className="flow-config__unit-suggest">
        <SuggestField
          label={label}
          value={value}
          disabled={disabled}
          placeholder={placeholder}
          options={options}
          error={error}
          required={required}
          onChange={onChange}
        />
        <Tooltip
          title={workflowText('flowFields.UnitSuggestField.title.openFormulaEditor')}
          placement="top"
        >
          <FunctionSquare
            size={14}
            className={`flow-config__unit-suggest-formula-btn${disabled ? ' flow-config__unit-suggest-formula-btn--disabled' : ''}`}
            onClick={disabled ? undefined : () => setDialogOpen(true)}
          />
        </Tooltip>
      </div>
      <FormulaDialog
        topUnit={pluginContext?.backend?.topUnit}
        open={dialogOpen}
        value={currentFormulaValue}
        referenceKinds={['organization']}
        onCancel={handleFormulaCancel}
        onConfirm={handleFormulaConfirm}
      />
    </>
  );
}
