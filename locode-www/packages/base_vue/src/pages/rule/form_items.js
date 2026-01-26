export const reloadRuleItem = ({ reload }) => [
    { key: 'ruleName', label: '名称', type: 'Input', property: { allowClear: true, style: { width: '180px' } } },
    { key: 'ruleType', label: '类别', type: 'DictSelect', property: { catalogCode: 'checkRuleType', onChange: reload, style: { width: '180px' } } },
    { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
    { key: 'operation' },
]
export const updateRuleItem = [
    { key: 'ruleName', label: '名称', type: 'Input', validate: true },
    { key: 'ruleType', label: '类别', type: 'DictSelect', validate: true, property: { catalogCode: 'checkRuleType' } },
    { key: 'ruleFormula', label: '脚本', type: 'Textarea', validate: true, attrs: { class: 'full-width', labelCol: { span: 3 } }, property: { rows: 3 } },
    { key: 'faultMessage', label: '不符合提示', type: 'Input', validate: true, attrs: { class: 'full-width', labelCol: { span: 4 } } },
    { key: 'ruleDesc', label: '说明', type: 'Textarea', attrs: { class: 'full-width', labelCol: { span: 3 } }, property: { rows: 3 } },
]
export const addRuleItem = [
    { key: 'ruleId', label: '编码', type: 'Input', validate: true },
    ...updateRuleItem,
]
export const setRuleItem = [
    { key: 'ruleId', label: '编码', type: 'Input', readonly: true },
    ...updateRuleItem,
]