import {
  defineContractProps,
  COMPONENT_CONTRACT_V1_VERSION,
  type ComponentContract,
} from '../../../types/contract';

export const modelContract: ComponentContract = {
  componentType: 'Model',
  runtimeType: 'shenbi.Model',
  category: 'layout',
  version: COMPONENT_CONTRACT_V1_VERSION,
  icon: 'LayoutTemplate',
  description: '将另一个页面作为可复用组件嵌入',
  props: defineContractProps({
    fileId: {
      type: 'string',
      required: true,
      allowExpression: true,
      description: '子页面文件 ID',
    },
    params: {
      type: 'object',
      allowExpression: true,
      description: '传递给子页面的参数（覆盖子页面 Context 中声明的 params 默认值）',
    },
    loadingVariant: {
      type: 'enum',
      enum: ['spinner', 'skeleton'],
      default: 'spinner',
      allowExpression: true,
      description: '子页面定义加载期间的占位方式；skeleton 只展示骨架，不展示转圈图标',
    },
  }),
  events: {},
  slots: {},
  children: {
    type: 'none',
    description: '不支持子节点，内容由子页面 Schema 决定',
  },
};
