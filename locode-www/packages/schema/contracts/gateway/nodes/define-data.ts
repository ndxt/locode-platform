import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry } from '../props';

export const defineDataProps: ContractProps = [
  propEntry('jsonValue', {
    type: 'any',
    default: '{}',
    required: true,
    description: '通过 JSON 模板从请求、会话及已有数据集组装新结构，保存到当前节点 ID',
    setter: {
      type: 'code',
      language: 'json',
      placeholder: '{}',
    },
  }),
];

export const defineDataContract: GatewayNodeContract = {
  componentType: 'Gateway.DefineData',
  nodeType: 'define-data',
  displayNameKey: '定义数据',
  category: 'gateway-data-proc',
  icon: 'FileCode',
  color: '#a855f7',
  description: '从请求、会话及其他已有数据集组装新的对象或数据集',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: defineDataProps,
  ports: {
    inputs: [],
    outputs: [{ id: 'output', label: '数据集', dataType: 'object' }],
  },
};
