import {
  COMPONENT_CONTRACT_V1_VERSION,
  defineContractProps,
  type ComponentContract,
  type ContractProp,
} from '../../../types/contract';

export const mobileButtonColorOptions = ['default', 'primary', 'success', 'warning', 'danger'];

export const mobileButtonFillOptions = ['solid', 'outline', 'none'];

export const mobileButtonSizeOptions = ['mini', 'small', 'middle', 'large'];

export const mobileButtonShapeOptions = ['default', 'rounded', 'rectangular'];

const mobileButtonTextColorProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '按钮文字颜色，对应 --text-color',
  setter: 'color',
};

const mobileButtonBackgroundColorProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '按钮背景颜色，对应 --background-color',
  setter: 'color',
};

const mobileButtonBorderRadiusProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '按钮圆角大小，对应 --border-radius',
};

const mobileButtonBorderWidthProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '按钮边框宽度，对应 --border-width',
};

const mobileButtonBorderStyleProp: ContractProp = {
  type: 'enum',
  enum: ['solid', 'dashed', 'dotted', 'none'],
  default: 'solid',
  allowExpression: true,
  description: '按钮边框样式，对应 --border-style',
};

const mobileButtonBorderColorProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '按钮边框颜色，对应 --border-color',
  setter: 'color',
};

export const mobileButtonStyleShape: Record<string, ContractProp> = {
  '--text-color': mobileButtonTextColorProp,
  '--background-color': mobileButtonBackgroundColorProp,
  '--border-radius': mobileButtonBorderRadiusProp,
  '--border-width': mobileButtonBorderWidthProp,
  '--border-style': mobileButtonBorderStyleProp,
  '--border-color': mobileButtonBorderColorProp,
};

export const mobileButtonContract: ComponentContract = {
  componentType: 'Button',
  runtimeType: 'antdMobile.Button',
  category: 'general',
  icon: 'MousePointerClick',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '用于开始一个即时操作。',
  usageScenario: '标记或封装一组操作命令，响应用户点击并触发业务逻辑。',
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
      key: 'state',
      label: '状态',
      category: 'interaction',
      icon: 'MousePointer2',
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
      key: 'loading',
      label: '加载',
      category: 'interaction',
      icon: 'Loader',
      order: 40,
    },
    {
      key: 'advanced',
      label: '高级能力',
      category: 'advanced',
      icon: 'Shield',
      order: 50,
    },
  ],
  props: defineContractProps({
    color: {
      type: 'enum',
      enum: mobileButtonColorOptions,
      default: 'default',
      allowExpression: true,
      description: '按钮颜色',
      setterGroup: 'appearance',
    },
    fill: {
      type: 'enum',
      enum: mobileButtonFillOptions,
      default: 'solid',
      allowExpression: true,
      description: '填充模式',
      setterGroup: 'appearance',
    },
    size: {
      type: 'enum',
      enum: mobileButtonSizeOptions,
      default: 'middle',
      allowExpression: true,
      description: '按钮大小',
      setterGroup: 'appearance',
    },
    shape: {
      type: 'enum',
      enum: mobileButtonShapeOptions,
      default: 'default',
      allowExpression: true,
      description: '按钮形状',
      setterGroup: 'appearance',
    },
    block: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否是块级元素',
      setterGroup: 'appearance',
    },
    disabled: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否禁用',
      setterGroup: 'state',
      setter: 'expression',
    },
    loading: {
      type: 'enum',
      enum: [false, true, 'auto'],
      default: false,
      allowExpression: true,
      description: "是否处于加载状态，'auto' 会监听 onClick 的 Promise 状态",
      setterGroup: 'loading',
    },
    loadingText: {
      type: 'string',
      allowExpression: true,
      description: '加载状态下额外展示的文字',
      setterGroup: 'loading',
      dependsOn: { field: 'loading', op: 'ne', value: false },
    },
    loadingIcon: {
      type: 'SchemaNode',
      allowExpression: true,
      description: '加载状态下的 icon 图标节点，不配置时使用默认 DotLoading',
      setterGroup: 'loading',
      dependsOn: { field: 'loading', op: 'ne', value: false },
    },
    type: {
      type: 'enum',
      enum: ['button', 'submit', 'reset'],
      default: 'button',
      description: '原生 button 元素的 type 属性',
      setterGroup: 'advanced',
    },
    id: {
      type: 'string',
      allowExpression: true,
      description: '原生 button 元素 id',
      setterGroup: 'advanced',
    },
    form: {
      type: 'string',
      allowExpression: true,
      description: '关联的原生 form 元素 id',
      setterGroup: 'advanced',
    },
    className: {
      type: 'string',
      allowExpression: true,
      description: '按钮类名',
      setterGroup: 'advanced',
    },
    style: {
      type: 'object',
      shape: mobileButtonStyleShape,
      allowExpression: true,
      description: '按钮样式对象，支持 Ant Design Mobile Button CSS 变量',
      setterGroup: 'advanced',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: '--text-color', label: '文字色', prop: mobileButtonTextColorProp },
          { key: '--background-color', label: '背景色', prop: mobileButtonBackgroundColorProp },
          { key: '--border-radius', label: '圆角', prop: mobileButtonBorderRadiusProp },
          { key: '--border-width', label: '边框宽度', prop: mobileButtonBorderWidthProp },
          { key: '--border-style', label: '边框样式', prop: mobileButtonBorderStyleProp },
          { key: '--border-color', label: '边框色', prop: mobileButtonBorderColorProp },
        ],
      },
    },
  }),
  events: {
    onClick: {
      description: '点击事件',
      params: [{ name: 'event', type: 'React.MouseEvent<HTMLButtonElement, MouseEvent>' }],
    },
    onMouseDown: {
      description: '鼠标按下事件',
      params: [{ name: 'event', type: 'React.MouseEvent<HTMLButtonElement, MouseEvent>' }],
    },
    onMouseUp: {
      description: '鼠标抬起事件',
      params: [{ name: 'event', type: 'React.MouseEvent<HTMLButtonElement, MouseEvent>' }],
    },
    onTouchStart: {
      description: '触摸开始事件',
      params: [{ name: 'event', type: 'React.TouchEvent<HTMLButtonElement>' }],
    },
    onTouchEnd: {
      description: '触摸结束事件',
      params: [{ name: 'event', type: 'React.TouchEvent<HTMLButtonElement>' }],
    },
  },
  slots: {},
  children: {
    type: 'mixed',
    description: '按钮文本或子节点',
    default: '按钮',
  },
};
