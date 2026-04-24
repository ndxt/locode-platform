import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const metadataContract: GatewayNodeContract = {
  componentType: 'Gateway.Metadata',
  nodeType: 'metadata',
  displayNameKey: '元数据',
  category: 'gateway-data',
  icon: 'FileJson',
  color: '#06b6d4',
  description: '定义元数据信息',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [],
    outputs: [{ id: 'metadata', label: '元数据', dataType: 'object' }],
  },
};
