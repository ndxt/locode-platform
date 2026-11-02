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
  description: '在显式执行路径中，从请求、会话及已有数据集组装新结构；input 仅确定执行顺序',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: defineDataProps,
  ports: {
    inputs: [{ id: 'input', label: '执行输入', dataType: 'any' }],
    outputs: [{ id: 'output', label: '数据集', dataType: 'any' }],
  },
};
