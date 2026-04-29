import {
  defineContractProps,
  COMPONENT_CONTRACT_V1_VERSION,
  type ContractProp,
  type ComponentContract,
} from '../../../types/contract';

export const formVariantOptions = ['outlined', 'borderless', 'filled', 'underlined'];
export const formValidateTriggerOptions = ['onChange', 'onBlur', 'onFocus'];

const formColSpanProp: ContractProp = {
  type: 'number',
  allowExpression: true,
  description: '栅格占位格数',
};

const formColOffsetProp: ContractProp = {
  type: 'number',
  allowExpression: true,
  description: '栅格左侧偏移格数',
};

const formColOrderProp: ContractProp = {
  type: 'number',
  allowExpression: true,
  description: '栅格顺序',
};

const formColResponsiveProp: ContractProp = {
  type: 'any',
  allowExpression: true,
  description: '响应式栅格配置，如 { "span": 12 }',
  setter: 'textarea',
};

export const formColShape: Record<string, ContractProp> = {
  span: formColSpanProp,
  offset: formColOffsetProp,
  order: formColOrderProp,
  xs: formColResponsiveProp,
  sm: formColResponsiveProp,
  md: formColResponsiveProp,
  lg: formColResponsiveProp,
  xl: formColResponsiveProp,
  xxl: formColResponsiveProp,
};

const formClassNamesRootProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '根节点语义类名',
};

const formClassNamesLabelProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '标签区域语义类名',
};

const formClassNamesContentProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '内容区域语义类名',
};

export const formClassNamesShape: Record<string, ContractProp> = {
  root: formClassNamesRootProp,
  label: formClassNamesLabelProp,
  content: formClassNamesContentProp,
};

const formStylesRootProp: ContractProp = {
  type: 'any',
  allowExpression: true,
  description: '根节点语义样式',
  setter: 'textarea',
};

const formStylesLabelProp: ContractProp = {
  type: 'any',
  allowExpression: true,
  description: '标签区域语义样式',
  setter: 'textarea',
};

const formStylesContentProp: ContractProp = {
  type: 'any',
  allowExpression: true,
  description: '内容区域语义样式',
  setter: 'textarea',
};

export const formStylesShape: Record<string, ContractProp> = {
  root: formStylesRootProp,
  label: formStylesLabelProp,
  content: formStylesContentProp,
};

const scrollFocusProp: ContractProp = {
  type: 'boolean',
  allowExpression: true,
  description: '滚动后是否聚焦到错误字段',
};

const scrollBehaviorProp: ContractProp = {
  type: 'enum',
  enum: ['auto', 'instant', 'smooth'],
  allowExpression: true,
  description: '滚动行为',
};

const scrollBlockProp: ContractProp = {
  type: 'enum',
  enum: ['start', 'center', 'end', 'nearest'],
  allowExpression: true,
  description: '垂直对齐方式',
};

