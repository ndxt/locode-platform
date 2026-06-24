import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, typedValueSetter } from '../props';

export const callModuleProps: ContractProps = [
  propEntry('optApiId', textProp('子 API 的 ID', { default: '', required: true })),
  propEntry('requestParams', {
    type: 'object',
    default: {},
    description: '传给子 API 的请求参数对象',
    setter: typedValueSetter({
      valueKinds: [
        'constant',
        'template',
        'variable',
        'variable-template',
        'json-string',
        'json-string-template',
      ],
    }),
  }),
];

export const callModuleContract: GatewayNodeContract = {
  componentType: 'Gateway.CallModule',
  nodeType: 'call-module',
  displayNameKey: '调用模块',
  category: 'gateway-http',
  icon: 'Blocks',
  color: '#3b82f6',
  description: '调用指定子 API 并返回结果数据集',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: callModuleProps,
  ports: {
    inputs: [{ id: 'params', label: '调用参数', dataType: 'object' }],
    outputs: [{ id: 'result', label: '返回结果', dataType: 'any' }],
  },
};
