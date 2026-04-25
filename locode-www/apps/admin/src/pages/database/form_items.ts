import type { FormItemConfig } from '@/components/types';

export const reloadDatabaseItems = (reload: () => void): FormItemConfig[] => [
  {
    key: 'serviceName',
    label: '名称',
    type: 'Input',
    property: { allowClear: true, style: { width: 180 } },
  },
  {
    key: 'serviceType',
    label: '类型',
    type: 'DictSelect',
    property: {
      catalogCode: 'serviceType',
      onChange: reload,
      style: { width: 180 },
    },
  },
  {
    key: 'applicationId',
    label: '所属应用',
    type: 'PageSelect',
    property: { onChange: reload, style: { width: 180 } },
  },
  { key: 'button', type: 'Button', property: { className: 'blue', htmlType: 'submit' } },
];

export const setDatabaseItems = (changeType: (value: unknown) => void): FormItemConfig[] => [
  {
    key: 'serviceType',
    label: '类型',
    type: 'DictSelect',
    validate: true,
    property: { catalogCode: 'serviceType', onChange: changeType },
  },
  { key: 'serviceName', label: '名称', type: 'Input', validate: true },
  {
    key: 'serviceUrl',
    label: 'URL',
    type: 'Input',
    validate: true,
    attrs: { className: 'full-width', labelCol: { span: 2 } },
  },
  { key: 'username', label: '用户', type: 'Input' },
  { key: 'password', label: '密码', type: 'InputPassword' },
  {
    key: 'serviceDesc',
    label: '描述',
    type: 'Textarea',
    attrs: { className: 'full-width', labelCol: { span: 2 } },
    property: { rows: 3 },
  },
];

export const setUrlItems = (changeType: (value: unknown) => void): FormItemConfig[] => [
  {
    key: 'resourceType',
    label: '类型',
    type: 'DictSelect',
    validate: true,
    property: {
      catalogCode: 'databaseType',
      onChange: changeType,
    },
  },
  { key: 'name', label: '名称', type: 'Input', validate: true },
  { key: 'address', label: '地址', type: 'Input', validate: true },
  { key: 'port', label: '端口', type: 'Input', validate: true },
];

export const reloadTableItems = (reload: () => void): FormItemConfig[] => [
  {
    key: 'likeTableNameOrLabel',
    label: '名称',
    type: 'Input',
    property: { allowClear: true, style: { width: 180 } },
  },
  {
    key: 'tableType',
    label: '类型',
    type: 'Select',
    property: {
      allowClear: true,
      options: [
        { value: 'T', label: '表' },
        { value: 'V', label: '视图' },
      ],
      onChange: reload,
      style: { width: 180 },
    },
  },
  {
    key: 'publishStatus',
    label: '状态',
    type: 'Select',
    property: {
      allowClear: true,
      options: [
        { value: 'N', label: '新建' },
        { value: 'W', label: '待发布' },
        { value: 'S', label: '已发布' },
      ],
      onChange: reload,
      style: { width: 180 },
    },
  },
  { key: 'button', type: 'Button', property: { className: 'blue', htmlType: 'submit' } },
];

export const setTableItems: FormItemConfig[] = [
  { key: 'serviceId', label: '资源库', readonly: true },
  { key: 'tableName', label: '表名', type: 'Input', validate: true },
  { key: 'tableLabelName', label: '中文名', type: 'Input', validate: true },
  {
    key: 'tableType',
    label: '类型',
    type: 'RadioGroup',
    validate: true,
    property: {
      options: [
        { value: 'T', label: '表' },
        { value: 'V', label: '视图' },
      ],
    },
  },
  {
    key: 'tableComment',
    label: '描述',
    type: 'Textarea',
    attrs: { className: 'full-width', labelCol: { span: 3 } },
    property: { rows: 3 },
  },
  {
    key: 'viewSql',
    label: '视图SQL',
    type: 'Textarea',
    attrs: { className: 'full-width', labelCol: { span: 3 } },
    property: { rows: 5 },
  },
];

