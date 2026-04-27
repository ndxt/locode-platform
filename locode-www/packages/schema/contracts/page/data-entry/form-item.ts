import {
  defineContractProps,
  COMPONENT_CONTRACT_V1_VERSION,
  type ContractProp,
  type ComponentContract,
} from '../../../types/contract';

export const formItemValidateTriggerOptions = ['onChange', 'onBlur', 'onFocus'];

const formItemColSpanProp: ContractProp = {
  type: 'number',
  allowExpression: true,
  description: '栅格占位格数',
};

const formItemColOffsetProp: ContractProp = {
  type: 'number',
  allowExpression: true,
  description: '栅格左侧偏移格数',
};

const formItemColOrderProp: ContractProp = {
  type: 'number',
  allowExpression: true,
  description: '栅格顺序',
};

const formItemColResponsiveProp: ContractProp = {
  type: 'any',
  allowExpression: true,
  description: '响应式栅格配置，如 { "span": 12 }',
  setter: 'textarea',
};

export const formItemColShape: Record<string, ContractProp> = {
  span: formItemColSpanProp,
  offset: formItemColOffsetProp,
  order: formItemColOrderProp,
  xs: formItemColResponsiveProp,
  sm: formItemColResponsiveProp,
  md: formItemColResponsiveProp,
  lg: formItemColResponsiveProp,
  xl: formItemColResponsiveProp,
  xxl: formItemColResponsiveProp,
};

