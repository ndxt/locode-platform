import {
  COMPONENT_CONTRACT_V1_VERSION,
  defineContractProps,
  type ComponentContract,
  type ContractProp,
} from '../../../types/contract';

const safeAreaMultipleProp: ContractProp = {
  type: 'number',
  default: 1,
  allowExpression: true,
  description: '安全区显示倍数，对应 --multiple',
};

export const mobileSafeAreaStyleShape: Record<string, ContractProp> = {
  '--multiple': safeAreaMultipleProp,
};

export const mobileSafeAreaContract: ComponentContract = {
  componentType: 'SafeArea',
  runtimeType: 'antdMobile.SafeArea',
  category: 'layout',
  icon: 'PanelTop',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '在全面屏下提供自适应的边距调整。',
  usageScenario: '网页全屏展示，需要自动适配顶部刘海区或底部手势区时使用。',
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
      key: 'advanced',
      label: '高级能力',
      category: 'advanced',
      icon: 'Shield',
      order: 20,
    },
  ],
  props: defineContractProps({
    position: {
      type: 'enum',
      enum: ['top', 'bottom'],
      default: 'bottom',
      required: true,
      allowExpression: true,
      description: '安全区的位置，官方组件必填；编辑器新建默认 bottom',
      setterGroup: 'basic',
    },
    className: {
      type: 'string',
      allowExpression: true,
      description: '根节点类名',
      setterGroup: 'advanced',
    },
    style: {
      type: 'object',
      shape: mobileSafeAreaStyleShape,
      allowExpression: true,
      description: '根节点样式对象，支持 SafeArea CSS 变量',
      setterGroup: 'advanced',
      setter: {
        type: 'object',
        layout: 'compactObject',
        columns: [{ key: '--multiple', label: '倍数', prop: safeAreaMultipleProp }],
      },
    },
  }),
  events: {},
  slots: {},
  children: {
    type: 'none',
    description: 'SafeArea 不渲染子节点',
  },
};
