import {
  defineContractProps,
  COMPONENT_CONTRACT_V1_VERSION,
  type ContractProp,
  type ComponentContract,
} from '../../../types/contract';
import { antdIconNameOptions } from './icon';

export const buttonColorOptions = [
  'default',
  'primary',
  'danger',
  'blue',
  'purple',
  'cyan',
  'green',
  'magenta',
  'pink',
  'red',
  'orange',
  'yellow',
  'volcano',
  'geekblue',
  'lime',
  'gold',
];

export const buttonVariantOptions = ['outlined', 'dashed', 'solid', 'filled', 'text', 'link'];

const buttonLoadingDelayProp: ContractProp = {
  type: 'number',
  allowExpression: true,
  description: '展示 loading 状态前的延迟时间（毫秒）',
};

const buttonLoadingIconProp: ContractProp = {
  type: 'any',
  allowExpression: true,
  description: '自定义 loading 图标',
  setter: 'textarea',
};

export const buttonLoadingShape: Record<string, ContractProp> = {
  delay: buttonLoadingDelayProp,
  icon: buttonLoadingIconProp,
};

const buttonClassNamesRootProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '根节点语义类名',
};

const buttonClassNamesIconProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '图标节点语义类名',
};

const buttonClassNamesContentProp: ContractProp = {
  type: 'string',
  allowExpression: true,
  description: '内容节点语义类名',
};

export const buttonClassNamesShape: Record<string, ContractProp> = {
  root: buttonClassNamesRootProp,
  icon: buttonClassNamesIconProp,
  content: buttonClassNamesContentProp,
};

const buttonStylesRootProp: ContractProp = {
  type: 'any',
  allowExpression: true,
  description: '根节点语义样式',
  setter: 'textarea',
};

const buttonStylesIconProp: ContractProp = {
  type: 'any',
  allowExpression: true,
  description: '图标节点语义样式',
  setter: 'textarea',
};

const buttonStylesContentProp: ContractProp = {
  type: 'any',
  allowExpression: true,
  description: '内容节点语义样式',
  setter: 'textarea',
};

export const buttonStylesShape: Record<string, ContractProp> = {
  root: buttonStylesRootProp,
  icon: buttonStylesIconProp,
  content: buttonStylesContentProp,
};