export const formItemContract: ComponentContract = {
  componentType: 'Form.Item',
  runtimeType: 'antd.Form.Item',
  category: 'data-entry',
  icon: 'SquareDashedBottom',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: defineContractProps({
    name: {
      type: 'any',
      description: '字段路径，支持 string 或 string[]',
      allowExpression: true,
    },
    id: {
      type: 'string',
      allowExpression: true,
      description: '字段 DOM id',
    },
    label: {
      type: 'any',
      allowExpression: true,
      description: '标签文本或自定义内容',
    },
    labelAlign: {
      type: 'enum',
      enum: ['left', 'right'],
      allowExpression: true,
      description: '标签文本对齐方式',
    },
    labelCol: {
      type: 'object',
      shape: formItemColShape,
      allowExpression: true,
      description: 'label 标签布局，会覆盖 Form 的 labelCol',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: 'span', label: '跨度', summary: { prefix: 'span:' }, prop: formItemColSpanProp },
          {
            key: 'offset',
            label: '偏移',
            summary: { prefix: 'off:' },
            prop: formItemColOffsetProp,
          },
          { key: 'order', label: '顺序', placement: 'advanced', prop: formItemColOrderProp },
          { key: 'xs', label: 'xs', placement: 'advanced', prop: formItemColResponsiveProp },
          { key: 'sm', label: 'sm', placement: 'advanced', prop: formItemColResponsiveProp },
          { key: 'md', label: 'md', placement: 'advanced', prop: formItemColResponsiveProp },
          { key: 'lg', label: 'lg', placement: 'advanced', prop: formItemColResponsiveProp },
          { key: 'xl', label: 'xl', placement: 'advanced', prop: formItemColResponsiveProp },
          { key: 'xxl', label: 'xxl', placement: 'advanced', prop: formItemColResponsiveProp },
        ],
      },
    },
    wrapperCol: {
      type: 'object',
      shape: formItemColShape,
      allowExpression: true,
      description: '输入控件布局，会覆盖 Form 的 wrapperCol',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: 'span', label: '跨度', summary: { prefix: 'span:' }, prop: formItemColSpanProp },
          {
            key: 'offset',
            label: '偏移',
            summary: { prefix: 'off:' },
            prop: formItemColOffsetProp,
          },
          { key: 'order', label: '顺序', placement: 'advanced', prop: formItemColOrderProp },
          { key: 'xs', label: 'xs', placement: 'advanced', prop: formItemColResponsiveProp },
          { key: 'sm', label: 'sm', placement: 'advanced', prop: formItemColResponsiveProp },
          { key: 'md', label: 'md', placement: 'advanced', prop: formItemColResponsiveProp },
          { key: 'lg', label: 'lg', placement: 'advanced', prop: formItemColResponsiveProp },
          { key: 'xl', label: 'xl', placement: 'advanced', prop: formItemColResponsiveProp },
          { key: 'xxl', label: 'xxl', placement: 'advanced', prop: formItemColResponsiveProp },
        ],
      },
    },
    colon: {
      type: 'boolean',
      allowExpression: true,
      description: '是否显示 label 后面的冒号',
    },
    htmlFor: {
      type: 'string',
      allowExpression: true,
      description: '设置子元素 label 的 htmlFor',
    },
    rules: {
      type: 'array',
      allowExpression: true,
      description: '校验规则',
      setter: 'textarea',
    },
    required: {
      type: 'boolean',
      allowExpression: true,
    },
    initialValue: {
      type: 'any',
      allowExpression: true,
      description: '字段默认值',
      setter: 'textarea',
    },
    valuePropName: {
      type: 'string',
      allowExpression: true,
      description: '子节点值属性名，如 checked',
    },
    trigger: {
      type: 'string',
      default: 'onChange',
      allowExpression: true,
      description: '收集字段值的触发事件',
    },
    getValueFromEvent: {
      type: 'function',
      description: '从事件中提取字段值',
      setter: 'textarea',
    },
    getValueProps: {
      type: 'function',
      description: '为子元素追加属性',
      setter: 'textarea',
    },
    normalize: {
      type: 'function',
      description: '字段值标准化函数',
      setter: 'textarea',
    },
    dependencies: {
      type: 'array',
      allowExpression: true,
      description: '依赖字段，依赖更新时触发校验与更新',
      setter: 'textarea',
    },
    validateTrigger: {
      type: 'array',
      enum: formItemValidateTriggerOptions,
      allowExpression: true,
      description: '字段校验触发时机',
      setter: { type: 'enumList' },
    },
    validateDebounce: {
      type: 'number',
      allowExpression: true,
      description: '校验防抖时间（毫秒）',
    },
    validateFirst: {
      type: 'enum',
      enum: [true, false, 'parallel'],
      allowExpression: true,
      description: '是否在某一规则校验不通过时停止校验',
    },
    validateStatus: {
      type: 'enum',
      enum: ['success', 'warning', 'error', 'validating'],
      allowExpression: true,
      description: '校验状态',
    },
    hasFeedback: {
      type: 'any',
      default: false,
      allowExpression: true,
      description: '是否展示校验状态图标，支持自定义 icons',
      setter: 'textarea',
    },
    help: {
      type: 'any',
      allowExpression: true,
      description: '提示信息',
      setter: 'textarea',
    },
    extra: {
      type: 'any',
      allowExpression: true,
      description: '额外提示信息',
      setter: 'textarea',
    },
    tooltip: {
      type: 'any',
      allowExpression: true,
      description: '配置提示信息',
      setter: 'textarea',
    },
    messageVariables: {
      type: 'object',
      allowExpression: true,
      description: '默认校验字段信息',
      setter: 'json',
    },
    noStyle: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '不带样式，作为纯字段控件使用',
    },
    hidden: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '隐藏字段，仍会收集和校验字段',
    },
    preserve: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '字段删除时保留字段值',
    },
    shouldUpdate: {
      type: 'any',
      allowExpression: true,
      description: '自定义字段更新逻辑，支持 boolean 或函数',
      setter: 'textarea',
    },
    layout: {
      type: 'enum',
      enum: ['horizontal', 'vertical'],
      allowExpression: true,
      description: '表单项布局',
    },
    className: {
      type: 'string',
      allowExpression: true,
      description: '表单项类名',
    },
    rootClassName: {
      type: 'string',
      allowExpression: true,
      description: '根节点类名',
    },
    style: {
      type: 'object',
      allowExpression: true,
      description: '表单项样式对象',
      setter: 'json',
    },
  }),
  events: {},
  slots: {},
  children: {
    type: 'mixed',
    description: '通常为 Input/Select 等单个子组件',
  },
};
