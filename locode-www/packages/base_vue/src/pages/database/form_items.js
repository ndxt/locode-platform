export const reloadDatabaseItem = ({ reload }) => [
  {
    key: 'serviceName',
    label: '名称',
    type: 'Input',
    property: { allowClear: true, style: { width: '180px' } },
  },
  {
    key: 'serviceType',
    label: '类型',
    type: 'DictSelect',
    property: { catalogCode: 'DATABASE_CATEGORY', onChange: reload, style: { width: '180px' } },
  },
  {
    key: 'applicationId',
    label: '所属应用',
    type: 'PageSelect',
    property: { onChange: reload, style: { width: '180px' } },
  },
  { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
  { key: 'operation' },
];
export const setDatabaseItem = ({ changeType }) => [
  {
    key: 'serviceType',
    label: '类型',
    type: 'DictSelect',
    validate: true,
    property: { catalogCode: 'DATABASE_CATEGORY', onChange: changeType },
  },
  { key: 'serviceName', label: '名称', type: 'Input', validate: true },
  {
    key: 'serviceUrl',
    label: 'URL',
    type: 'Input',
    validate: true,
    attrs: { class: 'full-width', labelCol: { span: 2 } },
  },
  { key: 'username', label: '用户', type: 'Input' },
  { key: 'password', label: '密码', type: 'InputPassword' },
  {
    key: 'serviceDesc',
    label: '描述',
    type: 'Textarea',
    attrs: { class: 'full-width', labelCol: { span: 2 } },
    property: { rows: 3 },
  },
];
export const setUrlItem = ({ changeType }) => [
  {
    key: 'resourceType',
    label: '类型',
    type: 'DictSelect',
    validate: true,
    property: { catalogCode: 'DATABASE_TYPE', onChange: changeType },
  },
  { key: 'name', label: '名称', type: 'Input', validate: true },
  { key: 'address', label: '地址', type: 'Input', validate: true },
  { key: 'port', label: '端口', type: 'Input', validate: true },
];
export const reloadTableItem = ({ reload }) => [
  {
    key: 'likeTableNameOrLabel',
    label: '名称',
    type: 'Input',
    property: { allowClear: true, style: { width: '180px' } },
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
      style: { width: '180px' },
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
      style: { width: '180px' },
    },
  },
  { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
  { key: 'operation' },
];
// export const setTableItem = [
//   { key: 'serviceName', label: '资源库', readonly: true },
//   { key: 'tableLabelName', label: '名称', type: 'Input', validate: true },
//   { key: 'tableName', label: '代码', type: 'Input', validate: true },
//   { key: 'tableComment', label: '描述', type: 'Textarea', property: { rows: 3 } },
// ];
// export const editTableItem = [
//   { key: 'serviceName', label: '资源库', readonly: true },
//   { key: 'tableName', label: '代码', readonly: true },
//   { key: 'tableLabelName', label: '名称', type: 'Input', validate: true },
//   { key: 'deleteTagField', label: '逻辑删除标识', type: 'Input' },
//   { key: 'checkVersionField', label: '更新版本标识', type: 'Input' },
//   { key: 'tableComment', label: '描述', type: 'Textarea', property: { rows: 3 } },
// ];
export const setTableAttrItem = [
  { key: 'serviceName', label: '资源库', readonly: true },
  { key: 'tables', label: '已选表' },
  { key: 'deleteTagField', label: '逻辑删除标识', type: 'Input' },
  { key: 'checkVersionField', label: '更新版本标识', type: 'Input' },
];
const labelNameItem = [
  {
    key: 'fieldLabelName',
    label: '名称',
    type: 'Input',
    validate: true,
    attrs: { class: 'full-width', labelCol: { span: 3 } },
  },
];
const updateTableFieldItem = [
  {
    key: 'fieldType',
    label: '类型',
    type: 'DictSelect',
    validate: true,
    property: { catalogCode: 'FIELD_TYPE' },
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
    attrs: { class: 'full-width', labelCol: { span: 3 } },
    property: { rows: 3 },
  },
];
export const addTableFieldItem = ({ useBatch }) => [
  { key: 'serviceName', label: '资源库', readonly: true },
  useBatch
    ? { key: 'tables', label: '已选表', attrs: { class: 'full-width', labelCol: { span: 3 } } }
    : '',
  ...labelNameItem,
  {
    key: 'columnName',
    label: '代码',
    type: 'Input',
    validate: true,
    attrs: { class: 'full-width', labelCol: { span: 3 } },
  },
  ...updateTableFieldItem,
];
export const setTableFieldItem = [
  { key: 'serviceName', label: '资源库', readonly: true },
  {
    key: 'columnName',
    label: '代码',
    type: 'Input',
    readonly: true,
    attrs: { class: 'full-width', labelCol: { span: 3 } },
  },
  ...labelNameItem,
  ...updateTableFieldItem,
];
export const editTableFieldItem = ({ useBatch, formData, onRuleChange, ruleParamsItems }) => [
  { key: 'serviceName', label: '资源库', readonly: true },
  ...(useBatch
    ? [
        { key: 'tables', label: '已选表', attrs: { class: 'full-width', labelCol: { span: 3 } } },
        {
          key: 'columnName',
          label: '代码',
          type: 'Input',
          validate: true,
          attrs: { class: 'full-width', labelCol: { span: 3 } },
        },
      ]
    : [
        { key: 'columnName', label: '代码', readonly: true },
        { key: 'fieldLabelName', label: '名称', type: 'Input', validate: true },
        {
          key: 'fieldType',
          label: '类型',
          type: 'DictSelect',
          validate: true,
          property: { catalogCode: 'FIELD_TYPE' },
        },
      ]),
  {
    key: 'autoCreateRule',
    label: '生成规则',
    type: 'DictSelect',
    property: { catalogCode: 'AUTO_RULE_TYPE' },
  },
  { key: 'autoCreateParam', label: '生成参数', type: 'Input' },
  {
    key: 'sensitiveType',
    label: '脱敏操作',
    type: 'DictSelect',
    property: { catalogCode: 'SENSITIVE_TYPE' },
  },
  {
    key: 'checkRuleId',
    label: '校验规则',
    type: 'RuleSelect',
    property: { onChange: onRuleChange },
  },
  ...ruleParamsItems,
  {
    key: 'referenceType',
    label: '引用类型',
    type: 'DictSelect',
    property: { catalogCode: 'QUOTE_TYPE' },
  },
  formData?.referenceType === '1'
    ? { key: 'referenceData', label: '关联数据', type: 'DictListSelect' }
    : {
        key: 'referenceData',
        label: '引用数据',
        type: 'CodeEditor',
        property: { style: { width: '255px', margin: '0 -5px' } },
      },
  { key: 'lazyFetch', label: '延迟加载', type: 'Switch' },
  { key: 'mandatory', label: '必填', type: 'Switch' },
  {
    key: 'columnComment',
    label: '描述',
    type: 'Textarea',
    attrs: { class: 'full-width', labelCol: { span: 3 } },
    property: { rows: 3 },
  },
];
export const setTableRelItem = ({ tableOptions }) => [
  { key: 'serviceName', label: '资源库', readonly: true },
  {
    key: 'tableName',
    label: '子表',
    type: 'Select',
    validate: true,
    property: {
      allowClear: true,
      showSearch: true,
      options: tableOptions,
      optionFilterProp: 'label',
    },
  },
  { key: 'relationName', label: '名称', type: 'Input', validate: true },
  { key: 'relationComment', label: '描述', type: 'Textarea', property: { rows: 3 } },
];
export const delTableFieldItem = [
  { key: 'serviceName', label: '资源库', readonly: true },
  { key: 'tables', label: '已选表' },
  { key: 'columnName', label: '代码', type: 'Input', validate: true },
];
export const setRollbackItem = ({ formData, tableOptions }) => [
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
  ...(formData?.tableMode === '2'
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
            options: tableOptions,
            mode: 'multiple',
            optionFilterProp: 'label',
            style: { width: '350px' },
          },
        },
      ]
    : []),
];