export const buttonContract: ComponentContract = {
  componentType: 'Button',
  runtimeType: 'antd.Button',
  category: 'general',
  icon: 'MousePointerClick',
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
      key: 'state',
      label: '状态',
      category: 'interaction',
      icon: 'MousePointer2',
      order: 20,
    },
    {
      key: 'icon',
      label: '图标',
      category: 'style',
      icon: 'Box',
      order: 30,
    },
    {
      key: 'appearance',
      label: '外观',
      category: 'style',
      icon: 'Palette',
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
    type: {
      type: 'enum',
      enum: ['primary', 'default', 'dashed', 'text', 'link'],
      default: 'default',
      allowExpression: true,
      description: '按钮类型',
      setterGroup: 'basic',
    },
    color: {
      type: 'enum',
      enum: buttonColorOptions,
      default: 'default',
      allowExpression: true,
      description: '按钮颜色，配合 variant 使用',
      setterGroup: 'appearance',
    },
    variant: {
      type: 'enum',
      enum: buttonVariantOptions,
      default: 'outlined',
      allowExpression: true,
      description: '按钮变体样式，配合 color 使用',
      setterGroup: 'appearance',
    },
    size: {
      type: 'enum',
      enum: ['large', 'middle', 'small'],
      default: 'middle',
      allowExpression: true,
      description: '按钮尺寸',
      setterGroup: 'appearance',
    },
    danger: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否启用危险样式，常用于删除、取消等高风险操作',
      setterGroup: 'appearance',
    },
    ghost: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否启用幽灵按钮样式，通常用于深色或图片背景',
      setterGroup: 'appearance',
    },
    loading: {
      type: 'any',
      default: false,
      allowExpression: true,
      description: '加载状态，支持布尔值或 { delay, icon }',
      setterGroup: 'state',
      setter: {
        type: 'object',
        layout: 'compactObject',
        toggleable: true,
        toggleDefaultValue: true,
        toggleOffValue: false,
        columns: [
          {
            key: 'delay',
            label: '延迟',
            summary: { prefix: 'delay:' },
            prop: buttonLoadingDelayProp,
          },
          {
            key: 'icon',
            label: '图标',
            placement: 'advanced',
            summary: true,
            prop: buttonLoadingIconProp,
          },
        ],
      },
    },
    disabled: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否禁用按钮，支持绑定布尔表达式',
      setterGroup: 'state',
      setter: 'expression',
    },
    block: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '是否将按钮宽度撑满父容器',
      setterGroup: 'appearance',
    },
    shape: {
      type: 'enum',
      enum: ['default', 'circle', 'round', 'square'],
      default: 'default',
      allowExpression: true,
      description: '按钮形状',
      setterGroup: 'appearance',
    },
    htmlType: {
      type: 'enum',
      enum: ['button', 'submit', 'reset'],
      default: 'button',
      description: '原生 button 的 type 属性',
      setterGroup: 'advanced',
    },
    href: {
      type: 'string',
      allowExpression: true,
      description: '点击后跳转的链接地址',
      setterGroup: 'advanced',
    },
    target: {
      type: 'enum',
      enum: ['_self', '_blank', '_parent', '_top'],
      allowExpression: true,
      description: '链接打开方式',
      setterGroup: 'advanced',
    },
    icon: {
      type: 'SchemaNode',
      description: '按钮图标节点',
      setterGroup: 'icon',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          {
            key: 'name',
            label: '图标',
            prop: {
              type: 'string',
              enum: antdIconNameOptions,
              default: 'SearchOutlined',
              allowExpression: true,
              description: 'Ant Design 图标名称',
            },
          },
          {
            key: 'spin',
            label: '旋转',
            placement: 'advanced',
            summary: { hideDefault: true },
            prop: {
              type: 'boolean',
              default: false,
              allowExpression: true,
              description: '是否让图标持续旋转',
            },
          },
          {
            key: 'rotate',
            label: '角度',
            placement: 'advanced',
            summary: { prefix: 'rot:' },
            prop: {
              type: 'number',
              allowExpression: true,
              description: '图标旋转角度',
            },
          },
          {
            key: 'twoToneColor',
            label: '双色',
            placement: 'advanced',
            summary: true,
            prop: {
              type: 'string',
              allowExpression: true,
              description: '双色图标的主题色',
            },
          },
        ],
      },
    },
    iconPlacement: {
      type: 'enum',
      enum: ['start', 'end'],
      default: 'start',
      allowExpression: true,
      description: '按钮图标位置',
      setterGroup: 'icon',
    },
    autoInsertSpace: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '两个中文字符之间是否自动插入空格',
      setterGroup: 'advanced',
    },
    className: {
      type: 'string',
      allowExpression: true,
      description: '按钮类名',
      setterGroup: 'advanced',
    },
    rootClassName: {
      type: 'string',
      allowExpression: true,
      description: '按钮根节点类名',
      setterGroup: 'advanced',
    },
    classNames: {
      type: 'object',
      shape: buttonClassNamesShape,
      allowExpression: true,
      description: '语义化 DOM 类名',
      setterGroup: 'advanced',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: 'root', label: '根节点', prop: buttonClassNamesRootProp },
          { key: 'icon', label: '图标', prop: buttonClassNamesIconProp },
          { key: 'content', label: '内容', prop: buttonClassNamesContentProp },
        ],
      },
    },
    styles: {
      type: 'object',
      shape: buttonStylesShape,
      allowExpression: true,
      description: '语义化 DOM 样式',
      setterGroup: 'advanced',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [
          { key: 'root', label: '根节点', prop: buttonStylesRootProp },
          { key: 'icon', label: '图标', prop: buttonStylesIconProp },
          { key: 'content', label: '内容', prop: buttonStylesContentProp },
        ],
      },
    },
    style: {
      type: 'object',
      allowExpression: true,
      description: '按钮样式对象',
      setterGroup: 'advanced',
      setter: 'json',
    },
  }),
  events: {
    onClick: {
      description: '点击按钮',
      params: [{ name: 'event', type: 'MouseEvent' }],
    },
  },
  slots: {},
  children: {
    type: 'mixed',
    description: '按钮文本或子节点',
    default: '按钮',
  },
};
