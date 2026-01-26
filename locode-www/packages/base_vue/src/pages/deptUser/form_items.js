export const reloadUserItem = ({ reload }) => [
    { key: 'userName', label: '姓名', type: 'Input', property: { allowClear: true, style: { width: '130px' } } },
    { key: 'phoneNumber', label: '手机', type: 'Input', property: { allowClear: true, style: { width: '130px' } } },
    { key: 'unitCode', label: '部门', type: 'UnitSelect', property: { onChange: reload, style: { width: '130px' } } },
    { key: 'userStation', label: '岗位', type: 'DictSelect', property: { catalogCode: 'ST', onChange: reload, style: { width: '130px' } } },
    { key: 'userRank', label: '职务', type: 'DictSelect', property: { catalogCode: 'RT', onChange: reload, style: { width: '130px' } } },
    { key: 'userTag', label: '标签', type: 'Input', property: { allowClear: true, style: { width: '130px' } } },
    { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
    { key: 'operation' },
]