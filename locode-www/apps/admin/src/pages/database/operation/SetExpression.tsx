import { Input } from 'antd';
import { useState } from 'react';
import { Expression, Modal } from '@/components';
import type { SetExpressionProps } from '../types';

export default function SetExpression({ value = '', onOk }: SetExpressionProps) {
  const [formula, setFormula] = useState('');

  const afterOpen = (read: () => void): void => {
    setFormula(value || '');
    read();
  };

  return (
    <Modal
      title="生成表达式"
      width={800}
      styles={{ body: { display: 'flex', minHeight: 400, maxHeight: 600 } }}
      after={afterOpen}
      submit={() => {
        onOk?.(formula);
        return true;
      }}
    >
      <Input.TextArea
        key="trigger"
        value={value}
        readOnly
        rows={3}
        style={{ width: 255, margin: '0 -5px' }}
      />
      <Expression value={formula} onChange={setFormula} />
    </Modal>
  );
}
