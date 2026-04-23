import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const esWriteContract: GatewayNodeContract = {
  componentType: 'Gateway.EsWrite',
  nodeType: 'es-write',
  displayNameKey: 'ES 写入',
  category: 'gateway-data',
  icon: 'Database',
  color: '#10b981',
  description: '写入数据到 Elasticsearch',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'data', label: '数据', dataType: 'object' }],
    outputs: [{ id: 'result', label: '写入结果', dataType: 'object' }],
  },
};
