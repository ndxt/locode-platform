export const reloadFormulaItem = [
    { key: 'formulaName', label: '名称', type: 'Input', property: { allowClear: true, style: { width: '180px' } } },
    { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
    { key: 'operation' },
]
export const setFormulaItem = [
    { key: 'formulaName', label: '名称', type: 'Input', validate: true },
    { key: 'roleFormula', label: '表达式', type: 'Textarea', property: { rows: 2 } },
    { key: 'formulaDesc', label: '描述', type: 'Textarea', property: { rows: 2 } }
]
export const setAppointItem = {
    U: [{ key: 'value', label: '用户', type: 'UserSelect', property: { mode: 'multiple', style: { width: '370px' } } }],
    D: [{ key: 'value', label: '机构', type: 'UnitSelect', property: { multiple: true, style: { width: '370px' } } }],
    RO: [{ key: 'value', label: '角色', type: 'RoleSelect', property: { multiple: true, style: { width: '370px' } } }],
    XZ: [{ key: 'value', label: '职务', type: 'DictSelect', property: { mode: 'multiple', catalogCode: 'RT', style: { width: '370px' } } }]
}