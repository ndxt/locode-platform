export const setUrlItem = ({ changeType }) => [
    { key: 'sourceType', label: '类型', type: 'DictSelect', validate: true, property: { catalogCode: 'DATABASE_TYPE', onChange: changeType } },
    { key: 'name', label: '名称', type: 'Input', validate: true },
    { key: 'address', label: '地址', type: 'Input', validate: true },
    { key: 'port', label: '端口', type: 'Input', validate: true }
]