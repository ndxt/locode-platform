export const reloadDatabaseItem = ({ reload }) => [
  { key: 'databaseName', label: '名称', type: 'Input', property: { allowClear: true, style: { width: '180px' } } },
  { key: 'sourceType', label: '类型', type: 'DictSelect', property: { catalogCode: 'DATABASE_CATEGORY', onChange: reload, style: { width: '180px' } } },
  { key: 'applicationId', label: '所属应用', type: 'PageSelect', property: { onChange: reload, style: { width: '180px' } } },
  { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
  { key: 'operation' },
]
export const setDatabaseItem = ({ changeType }) => [
  { key: 'sourceType', label: '类型', type: 'DictSelect', validate: true, property: { catalogCode: 'DATABASE_CATEGORY', onChange: changeType } },
  { key: 'databaseName', label: '名称', type: 'Input', validate: true },
  { key: 'databaseUrl', label: 'URL', type: 'Input', validate: true, attrs: { class: 'full-width', labelCol: { span: 2 } } },
  { key: 'username', label: '用户', type: 'Input' },
  { key: 'password', label: '密码', type: 'InputPassword' },
  { key: 'databaseDesc', label: '描述', type: 'Textarea', attrs: { class: 'full-width', labelCol: { span: 2 } } },
]
export const setUrlItem = ({ changeType }) => [
  { key: 'sourceType', label: '类型', type: 'DictSelect', validate: true, property: { catalogCode: 'DATABASE_TYPE', onChange: changeType } },
  { key: 'name', label: '名称', type: 'Input', validate: true },
  { key: 'address', label: '地址', type: 'Input', validate: true },
  { key: 'port', label: '端口', type: 'Input', validate: true }
]