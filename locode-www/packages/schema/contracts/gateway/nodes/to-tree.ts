import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { numberProp, propEntry, textProp, typedValueSetter, variableProp } from '../props';

export const toTreeProps: ContractProps = [
  propEntry(
    'data',
    variableProp('数据集名.变量名', {
      setter: typedValueSetter({ valueKinds: ['variable', 'template'] }),
    }),
  ),
  propEntry(
    'parentExpress',
    textProp('数据记录中 从父记录中获取的值的 表达式，和下面的值相等表示父子关系成立'),
  ),
  propEntry(
    'childExpress',
    textProp('数据记录中 从子记录中获取的值的 表达式，和上面的值相等表示子父关系成立'),
  ),
  propEntry(
    'childrenFiled',
    textProp('子记录集的字段名，默认children，它是一个树形结构的数组', {
      default: 'children',
    }),
  ),
  propEntry('maxDepth', numberProp('最大树深度，未配置时不额外限制', { default: -1 })),
  propEntry('maxNodes', numberProp('最大节点数，未配置时遵循执行上下文限制', { default: -1 })),
];

export const toTreeContract: GatewayNodeContract = {
  componentType: 'Gateway.ToTree',
  nodeType: 'to-tree',
  displayNameKey: '生成树形',
  category: 'gateway-data-proc',
  icon: 'GitFork',
  color: '#a855f7',
  description: '将列表数据转换为树形结构的数据集',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: toTreeProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
    outputs: [{ id: 'output', label: '树形数据', dataType: 'array' }],
  },
};
