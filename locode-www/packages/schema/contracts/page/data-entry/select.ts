import {
  defineContractProps,
  COMPONENT_CONTRACT_V1_VERSION,
  type ComponentContract,
} from '../../../types/contract';

export const selectContract: ComponentContract = {
  componentType: 'Select',
  runtimeType: 'antd.Select',
  category: 'data-entry',
  icon: 'ListFilter',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: defineContractProps({
    value: { type: 'any', allowExpression: true },
    defaultValue: { type: 'any', allowExpression: true },
    options: {
      type: 'array',
      allowExpression: true,
      setter: {
        type: 'objectList',
        layout: 'compactList',
        rowTitleKey: 'label',
        rowKeyField: 'value',
        sortable: true,
        confirmDelete: true,
        addLabel: '新增选项',
        emptyLabel: '暂无选项，点击新增创建。',
        rowTemplate: { label: '选项', value: 'option' },
        columns: [
          { key: 'label', label: '标签', prop: { type: 'string', default: '' } },
          { key: 'value', label: '值', prop: { type: 'string', default: '' } },
          {
            key: 'disabled',
            label: '禁用',
            placement: 'advanced',
            summary: true,
            prop: { type: 'boolean', default: false },
          },
          {
            key: 'title',
            label: '标题',
            placement: 'advanced',
            prop: { type: 'string', default: '' },
          },
          {
            key: 'className',
            label: '类名',
            placement: 'advanced',
            prop: { type: 'string', default: '' },
          },
        ],
      },
    },
    mode: {
      type: 'enum',
      enum: ['multiple', 'tags'],
      allowExpression: true,
    },
    placeholder: { type: 'string', allowExpression: true },
    allowClear: { type: 'boolean', default: false, allowExpression: true },
    showSearch: { type: 'boolean', default: false, allowExpression: true },
    disabled: { type: 'boolean', default: false, allowExpression: true },
    style: { type: 'object', allowExpression: true },
  }),
  events: {
    onChange: {
      params: [
        { name: 'value', type: 'any' },
        { name: 'option', type: 'any' },
      ],
    },
    onSearch: {
      params: [{ name: 'value', type: 'string' }],
    },
    onClear: {
      params: [],
    },
  },
  slots: {},
  children: {
    type: 'none',
  },
};
