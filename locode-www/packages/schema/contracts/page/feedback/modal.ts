import {
  defineContractProps,
  COMPONENT_CONTRACT_V1_VERSION,
  type ComponentContract,
} from '../../../types/contract';

export const modalContract: ComponentContract = {
  componentType: 'Modal',
  runtimeType: 'antd.Modal',
  category: 'feedback',
  icon: 'Layers2',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: defineContractProps({
    open: {
      type: 'boolean',
      allowExpression: true,
      required: true,
    },
    title: {
      type: 'any',
      allowExpression: true,
    },
    width: {
      type: 'any',
      allowExpression: true,
      description: '支持 number 或 string',
    },
    centered: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '垂直居中展示弹窗',
    },
    destroyOnClose: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      deprecated: true,
      deprecatedMessage: '请使用 destroyOnHidden 替换',
      description: '关闭时销毁 Modal 里的子元素（已废弃）',
    },
    destroyOnHidden: {
      type: 'boolean',
      default: false,
      allowExpression: true,
      description: '关闭时销毁 Modal 里的子元素（隐藏时）',
    },
    mask: {
      type: 'any',
      default: true,
      allowExpression: true,
      description: '遮罩效果（boolean 或 { enabled, blur, closable }）',
    },
    keyboard: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否支持键盘 esc 关闭',
    },
    closable: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      description: '是否显示关闭按钮',
    },
    maskClosable: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      deprecated: true,
      deprecatedMessage: '请使用 mask.closable 替换',
      description: '点击蒙层是否允许关闭',
    },
    footer: {
      type: 'any',
      allowExpression: true,
      description: '支持 null/ReactNode',
    },
  }),
  events: {
    onOk: {
      description: '点击底部「确定」按钮时触发',
      params: [{ name: 'event', type: 'MouseEvent' }],
    },
    onCancel: {
      description: '点击「取消」、遮罩关闭或右上角关闭时触发',
      params: [{ name: 'event', type: 'MouseEvent' }],
    },
  },
  slots: {
    footer: {
      description: '自定义底部区域',
      multiple: false,
    },
  },
  children: {
    type: 'mixed',
  },
};
