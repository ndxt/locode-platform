import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, enumProp, enumOption, typedValueProp } from '../props';

const gatewayResultTypeOptions = [
  enumOption('state', '返回状态'),
  enumOption('data', '返回数据集'),
  enumOption('file', '文件'),
  enumOption('raw', '按原始格式返回'),
  enumOption('error', '报错信息'),
  enumOption('dump', '调试数据'),
  enumOption('model', '所有模型数据'),
];

export const endProps: ContractProps = [
  propEntry(
    'resultType',
    enumProp(
      '返回类型：model|state|data|raw|file|error|dump，默认model',
      gatewayResultTypeOptions,
      { default: 'model', setter: 'enum' },
    ),
  ),
  propEntry(
    'returnData',
    typedValueProp('返回数据或数据集引用，resultType 为 data/raw/file/error 时常用', {
      valueKinds: ['constant', 'template', 'variable'],
      allowCustomVariable: false,
      defaultValue: '',
    }),
  ),
  propEntry('resultOptions', textProp('兼容旧字段，等同 resultType', { default: '' })),
];

export const endContract: GatewayNodeContract = {
  componentType: 'Gateway.End',
  nodeType: 'results',
  displayNameKey: '返回结果',
  category: 'gateway-endpoints',
  icon: 'Square',
  color: '#ef4444',
  description: 'API 出口节点，返回执行结果',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: endProps,
  ports: {
    inputs: [{ id: 'result', label: '返回值', dataType: 'any' }],
    outputs: [],
  },
};
