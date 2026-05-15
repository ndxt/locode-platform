import { Input } from 'antd';
import { ExpressionDialog } from '@shenbi/expression-dialog';
import type { SetExpressionProps } from '../types';

export default function SetExpression({ value = '', onOk }: SetExpressionProps) {
  return (
    <ExpressionDialog
      value={value}
      title="生成表达式"
      trigger={({ value: triggerValue, openDialog }) => (
        <Input.TextArea
          value={triggerValue}
          readOnly
          rows={3}
          style={{ width: 255, margin: '0 -5px' }}
          onClick={openDialog}
        />
      )}
      onConfirm={(formula) => onOk?.(formula)}
    />
  );
}
