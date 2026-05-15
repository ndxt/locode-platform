import { Input } from 'antd';
import { useMemo } from 'react';
import { ExpressionDialog } from '@shenbi/expression-dialog';
import type { RuleSetExpressionProps } from '../types';

export default function SetExpression({
  value = '',
  readonly = false,
  params = [],
  onChange,
}: RuleSetExpressionProps) {
  const variables = useMemo(
    () =>
      params
        .filter((item) => item.key && item.name && item.type)
        .map((item) => ({ ...item, value: item.value ?? '' })),
    [params],
  );

  if (readonly) return <span>{value}</span>;

  return (
    <ExpressionDialog
      value={value}
      variables={variables}
      variableValueEditable
      trigger={({ value: triggerValue, openDialog }) => (
        <Input.TextArea
          value={triggerValue}
          readOnly
          rows={3}
          onClick={openDialog}
        />
      )}
      onConfirm={(formula) => onChange?.(formula)}
    />
  );
}
