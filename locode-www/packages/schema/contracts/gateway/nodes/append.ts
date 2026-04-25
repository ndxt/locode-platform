import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, rightValueProp, mapTableProp } from '../props';

export const appendProps: ContractProps = [
  propEntry('targetData', {
    ...rightValueProp('目标数据集，指向需要添加派生字段的数据集'),
    required: true,
  }),
  propEntry('fieldMap', mapTableProp('派生字段映射关系，key 为字段名，value 为计算表达式',
    '字段名', '计算表达式')),
];

export const appendContract: GatewayNodeContract = {
  componentType: 'Gateway.Append',
  nodeType: 'append',
  displayNameKey: '添加字段',
  category: 'gateway-data-proc',
  icon: 'PlusSquare',
  color: '#a855f7',
  description: '在指定的数据集中添加新的属性或修改属性',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: appendProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
  },
};
