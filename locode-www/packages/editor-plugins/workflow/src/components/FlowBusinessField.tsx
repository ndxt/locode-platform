import React from 'react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { SelectField } from './FlowFields';

type FlowBusinessSource = 'page' | 'api';

type FlowBusinessOption = {
  value: string;
  label: string;
};

interface FlowBusinessOptionsContextValue {
  pluginContext?: PluginContext | undefined;
}

export interface FlowBusinessFieldProps {
  label?: string | undefined;
  source: FlowBusinessSource;
  value: unknown;
  disabled?: boolean | undefined;
  required?: boolean | undefined;
  error?: string | undefined;
  onChange: (value: string) => void;
}

export interface FlowBusinessOptionsProviderProps {
  pluginContext?: PluginContext | undefined;
  children: React.ReactNode;
}

const FlowBusinessOptionsContext = React.createContext<FlowBusinessOptionsContextValue>({});

const EMPTY_OPTION_LABEL_BY_SOURCE: Record<FlowBusinessSource, string> = {
  page: '请选择页面',
  api: '请选择接口',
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
  const normalizedValue =
    source === 'api'
      ? trimmedValue.startsWith('gateway.')
        ? trimmedValue.slice('gateway.'.length)
        : trimmedValue
      : trimmedValue.startsWith('page.')
        ? trimmedValue.slice('page.'.length)
        : trimmedValue;
  const rawLabel =
    source === 'api'
      ? (record.label ?? record.name ?? record.fileName ?? normalizedValue)
      : (record.label ?? record.name ?? normalizedValue);

  return {
    value: normalizedValue,
    label: typeof rawLabel === 'string' && rawLabel.trim() ? rawLabel.trim() : normalizedValue,
  };
}

function queryBusinessOptions(
  pluginContext: PluginContext | undefined,
  source: FlowBusinessSource,
): FlowBusinessOption[] {
  return (pluginContext?.filesystem?.queryFileOptions?.(source) ?? [])
    .map((option: unknown) => normalizeBusinessOption(option, source))
    .filter(
      (option): option is FlowBusinessOption => Boolean(option?.value) && Boolean(option?.label),
    );
}

function buildBusinessOptions(
  options: FlowBusinessOption[] | undefined,
  currentValue: unknown,
  source: FlowBusinessSource,
) {
  const normalizedOptions = Array.isArray(options) ? options.filter((option) => option.value) : [];
  const current = typeof currentValue === 'string' ? currentValue.trim() : '';
  const defaultOption = { value: '', label: EMPTY_OPTION_LABEL_BY_SOURCE[source] };

  if (!current || normalizedOptions.some((option) => option.value === current)) {
    return [defaultOption, ...normalizedOptions];
  }

  return [defaultOption, { value: current, label: current }, ...normalizedOptions];
}

export function FlowBusinessOptionsProvider({
  pluginContext,
  children,
}: FlowBusinessOptionsProviderProps) {
  const contextValue = React.useMemo<FlowBusinessOptionsContextValue>(
    () => ({ pluginContext }),
    [pluginContext],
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
  required,
  error,
  onChange,
}: FlowBusinessFieldProps) {
  const { pluginContext } = React.useContext(FlowBusinessOptionsContext);
  const businessOptions = buildBusinessOptions(
    queryBusinessOptions(pluginContext, source),
    value,
    source,
  );

  return (
    <SelectField
      label={label}
      value={value}
      disabled={disabled}
      options={businessOptions}
      required={required}
      error={error}
      onChange={onChange}
    />
  );
}
