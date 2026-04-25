import type { FormItemConfig } from '@/components/types';
import type { FormulaAppointType } from './types';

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

export const setFormulaItems: FormItemConfig[] = [
  { key: 'formulaName', label: '名称', type: 'Input', validate: true },
  {
    key: 'roleFormula',
    label: '表达式',
    type: 'Textarea',
    attrs: { className: 'full-width', labelCol: { span: 4 } },
    property: { rows: 2 },
  },
  {
    key: 'formulaDesc',
    label: '描述',
    type: 'Textarea',
    attrs: { className: 'full-width', labelCol: { span: 4 } },
    property: { rows: 2 },
  },
];

export const appointTitle: Record<FormulaAppointType, string> = {
  U: '用户',
  D: '机构',
  RO: '角色',
  XZ: '职务',
};

export function setAppointItems(type: FormulaAppointType): FormItemConfig[] {
  const items = {
    U: [
      {
        key: 'value',
        label: '用户',
        type: 'UserSelect',
        property: { mode: 'multiple', style: { width: 370 } },
      },
    ],
    D: [
      {
        key: 'value',
        label: '机构',
        type: 'UnitSelect',
        property: { multiple: true, style: { width: 370 } },
      },
    ],
    RO: [
      {
        key: 'value',
        label: '角色',
        type: 'RoleSelect',
        property: { multiple: true, style: { width: 370 } },
      },
    ],
    XZ: [
      {
        key: 'value',
        label: '职务',
        type: 'DictSelect',
        property: { mode: 'multiple', catalogCode: 'RT', style: { width: 370 } },
      },
    ],
  };

  return items[type];
}
