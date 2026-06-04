import {
  COMPONENT_CONTRACT_V1_VERSION,
  defineContractProps,
  type ComponentContract,
} from '../../../types/contract';

export const mobileAutoCenterContract: ComponentContract = {
  componentType: 'AutoCenter',
  runtimeType: 'antdMobile.AutoCenter',
  category: 'layout',
  icon: 'AlignCenter',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '文本自动居中对齐。',
  usageScenario: '内容不够整行宽度，或达到满宽后需要保持自然排版时使用。',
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
    className: {
      type: 'string',
      allowExpression: true,
      description: '根节点类名',
      setterGroup: 'advanced',
    },
    style: {
      type: 'object',
      allowExpression: true,
      description: '根节点样式对象',
      setterGroup: 'advanced',
      setter: 'json',
    },
  }),
  events: {},
  slots: {},
  children: {
    type: 'mixed',
    description: '自动居中的文本或子节点',
    default: '居中内容',
  },
};
