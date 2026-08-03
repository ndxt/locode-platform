import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { numberProp, propEntry, textProp, typedValueSetter, variableProp } from '../props';

export const sortAsTreeProps: ContractProps = [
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
  propEntry('maxDepth', numberProp('最大树深度，未配置时不额外限制', { default: -1 })),
  propEntry('maxNodes', numberProp('最大节点数，未配置时遵循执行上下文限制', { default: -1 })),
];

export const sortAsTreeContract: GatewayNodeContract = {
  componentType: 'Gateway.SortAsTree',
  nodeType: 'sort-as-tree',
  displayNameKey: '树形排序',
  category: 'gateway-data-proc',
  icon: 'Network',
  color: '#a855f7',
  description: '按照父子关系进行树形排序，生成深度优先遍历的列表',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: sortAsTreeProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
  },
};
