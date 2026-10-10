import {
  defineContractProps,
  COMPONENT_CONTRACT_V1_VERSION,
  type ComponentContract,
} from '../../../types/contract';

export const containerContract: ComponentContract = {
  componentType: 'Container',
  runtimeType: 'shenbi.Container',
  category: 'layout',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: defineContractProps({
    variant: {
      type: 'enum',
      enum: ['default', 'query'],
      default: 'default',
      allowExpression: true,
      description:
        '容器布局；query 仅用于查询条件区，统一最小 220px 等宽网格、8px 12px 间距及无内边距标签。省略时保留普通弹性布局。',
    },
    direction: {
      type: 'enum',
      enum: ['row', 'row-reverse', 'column', 'column-reverse'],
      default: 'column',
      allowExpression: true,
      description: '主轴方向',
    },
    gap: {
      type: 'number',
      default: 0,
      allowExpression: true,
      description: '子项间距（px）',
    },
    wrap: {
      type: 'enum',
      enum: ['nowrap', 'wrap', 'wrap-reverse'],
      default: 'nowrap',
      allowExpression: true,
      description: '是否换行',
    },
    style: {
      type: 'object',
      allowExpression: true,
      description: '透传 CSSProperties',
    },
  }),
  events: {},
  slots: {},
  children: {
    type: 'mixed',
    description: '容器子节点',
  },
};
