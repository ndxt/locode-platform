import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const assignmentContract: GatewayNodeContract = {
  componentType: 'Gateway.Assignment',
  nodeType: 'assignment',
  displayNameKey: '数据赋值',
  category: 'gateway-data-proc',
  icon: 'Equal',
  color: '#a855f7',
  description: '给一个已存在的数据集进行赋值',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'any' }],
  },
};
