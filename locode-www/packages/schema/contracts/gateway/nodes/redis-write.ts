import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const redisWriteContract: GatewayNodeContract = {
  componentType: 'Gateway.RedisWrite',
  nodeType: 'redis-write',
  displayNameKey: 'Redis 写入',
  category: 'gateway-data',
  icon: 'Database',
  color: '#f97316',
  description: '写入数据到 Redis',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'data', label: '数据', dataType: 'object' }],
    outputs: [{ id: 'result', label: '写入结果', dataType: 'object' }],
  },
};
