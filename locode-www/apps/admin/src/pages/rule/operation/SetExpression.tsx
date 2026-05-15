import { Input } from 'antd';
import { useMemo } from 'react';
import { ExpressionDialog } from '@shenbi/expression-dialog';
import { ruleApi } from '@/api';
import type { RuleSetExpressionProps } from '../types';

export default function SetExpression({
  value = '',
  readonly = false,
  params = [],
  onChange,
}: RuleSetExpressionProps) {
  const variables = useMemo(
    () => [
      {
        key: 'checkValue',
        name: '校验值',
        type: 'checkValue',
        value: '',
      },
      ...params
        .filter((item) => item.key && item.name && item.type)
        .map((item) => ({ ...item, value: item.value ?? '' })),
    ],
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
      onCalculate={async ({ value: formula, variables: draftVariables }) => {
        const response = await ruleApi.test({
          formula,
          params: draftVariables.reduce<Record<string, string>>((data, item) => {
            const key = String(item.key ?? item.name ?? '').trim();
            if (key) {
              data[key] = String(item.value ?? '');
            }
            return data;
          }, {}),
        });
        const payload = response?.data as { code?: number; data?: unknown } | undefined;
        return payload?.code === 0 ? `计算结果：${payload.data ?? '暂无结果'}` : undefined;
      }}
    />
  );
}
