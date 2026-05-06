import { Input } from 'antd';
import { useMemo, useState } from 'react';
import { Expression, Modal } from '@/components';
import type { RuleSetExpressionProps } from '../types';

export default function SetExpression({
  value = '',
  readonly = false,
  params = [],
  onChange,
}: RuleSetExpressionProps) {
  const [formula, setFormula] = useState('');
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

  const afterOpen = (read: () => void): void => {
    setFormula(value || '');
    read();
  };

  return (
    <Modal
      title="规则表达式"
      width={800}
      styles={{ body: { display: 'flex', minHeight: 400, maxHeight: 600 } }}
      after={afterOpen}
      submit={() => {
        onChange?.(formula);
        return true;
      }}
    >
      <Input.TextArea
        key="trigger"
        value={value}
        readOnly
        rows={3}
        style={{ width: 470, margin: '0 -5px' }}
      />
      <Expression value={formula} params={variables} onChange={setFormula} />
    </Modal>
  );
}
