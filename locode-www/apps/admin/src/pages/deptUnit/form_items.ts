import type { FormItemConfig } from '@/components/types';

export const reloadUnitUserItems: FormItemConfig[] = [
  {
    key: 'userName',
    label: '姓名',
    type: 'Input',
    property: { allowClear: true, style: { width: 130 } },
  },
  { key: 'button', type: 'Button', property: { className: 'blue', htmlType: 'submit' } },
];
