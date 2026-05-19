import React from 'react';
import { getPluginStorageAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import { SelectField } from './FlowFields';

type FlowBusinessSource = 'page' | 'api' | 'flow';

type FlowBusinessOption = {
  value: string;
  label: string;
};

interface FlowBusinessOptionsContextValue {
  pluginContext?: PluginContext | undefined;
  currentFlowId?: string | undefined;
  currentFlowDocumentId?: string | undefined;
}

export interface FlowBusinessFieldProps {
  label?: string | undefined;
  source: FlowBusinessSource;
  value: unknown;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  required?: boolean | undefined;
  error?: string | undefined;
  onChange: (value: string) => void;
}

export interface FlowBusinessOptionsProviderProps {
  pluginContext?: PluginContext | undefined;
  currentFlowId?: string | undefined;
  currentFlowDocumentId?: string | undefined;
  children: React.ReactNode;
}

const FlowBusinessOptionsContext = React.createContext<FlowBusinessOptionsContextValue>({});

const EMPTY_OPTION_LABEL_BY_SOURCE: Record<FlowBusinessSource, string> = {
  page: '请选择页面',
  api: '请选择接口',
  flow: '请选择流程',
};

function normalizeBusinessOption(
  option: unknown,
  source: FlowBusinessSource,
): FlowBusinessOption | undefined {
  if (!option || typeof option !== 'object') {
    return undefined;
  }

  const record = option as Record<string, unknown>;
  const rawValue = record.rawValue ?? record.value ?? record.id ?? record.path;
  if (typeof rawValue !== 'string' || !rawValue.trim()) {
    return undefined;
  }

  const trimmedValue = rawValue.trim();
  const valuePrefix = source === 'api' ? 'gateway' : source;
  const prefixedValue = valuePrefix + '.';
  const normalizedValue = trimmedValue.startsWith(prefixedValue)
    ? trimmedValue.slice(prefixedValue.length)
    : trimmedValue;
  const rawLabel = record.label ?? record.name ?? record.fileName ?? normalizedValue;

  return {
    value: normalizedValue,
    label: typeof rawLabel === 'string' && rawLabel.trim() ? rawLabel.trim() : normalizedValue,
  };
}

export function queryBusinessOptions(
  pluginContext: PluginContext | undefined,
  source: FlowBusinessSource,
  currentFlowId: string | undefined,
  currentFlowDocumentId: string | undefined,
): FlowBusinessOption[] {
  const excludedFlowIds = new Set(
    [currentFlowId, currentFlowDocumentId]
      .filter((value): value is string => typeof value === 'string' && Boolean(value.trim()))
      .map((value) => value.trim()),
  );

  const filesystem = pluginContext ? getPluginStorageAccess(pluginContext).filesystem : undefined;

  return (filesystem?.queryFileOptions?.(source) ?? [])
    .map((option: unknown) => normalizeBusinessOption(option, source))
    .filter(
      (option): option is FlowBusinessOption => Boolean(option?.value) && Boolean(option?.label),
    )
    .filter((option) => source !== 'flow' || !excludedFlowIds.has(option.value));
}

export function buildBusinessOptions(
  options: FlowBusinessOption[] | undefined,
  currentValue: unknown,
  source: FlowBusinessSource,
) {
  const normalizedOptions = Array.isArray(options) ? options.filter((option) => option.value) : [];
  const current = typeof currentValue === 'string' ? currentValue.trim() : '';
  const defaultOption = { value: '', label: EMPTY_OPTION_LABEL_BY_SOURCE[source] };
  const noOperationOption = { value: 'NO', label: '无操作' };
  const optionsWithNoOperation =
    source !== 'page' || normalizedOptions.some((option) => option.value === noOperationOption.value)
      ? normalizedOptions
      : [noOperationOption, ...normalizedOptions];

  if (!current || optionsWithNoOperation.some((option) => option.value === current)) {
    return [defaultOption, ...optionsWithNoOperation];
  }

  return [defaultOption, { value: current, label: current }, ...optionsWithNoOperation];
}

export function FlowBusinessOptionsProvider({
  pluginContext,
  currentFlowId,
  currentFlowDocumentId,
  children,
}: FlowBusinessOptionsProviderProps) {
  const contextValue = React.useMemo<FlowBusinessOptionsContextValue>(
    () => ({ pluginContext, currentFlowId, currentFlowDocumentId }),
    [currentFlowDocumentId, currentFlowId, pluginContext],
  );

  return (
    <FlowBusinessOptionsContext.Provider value={contextValue}>
      {children}
    </FlowBusinessOptionsContext.Provider>
  );
}

export function FlowBusinessField({
  label = '业务操作',
  source,
  value,
  disabled,
  readOnly,
  required,
  error,
  onChange,
}: FlowBusinessFieldProps) {
  const { pluginContext, currentFlowId, currentFlowDocumentId } = React.useContext(
    FlowBusinessOptionsContext,
  );
  const businessOptions = buildBusinessOptions(
    queryBusinessOptions(pluginContext, source, currentFlowId, currentFlowDocumentId),
    value,
    source,
  );

  return (
    <SelectField
      label={label}
      value={value}
      disabled={disabled}
      readOnly={readOnly}
      options={businessOptions}
      required={required}
      error={error}
      onChange={onChange}
    />
  );
}

