export const reloadRuleItem = ({ reload }) => [
  {
    key: 'ruleName',
    label: '名称',
    type: 'Input',
    property: { allowClear: true, style: { width: '180px' } },
  },
  {
    key: 'ruleType',
    label: '类别',
    type: 'DictSelect',
    property: { catalogCode: 'RULE_TYPE', onChange: reload, style: { width: '180px' } },
  },
  { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
  { key: 'operation' },
];

const baseInfoItem = [
  { key: 'ruleName', label: '名称', type: 'Input', validate: true },
  {
    key: 'ruleType',
    label: '类别',
    type: 'DictSelect',
    validate: true,
    property: { catalogCode: 'RULE_TYPE' },
  },
];

const baseInfoView = [
  { key: 'ruleName', label: '名称', readonly: true },
  {
    key: 'ruleType',
    label: '类别',
    type: 'DictSelect',
    readonly: true,
    property: { catalogCode: 'RULE_TYPE' },
  },
];

const scriptItem = [
  {
    key: 'ruleFormula',
    label: '脚本',
    type: 'Textarea',
    validate: true,
    attrs: { class: 'full-width', labelCol: { span: 4 } },
    property: { rows: 3 },
  },
  {
    key: 'faultMessage',
    label: '不符合提示',
    type: 'Input',
    validate: true,
    attrs: { class: 'full-width', labelCol: { span: 4 } },
  },
  {
    key: 'ruleDesc',
    label: '说明',
    type: 'Textarea',
    attrs: { class: 'full-width', labelCol: { span: 4 } },
    property: { rows: 3 },
  },
];

const scriptView = [
  {
    key: 'ruleFormula',
    label: '脚本',
    readonly: true,
    attrs: { class: 'full-width', labelCol: { span: 4 } },
  },
  {
    key: 'faultMessage',
    label: '不符合提示',
    readonly: true,
    attrs: { class: 'full-width', labelCol: { span: 4 } },
  },
  {
    key: 'ruleDesc',
    label: '说明',
    readonly: true,
    attrs: { class: 'full-width', labelCol: { span: 4 } },
  },
];

export const addRuleItem = ({ isSystem }) => [
  ...(isSystem
    ? [
        {
          key: 'ruleId',
          label: '编码',
          type: 'Input',
          validate: true,
          attrs: { class: 'full-width', labelCol: { span: 4 } },
        },
      ]
    : []),
  ...baseInfoItem,
];

export const setRuleItem = [
  {
    key: 'ruleId',
    label: '编码',
    type: 'Input',
    readonly: true,
    attrs: { class: 'full-width', labelCol: { span: 4 } },
  },
  ...baseInfoItem,
];

export const viewRuleItem = [
  {
    key: 'ruleId',
    label: '编码',
    readonly: true,
    attrs: { class: 'full-width', labelCol: { span: 4 } },
  },
  ...baseInfoView,
];

export const addScriptItem = scriptItem;
export const setScriptItem = scriptItem;
export const viewScriptItem = scriptView;
