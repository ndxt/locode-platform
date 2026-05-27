import {
  defineContractProps,
  COMPONENT_CONTRACT_V1_VERSION,
  type ComponentContract,
} from '../../../types/contract';

export const cardContract: ComponentContract = {
  componentType: 'Card',
  runtimeType: 'antd.Card',
  category: 'data-display',
  icon: 'CreditCard',
  usageScenario: '通用内容容器、信息分组卡片、KPI展示块',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: defineContractProps({
    title: {
      type: 'any',
      allowExpression: true,
    },
    extra: {
      type: 'any',
      allowExpression: true,
    },
    bordered: {
      type: 'boolean',
      default: true,
      allowExpression: true,
      deprecated: true,
      deprecatedMessage: 'Use variant instead.',
    },
    variant: {
      type: 'enum',
      enum: ['outlined', 'borderless'],
      default: 'outlined',
      allowExpression: true,
    },
    size: {
      type: 'enum',
      enum: ['default', 'small'],
      allowExpression: true,
    },
    hoverable: {
      type: 'boolean',
      default: false,
      allowExpression: true,
    },
    styles: {
      type: 'object',
      allowExpression: true,
      description: 'Ant Design semantic DOM styles, for example { body: { display: "flex" } }.',
    },
  }),
  events: {},
  slots: {
    title: { description: '标题插槽', multiple: false },
    extra: { description: '右上角扩展区域', multiple: false },
  },
  children: {
    type: 'mixed',
  },
};
