import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, typedValueSetter } from '../props';

export const callModuleProps: ContractProps = [
  propEntry('optApiId', textProp('子 API 的 ID', { default: '', required: true })),
  propEntry('requestParams', {
    type: 'object',
    default: {},
    description: '传给子 API 的请求参数对象；子 API 从 `__module_params` 读取',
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
    inputs: [
      {
        id: 'input',
        label: '执行输入',
        dataType: 'any',
        description:
          '确定执行先后；子 API 与业务参数从 config.optApiId 和 config.requestParams 读取',
      },
    ],
    outputs: [{ id: 'result', label: '返回结果', dataType: 'any' }],
  },
};