export const editTableItems: FormItemConfig[] = [
  { key: 'tableName', label: '表名', readonly: true },
  { key: 'tableLabelName', label: '中文名', type: 'Input', validate: true },
  { key: 'fulltextSearch', label: '全文检索', type: 'Switch' },
  { key: 'writeOptLog', label: '操作日志', type: 'Switch' },
  { key: 'deleteTagField', label: '逻辑删除标识', type: 'Input' },
  { key: 'checkVersionField', label: '更新版本标识', type: 'Input' },
  {
    key: 'tableComment',
    label: '描述',
    type: 'Textarea',
    attrs: { className: 'full-width', labelCol: { span: 3 } },
    property: { rows: 3 },
  },
];

export const setTableAttrItems: FormItemConfig[] = [
  { key: 'serviceName', label: '资源库', readonly: true },
  { key: 'tables', label: '已选表' },
  { key: 'deleteTagField', label: '逻辑删除标识', type: 'Input' },
  { key: 'checkVersionField', label: '更新版本标识', type: 'Input' },
];

export const setTableFieldItems = (useBatch = false): FormItemConfig[] => [
  { key: 'serviceName', label: '资源库', readonly: true, attrs: { className: 'full-width' } },
  ...(useBatch
    ? [{ key: 'tables', label: '已选表', attrs: { className: 'full-width' } } as FormItemConfig]
    : []),
  {
    key: 'fieldLabelName',
    label: '名称',
    type: 'Input',
    validate: true,
    attrs: { className: 'full-width', labelCol: { span: 3 } },
  },
  {
    key: 'columnName',
    label: '代码',
    type: 'Input',
    validate: true,
    attrs: { className: 'full-width', labelCol: { span: 3 } },
  },
  {
    key: 'fieldType',
    label: '类型',
    type: 'DictSelect',
    validate: true,
    property: { catalogCode: 'fieldType' },
  },
  { key: 'columnLength', label: '长度', type: 'InputNumber', property: { min: 1 } },
  { key: 'scale', label: '精度', type: 'InputNumber', property: { min: 1 } },
  { key: 'columnOrder', label: '排序', type: 'InputNumber', property: { min: 1 } },
  { key: 'mandatory', label: '必填', type: 'Switch' },
  { key: 'primaryKey', label: '主键', type: 'Switch' },
  {
    key: 'columnComment',
    label: '描述',
    type: 'Textarea',
    attrs: { className: 'full-width', labelCol: { span: 3 } },
    property: { rows: 3 },
  },
];

export const delTableFieldItems: FormItemConfig[] = [
  { key: 'serviceName', label: '资源库', readonly: true },
  { key: 'tables', label: '已选表' },
  { key: 'columnName', label: '代码', type: 'Input', validate: true },
];

export const setRollbackItems = (
  formData: Record<string, unknown>,
  tableOptions: Array<Record<string, unknown>> = [],
): FormItemConfig[] => [
  { key: 'serviceName', label: '资源库', readonly: true },
  {
    key: 'tableMode',
    label: '方式',
    type: 'RadioGroup',
    validate: true,
    property: {
      options: [
        { value: '1', label: '全部' },
        { value: '2', label: '可选' },
      ],
    },
  },
  ...(formData.tableMode === '2'
    ? [
        {
          key: 'tableType',
          label: '类型',
          type: 'RadioGroup',
          validate: true,
          property: {
            options: [
              { value: 'T', label: '表' },
              { value: 'V', label: '视图' },
              { value: 'Z', label: '已删除' },
            ],
          },
        },
        {
          key: 'tables',
          label: '数据',
          type: 'Select',
          validate: true,
          property: {
            allowClear: true,
            showSearch: true,
            mode: 'multiple',
            optionFilterProp: 'label',
            options: tableOptions,
            style: { width: 350 },
          },
        },
      ]
    : []),
];
