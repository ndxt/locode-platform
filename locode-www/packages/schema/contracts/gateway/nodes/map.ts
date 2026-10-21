import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { mapTableProp, propEntry, typedValueSetter, variableProp } from '../props';

export const mapProps: ContractProps = [
  propEntry(
    'data',
    variableProp('数据集名.变量名', {
      setter: typedValueSetter({ valueKinds: ['variable', 'template'] }),
    }),
  ),
  propEntry(
    'fieldMap',
    mapTableProp('字段映射关系，key为字段名，value为计算表达式', '字段名', '表达式'),
  ),
  propEntry(
    'normalize',
    mapTableProp(
      '可选标准化规则：trim、lower、upper、collapseWhitespace、nullIfBlank、string、number、coalesce:默认值；仅允许受限函数',
      '字段名',
      '函数',
    ),
  ),
];

export const mapContract: GatewayNodeContract = {
  componentType: 'Gateway.Map',
  nodeType: 'map',
  displayNameKey: '字段映射',
  category: 'gateway-data-proc',
  icon: 'ArrowLeftRight',
  color: '#a855f7',
  description: '以一个主输入数据集逐行映射新的节点结果；表达式可用 __. 引用其他数据集',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: mapProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'any' }],
  },
};
