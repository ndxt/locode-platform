import type { MetadataItemsContext } from './types';

const dataService = (readonly = true) => ({
  key: 'serviceId',
  label: '资源库',
  type: 'ResourceSelect',
  validate: !readonly,
  property: { readonly },
});

export const resetTableItems = ({ formData } = {} as MetadataItemsContext) => [
  dataService(!['N', 'W'].includes(String(formData?.publishStatus ?? ''))),
  { key: 'tableLabelName', label: '名称', type: 'Input', validate: true },
  { key: 'tableName', label: '代码', type: 'Input', validate: true },
  { key: 'tableComment', label: '描述', type: 'Textarea', property: { rows: 3 } },
];

export const updateTableItems = [
  dataService(),
  { key: 'tableName', label: '代码', readonly: true },
  { key: 'tableLabelName', label: '名称', type: 'Input', validate: true },
  { key: 'deleteTagField', label: '逻辑删除标识', type: 'Input' },
  { key: 'checkVersionField', label: '更新版本标识', type: 'Input' },
  { key: 'tableComment', label: '描述', type: 'Textarea', property: { rows: 3 } },
];

export const updateMetadataItems = ({ fieldOptions = [] } = {} as MetadataItemsContext) => [
  dataService(),
  { key: 'tableName', label: '代码', readonly: true },
  { key: 'tableLabelName', label: '名称', readonly: true },
  {
    key: 'fields',
    label: '表字段',
    type: 'Select',
    property: { allowClear: true, showSearch: true, mode: 'multiple', options: fieldOptions },
  },
];

export const setFieldInfoItems = (
  { useBatch, formData, onRuleChange, ruleParamsItems = [] } = {} as MetadataItemsContext,
) => [
  dataService(),
  ...(useBatch
    ? [
        {
          key: 'tables',
          label: '已选表',
          attrs: { className: 'full-width', labelCol: { span: 3 } },
        },
        {
          key: 'columnName',
          label: '代码',
          type: 'Input',
          validate: true,
          attrs: { className: 'full-width', labelCol: { span: 3 } },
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
          property: { catalogCode: 'fieldType' },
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
    attrs: { className: 'full-width', labelCol: { span: 3 } },
    property: { rows: 3 },
  },
];

export const setFieldRelItems = (
  { tableOptions = [], changeTable } = {} as MetadataItemsContext,
) => [
  dataService(),
  { key: 'parentTable', label: '引用表', readonly: true },
  {
    key: 'childTableId',
    label: '被引用表',
    type: 'Select',
    validate: true,
    property: {
      showSearch: true,
      options: tableOptions,
      onChange: changeTable,
      optionFilterProp: 'label',
    },
  },
  { key: 'relationName', label: '引用名称', type: 'Input', validate: true },
  { key: 'relationComment', label: '描述', type: 'Textarea', property: { rows: 3 } },
];

export const setFieldDataItems = ({ fieldItems = [] } = {} as MetadataItemsContext) => [
  dataService(),
  { key: 'tableLabel', label: '表', readonly: true },
  ...fieldItems,
];
