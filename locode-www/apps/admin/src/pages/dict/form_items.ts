import { checkRule } from '@/utils';
import type { SyncDictFormOptions, SyncDictOption } from './types';

export const reloadDictItems = [
  {
    key: 'catalogCode',
    label: '编码',
    type: 'Input',
    property: { allowClear: true, style: { width: 180 } },
  },
  {
    key: 'catalogName',
    label: '名称',
    type: 'Input',
    property: { allowClear: true, style: { width: 180 } },
  },
  {
    key: 'applicationId',
    label: '所属应用',
    type: 'Input',
    property: { allowClear: true, style: { width: 180 } },
  },
  {
    key: 'catalogType',
    label: '类别',
    type: 'Select',
    property: {
      allowClear: true,
      style: { width: 140 },
      options: [
        { label: '列表', value: 'L' },
        { label: '树型', value: 'T' },
      ],
    },
  },
  {
    key: 'button',
    type: 'Button',
    property: { className: 'blue', htmlType: 'submit', text: '查询' },
  },
];

export function addDictItems(isSystem: boolean) {
  return [
    isSystem
      ? {
          key: 'catalogCode',
          label: '编码',
          type: 'Input',
          validate: (value: unknown) => checkRule('text', value, '编码'),
        }
      : null,
    { key: 'catalogName', label: '名称', type: 'Input', validate: true },
    {
      key: 'catalogType',
      label: '类别',
      type: 'RadioGroup',
      property: {
        options: [
          { label: '列表', value: 'L' },
          { label: '树型', value: 'T' },
        ],
      },
    },
    {
      key: 'catalogDesc',
      label: '描述',
      type: 'Textarea',
      attrs: { className: 'full-width', labelCol: { span: 3 } },
      property: { rows: 3 },
    },
  ];
}

export const setDictItems = [
  { key: 'catalogCode', label: '编码', readonly: true },
  { key: 'catalogName', label: '名称', type: 'Input', validate: true },
  {
    key: 'catalogDesc',
    label: '描述',
    type: 'Textarea',
    attrs: { className: 'full-width', labelCol: { span: 3 } },
    property: { rows: 3 },
  },
];

export const setDictFieldDescItems = [
  { key: 'dataCode', label: '数据代码', type: 'Input', property: { placeholder: 'dataCode' } },
  { key: 'dataValue', label: '数据值', type: 'Input', property: { placeholder: 'dataValue' } },
  {
    key: 'dataOrder',
    label: '数据排序',
    type: 'InputNumber',
    property: { min: 1, placeholder: 'dataOrder' },
  },
  { key: 'parentCode', label: '父级代码', type: 'Input', property: { placeholder: 'parentCode' } },
  { key: 'extraCode2', label: '附加代码', type: 'Input', property: { placeholder: 'extraCode2' } },
  { key: 'dataDesc', label: '备注', type: 'Input', property: { placeholder: 'dataDesc' } },
];

export const setDictDetailItems = [
  { key: 'dataCode', label: '编码', type: 'Input', validate: true },
  { key: 'dataValue', label: '名称', type: 'Input', validate: true },
  { key: 'dataOrder', label: '排序', type: 'InputNumber', property: { min: 1 } },
  { key: 'parentCode', label: '父级代码', type: 'Input' },
  { key: 'extraCode2', label: '附加代码', type: 'Input' },
  {
    key: 'dataStatus',
    label: '启用',
    type: 'Select',
    property: {
      options: [
        { label: '启用', value: 'T' },
        { label: '停用', value: 'F' },
      ],
    },
  },
  {
    key: 'dataDesc',
    label: '备注',
    type: 'Textarea',
    attrs: { className: 'full-width', labelCol: { span: 4 } },
    property: { rows: 3 },
  },
];

function syncSelectField(
  options: SyncDictOption[],
  disabled: boolean,
  onChange?: (value: unknown) => void,
) {
  return {
    type: 'Select',
    validate: true,
    property: {
      options,
      disabled,
      showSearch: true,
      dropdownMatchSelectWidth: false,
      optionFilterProp: 'label',
      onChange,
    },
  };
}

export function syncDictItems({
  formData,
  tableOptions,
  keyOptions,
  changeRes,
  changeTable,
}: SyncDictFormOptions) {
  return [
    {
      key: 'resId',
      label: '资源库',
      type: 'ResourceSelect',
      validate: true,
      property: { onChange: changeRes },
    },
    {
      key: 'tableId',
      label: '表',
      ...syncSelectField(tableOptions, !formData?.resId, changeTable),
    },
    { key: 'valueKey', label: '值字段', ...syncSelectField(keyOptions, !formData?.tableId) },
    { key: 'titleKey', label: '标题字段', ...syncSelectField(keyOptions, !formData?.tableId) },
    { key: 'sort', label: '排序字段', ...syncSelectField(keyOptions, !formData?.tableId) },
    {
      key: 'order',
      label: '顺序',
      type: 'RadioGroup',
      property: {
        options: [
          { label: '正序', value: 'asc' },
          { label: '倒序', value: 'desc' },
        ],
      },
    },
    {
      key: 'params',
      label: '过滤参数',
      type: 'Textarea',
      property: { rows: 3, placeholder: '输入形如：name=admin&type=tree' },
    },
  ];
}
