import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const crossTableContract: GatewayNodeContract = {
  componentType: 'Gateway.CrossTable',
  nodeType: 'cross-table',
  displayNameKey: '交叉制表',
  category: 'gateway-data-proc',
  icon: 'Table',
  color: '#a855f7',
  description: '交叉制表，主要功能是行转列',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
  },
};
