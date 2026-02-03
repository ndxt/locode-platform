import { checkRule } from '@/utils'

export const reloadDatabaseItem = ({ reload }) => [
  { key: 'resourceName', label: '名称', type: 'Input', property: { allowClear: true, style: { width: '180px' } } },
  { key: 'resourceType', label: '类型', type: 'DictSelect', property: { catalogCode: 'DATABASE_CATEGORY', onChange: reload, style: { width: '180px' } } },
  { key: 'applicationId', label: '所属应用', type: 'PageSelect', property: { onChange: reload, style: { width: '180px' } } },
  { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
  { key: 'operation' },
]
export const setDatabaseItem = ({ changeType }) => [
  { key: 'resourceType', label: '类型', type: 'DictSelect', validate: true, property: { catalogCode: 'DATABASE_CATEGORY', onChange: changeType } },
  { key: 'resourceName', label: '名称', type: 'Input', validate: true },
  { key: 'resourceUrl', label: 'URL', type: 'Input', validate: true, attrs: { class: 'full-width', labelCol: { span: 2 } } },
  { key: 'username', label: '用户', type: 'Input' },
  { key: 'password', label: '密码', type: 'InputPassword' },
  { key: 'resourceDesc', label: '描述', type: 'Textarea', attrs: { class: 'full-width', labelCol: { span: 2 } }, property: { rows: 3 } },
]
export const setUrlItem = ({ changeType }) => [
  { key: 'resourceType', label: '类型', type: 'DictSelect', validate: true, property: { catalogCode: 'DATABASE_TYPE', onChange: changeType } },
  { key: 'name', label: '名称', type: 'Input', validate: true },
  { key: 'address', label: '地址', type: 'Input', validate: true },
  { key: 'port', label: '端口', type: 'Input', validate: true },
]
export const reloadTableItem = ({ reload }) => [
  { key: 'likeTableNameOrLabel', label: '名称', type: 'Input', property: { allowClear: true, style: { width: '180px' } } },
  {
    key: 'tableType', label: '类型', type: 'Select',
    property: {
      allowClear: true, options: [{ value: 'T', label: '表' }, { value: 'V', label: '视图' }],
      onChange: reload, style: { width: '180px' },
    },
  },
  {
    key: 'publishStatus', label: '状态', type: 'Select',
    property: {
      allowClear: true, options: [{ value: 'N', label: '新建' }, { value: 'W', label: '待发布' }, { value: 'S', label: '已发布' }],
      onChange: reload, style: { width: '180px' },
    },
  },
  { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
  { key: 'operation' },
]
export const setTableItem = [
  { key: 'resourceName', label: '资源库', readonly: true },
  {
    key: 'tableLabelName', label: '名称', type: 'Input',
    validate: (value, formData) => checkRule('chinese', value, '名称'),
  },
  { key: 'tableName', label: '代码', type: 'Input', validate: true },
  { key: 'tableComment', label: '描述', type: 'Textarea', property: { rows: 3 } },
]
export const updateTableFieldItem = [
  { key: 'fieldType', label: '类型', type: 'DictSelect', validate: true, property: { catalogCode: 'FIELD_TYPE' } },
  { key: 'columnLength', label: '长度', type: 'InputNumber', property: { min: 1 } },
  { key: 'scale', label: '精度', type: 'InputNumber' , property: { min: 1 }},
  { key: 'columnOrder', label: '排序', type: 'InputNumber', property: { min: 1 } },
  { key: 'mandatory', label: '必填', type: 'Switch' },
  { key: 'primaryKey', label: '主键', type: 'Switch' },
  { key: 'columnComment', label: '描述', type: 'Textarea', attrs: { class: 'full-width', labelCol: { span: 2 } }, property: { rows: 3 } },
]
export const addTableFieldItem = [
  {
    key: 'fieldLabelName', label: '名称', type: 'Input',
    validate: (value, formData) => checkRule('chinese', value, '名称'),
  },
  { key: 'columnName', label: '代码', type: 'Input', validate: true },
  ...updateTableFieldItem,
]
export const setTableFieldItem = [
  { key: 'columnName', label: '代码', type: 'Input', readonly: true },
  {
    key: 'fieldLabelName', label: '名称', type: 'Input',
    validate: (value, formData) => checkRule('chinese', value, '名称'),
  },
  ...updateTableFieldItem,
]