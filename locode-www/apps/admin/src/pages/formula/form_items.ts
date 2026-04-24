import type { FormulaAppointType } from './types';

export const reloadFormulaItems = [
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

export const setFormulaItems = [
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

export function setAppointItems(type: FormulaAppointType) {
  return [{ key: 'value', label: appointTitle[type] }];
}
