import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const unitManagerContract: GatewayNodeContract = {
  componentType: 'Gateway.UnitManager',
  nodeType: 'unit-manager',
  displayNameKey: '单位管理',
  category: 'gateway-system',
  icon: 'Building',
  color: '#3b82f6',
  description: '管理单位',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'unit', label: '单位', dataType: 'object' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