export const formContract: ComponentContract = {
  componentType: 'Form',
  runtimeType: 'antd.Form',
  category: 'data-entry',
  icon: 'ClipboardList',
  version: COMPONENT_CONTRACT_V1_VERSION,
  setterGroups: [
    {
      key: 'basic',
      label: '基础',
      category: 'data',
      icon: 'Box',
      defaultOpen: true,
      order: 10,
    },
    {
      key: 'layout',
      label: '布局',
      category: 'style',
      icon: 'SlidersHorizontal',
      order: 20,
    },
    {
      key: 'appearance',
      label: '外观',
      category: 'style',
      icon: 'Palette',
      order: 30,
    },
    {
      key: 'state',
      label: '状态',
      category: 'interaction',
      icon: 'MousePointer2',
      order: 40,
    },
    {
      key: 'validation',
      label: '校验',
      category: 'interaction',
      icon: 'Shield',
      order: 50,
    },
    {
      key: 'feedback',
      label: '提示反馈',
      category: 'interaction',
      icon: 'Box',
      order: 60,
    },
  ],
  props: defineContractProps({
    name: {
      type: 'string',
      allowExpression: true,
      description: '表单名称',
      setterGroup: 'basic',
    },
    component: {
      type: 'any',
      allowExpression: true,
      description: '设置 Form 渲染元素，false 表示不创建 DOM 节点',
      setter: 'textarea',
      setterGroup: 'layout',
    },
    layout: {
      type: 'enum',
      enum: ['horizontal', 'vertical', 'inline'],
      default: 'horizontal',
      allowExpression: true,
      setterGroup: 'layout',
    },
    labelAlign: {
      type: 'enum',
      enum: ['left', 'right'],
      allowExpression: true,
      description: '标签文本对齐方式',
      setterGroup: 'layout',
    },
    labelWrap: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '标签文本是否自动换行',
      setterGroup: 'layout',
    },
    labelCol: {
      type: 'object',
      shape: formColShape,
      allowExpression: true,
      description: 'label 标签布局',
      setterGroup: 'layout',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: 'span', label: '跨度', summary: { prefix: 'span:' }, prop: formColSpanProp },
          { key: 'offset', label: '偏移', summary: { prefix: 'off:' }, prop: formColOffsetProp },
          { key: 'order', label: '顺序', placement: 'advanced', prop: formColOrderProp },
          { key: 'xs', label: 'xs', placement: 'advanced', prop: formColResponsiveProp },
          { key: 'sm', label: 'sm', placement: 'advanced', prop: formColResponsiveProp },
          { key: 'md', label: 'md', placement: 'advanced', prop: formColResponsiveProp },
          { key: 'lg', label: 'lg', placement: 'advanced', prop: formColResponsiveProp },
          { key: 'xl', label: 'xl', placement: 'advanced', prop: formColResponsiveProp },
          { key: 'xxl', label: 'xxl', placement: 'advanced', prop: formColResponsiveProp },
        ],
      },
    },
    wrapperCol: {
      type: 'object',
      shape: formColShape,
      allowExpression: true,
      description: '需要为输入控件设置布局样式时使用',
      setterGroup: 'layout',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: 'span', label: '跨度', summary: { prefix: 'span:' }, prop: formColSpanProp },
          { key: 'offset', label: '偏移', summary: { prefix: 'off:' }, prop: formColOffsetProp },
          { key: 'order', label: '顺序', placement: 'advanced', prop: formColOrderProp },
          { key: 'xs', label: 'xs', placement: 'advanced', prop: formColResponsiveProp },
          { key: 'sm', label: 'sm', placement: 'advanced', prop: formColResponsiveProp },
          { key: 'md', label: 'md', placement: 'advanced', prop: formColResponsiveProp },
          { key: 'lg', label: 'lg', placement: 'advanced', prop: formColResponsiveProp },
          { key: 'xl', label: 'xl', placement: 'advanced', prop: formColResponsiveProp },
          { key: 'xxl', label: 'xxl', placement: 'advanced', prop: formColResponsiveProp },
        ],
      },
    },
    colon: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否显示 label 后面的冒号',
      setterGroup: 'layout',
    },
    requiredMark: {
      type: 'enum',
      enum: [true, false, 'optional', 'asterisk', 'hidden'],
      allowExpression: true,
      description: '必选样式，可显示可选标记或隐藏必选标记',
      setterGroup: 'appearance',
    },
    size: {
      type: 'enum',
      enum: ['small', 'middle', 'large'],
      allowExpression: true,
      description: '设置字段组件尺寸',
      setterGroup: 'appearance',
    },
    variant: {
      type: 'enum',
      enum: formVariantOptions,
      allowExpression: true,
      description: '设置表单内组件变体',
      setterGroup: 'appearance',
    },
    initialValues: {
      type: 'object',
      allowExpression: true,
      description: '表单默认值',
      setter: 'json',
      setterGroup: 'basic',
    },
    disabled: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      setterGroup: 'state',
    },
    preserve: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      setterGroup: 'state',
    },
    clearOnDestroy: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '表单卸载时清空表单值',
      setterGroup: 'state',
    },
    validateMessages: {
      type: 'object',
      allowExpression: true,
      description: '校验提示模板',
      setter: 'json',
      setterGroup: 'validation',
    },
    validateTrigger: {
      type: 'array',
      enum: formValidateTriggerOptions,
      allowExpression: true,
      description: '统一设置字段校验触发时机',
      setter: { type: 'enumList' },
      setterGroup: 'validation',
    },
    scrollToFirstError: {
      type: 'any',
      default: false,
      allowExpression: true,
      description: '提交失败时滚动到第一个错误字段',
      setterGroup: 'validation',
      setter: {
        type: 'object',
        layout: 'compactObject',
        toggleable: true,
        toggleDefaultValue: true,
        toggleOffValue: false,
        columns: [
          { key: 'focus', label: '聚焦', summary: true, prop: scrollFocusProp },
          {
            key: 'behavior',
            label: '行为',
            summary: true,
            placement: 'advanced',
            prop: scrollBehaviorProp,
          },
          {
            key: 'block',
            label: '垂直',
            summary: true,
            placement: 'advanced',
            prop: scrollBlockProp,
          },
          {
            key: 'inline',
            label: '水平',
            summary: true,
            placement: 'advanced',
            prop: scrollBlockProp,
          },
        ],
      },
    },
    tooltip: {
      type: 'any',
      allowExpression: true,
      description: '全局配置 Form.Item 的 tooltip',
      setter: 'textarea',
      setterGroup: 'feedback',
    },
    feedbackIcons: {
      type: 'function',
      description: '自定义校验反馈图标',
      setter: 'textarea',
      setterGroup: 'feedback',
    },
    fields: {
      type: 'array',
      allowExpression: true,
      description: '通过状态管理控制的字段数据',
      setter: 'textarea',
      setterGroup: 'state',
    },
    className: {
      type: 'string',
      allowExpression: true,
      description: '表单类名',
      setterGroup: 'appearance',
    },
    rootClassName: {
      type: 'string',
      allowExpression: true,
      description: '根节点类名',
      setterGroup: 'appearance',
    },
    classNames: {
      type: 'object',
      shape: formClassNamesShape,
      allowExpression: true,
      description: '语义化 DOM 类名',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: 'root', label: '根节点', prop: formClassNamesRootProp },
          { key: 'label', label: '标签', prop: formClassNamesLabelProp },
          { key: 'content', label: '内容', prop: formClassNamesContentProp },
        ],
      },
    },
    styles: {
      type: 'object',
      shape: formStylesShape,
      allowExpression: true,
      description: '语义化 DOM 样式',
      setterGroup: 'appearance',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: 'root', label: '根节点', prop: formStylesRootProp },
          { key: 'label', label: '标签', prop: formStylesLabelProp },
          { key: 'content', label: '内容', prop: formStylesContentProp },
        ],
      },
    },
    style: {
      type: 'object',
      allowExpression: true,
      description: '表单样式对象',
      setter: 'json',
      setterGroup: 'appearance',
    },
  }),
  events: {
    onFieldsChange: {
      params: [
        { name: 'changedFields', type: 'FieldData[]' },
        { name: 'allFields', type: 'FieldData[]' },
      ],
    },
    onValuesChange: {
      params: [
        { name: 'changedValues', type: 'Record<string, any>' },
        { name: 'allValues', type: 'Record<string, any>' },
      ],
    },
    onFinish: {
      params: [{ name: 'values', type: 'Record<string, any>' }],
    },
    onFinishFailed: {
      params: [{ name: 'errorInfo', type: 'any' }],
    },
  },
  slots: {},
  children: {
    type: 'nodes',
    description: '通常为 Form.Item 列表',
  },
};
