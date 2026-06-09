import {
  COMPONENT_CONTRACT_V1_VERSION,
  defineContractProps,
  type ComponentContract,
} from '../../../types/contract';

export const mobileDividerContract: ComponentContract = {
  componentType: 'Divider',
  runtimeType: 'antdMobile.Divider',
  category: 'layout',
  icon: 'Minus',
  version: COMPONENT_CONTRACT_V1_VERSION,
  description: '区隔内容的分割线。',
  usageScenario: '对不同章节的文本段落进行分割，或对行内文字、链接进行分割时使用。',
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
      key: 'appearance',
      label: '外观',
      category: 'style',
      icon: 'Palette',
      order: 20,
    },
    {
      key: 'advanced',
      label: '高级能力',
      category: 'advanced',
      icon: 'Shield',
      order: 30,
    },
  ],
  props: defineContractProps({
    direction: {
      type: 'enum',
      enum: ['horizontal', 'vertical'],
      default: 'horizontal',
      allowExpression: true,
      description: '水平还是垂直类型',
      setterGroup: 'appearance',
    },
    contentPosition: {
      type: 'enum',
      enum: ['center', 'left', 'right'],
      default: 'center',
      allowExpression: true,
      description: '内容位置，仅在 direction 为 horizontal 时有效',
      setterGroup: 'appearance',
      dependsOn: { field: 'direction', op: 'eq', value: 'horizontal' },
    },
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
    description: '分割线中间展示的文本或节点',
    default: '分割线',
  },
};
