import React, { useMemo } from 'react';
import type { PageSchema } from '@shenbi/schema';
import { VariableSelectInput } from './VariableSelectInput';

export interface MethodBindInputProps {
  value: string;
  methods: string[];
  onChange: (method: string) => void;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  disabled?: boolean;
}

function buildMethodSchema(methods: string[]): PageSchema {
  return {
    methods: Object.fromEntries(
      [...new Set(methods)].map((methodName) => [
        methodName,
        { body: [] },
      ]),
    ),
    body: [],
  };
}

export function MethodBindInput({
  value,
  methods,
  onChange,
  placeholder = 'bind method...',
  className = '',
  ariaLabel,
  disabled = false,
}: MethodBindInputProps) {
  const schema = useMemo(() => buildMethodSchema(methods), [methods]);

  return (
    <VariableSelectInput
      mode="single"
      schema={schema}
      value={value}
      onChange={(method) => onChange(method.trim())}
      placeholder={placeholder}
      className={className}
      ariaLabel={ariaLabel}
      disabled={disabled}
      allowedCategories={['methods']}
      allowMissingSelections={true}
      showTypeHint={false}
      mapOptionToValue={(option) => option.rawValue ?? option.label}
      mapOptionToLabel={(option) => `${option.label}()`}
      normalizeOnCommit={(method) => method.trim()}
    />
  );
}
