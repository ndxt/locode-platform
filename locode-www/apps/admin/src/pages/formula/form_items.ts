import type { FormItemConfig } from '@/components/types';

export const reloadFormulaItems: FormItemConfig[] = [
  {
    key: 'formulaName',
    label: '名称',
    type: 'Input',
    property: { allowClear: true, style: { width: 180 } },
  },
  {
    key: 'button',
    type: 'Button',
    property: { className: 'blue', htmlType: 'submit', text: '查询' },
  },
];
