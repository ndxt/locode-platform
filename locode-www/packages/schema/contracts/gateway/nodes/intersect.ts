import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const intersectContract: GatewayNodeContract = {
  componentType: 'Gateway.Intersect',
  nodeType: 'intersect',
  displayNameKey: '数据交集',
  category: 'gateway-data-proc',
  icon: 'Combine',
  color: '#a855f7',
  description: '求出两个集合的交集数据，按主键比较',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [
      { id: 'left', label: '数据集 A', dataType: 'array' },
      { id: 'right', label: '数据集 B', dataType: 'array' },
    ],
    outputs: [{ id: 'output', label: '交集', dataType: 'array' }],
  },
};
