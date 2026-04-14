export const reloadRuleItem = ({ reload } = {}) => [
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
const updateRuleItem = ({ readonly } = {}) => [
  { key: 'ruleName', label: '名称', type: 'Input', readonly, validate: !readonly },
  { key: 'ruleType', label: '类别', type: 'DictSelect', readonly, validate: !readonly, property: { catalogCode: 'RULE_TYPE' } },
  { key: 'paramsTempSlot', type: 'Input', readonly: true, attrs: { class: 'full-width', labelCol: { span: 4 } } },
  { key: 'ruleFormula', label: '脚本', type: 'Textarea', readonly, validate: !readonly, attrs: { class: 'full-width', labelCol: { span: 4 } }, property: { rows: 3 } },
  { key: 'faultMessage', label: '不符合提示', type: 'Input', readonly, validate: !readonly, attrs: { class: 'full-width', labelCol: { span: 4 } } },
  { key: 'ruleDesc', label: '说明', type: 'Textarea', readonly, validate: !readonly, attrs: { class: 'full-width', labelCol: { span: 4 } }, property: { rows: 3 } },
]
export const addRuleItem = ({ isSystem } = {}) => [
  isSystem ? { key: 'ruleId', label: '编码', type: 'Input', validate: true } : '',
  ...updateRuleItem(),
]
export const setRuleItem = ({ readonly } = {}) => [
  { key: 'ruleId', label: '编码', type: 'Input', readonly },
  ...updateRuleItem({ readonly }),
]