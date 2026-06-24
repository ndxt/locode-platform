import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  enumOption,
  enumProp,
  propEntry,
  textProp,
  typedValueSetter,
  variableProp,
} from '../props';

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
      '返回类型：状态对象=返回执行状态包装对象；数据结果=返回“返回数据”字段指定的数据；文件结果=返回文件下载/输出结果；原始数据=不做标准包装，按原始值返回；错误结果=按错误响应返回指定内容；调试转储=返回流程调试上下文；模型结果=返回全部流程模型数据。',
      gatewayResultTypeOptions,
      { default: 'model', setter: 'enum' },
    ),
  ),
  propEntry(
    'returnData',
    variableProp('返回数据或数据集引用，resultType 为 data/raw/file/error 时常用', {
      setter: typedValueSetter({
        valueKinds: ['constant', 'template', 'variable', 'variable-template'],
      }),
    }),
  ),
  propEntry('resultOptions', textProp('兼容旧字段，等同 resultType', { default: '' })),
];

export const endContract: GatewayNodeContract = {
  componentType: 'Gateway.End',
  nodeType: 'end',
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
