import React from 'react';
import { SelectField } from './FlowFields';

type FlowBusinessSource = 'page' | 'api';

type FlowBusinessOption = {
  value: string;
  label: string;
};

export interface FlowBusinessFieldProps {
  label?: string | undefined;
  source: FlowBusinessSource;
  value: unknown;
  pageBusinessOptions?: FlowBusinessOption[] | undefined;
  apiBusinessOptions?: FlowBusinessOption[] | undefined;
  disabled?: boolean | undefined;
  required?: boolean | undefined;
  error?: string | undefined;
  onChange: (value: string) => void;
}

const EMPTY_OPTION_LABEL_BY_SOURCE: Record<FlowBusinessSource, string> = {
  page: '请选择页面',
  api: '请选择接口',
};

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

export function FlowBusinessField({
  label = '业务操作',
  source,
  value,
  pageBusinessOptions,
  apiBusinessOptions,
  disabled,
  required,
  error,
  onChange,
}: FlowBusinessFieldProps) {
  const businessOptions = React.useMemo(
    () =>
      buildBusinessOptions(
        source === 'api' ? apiBusinessOptions : pageBusinessOptions,
        value,
        source,
      ),
    [apiBusinessOptions, pageBusinessOptions, source, value],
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
