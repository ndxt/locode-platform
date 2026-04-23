import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const sqlWriteContract: GatewayNodeContract = {
  componentType: 'Gateway.SqlWrite',
  nodeType: 'sql-write',
  displayNameKey: 'SQL 写入',
  category: 'gateway-database',
  icon: 'DatabaseZap',
  color: '#f59e0b',
  description: '将指定的数据写入到关系型数据库的特定表中',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'data', label: '数据', dataType: 'array' }],
    outputs: [{ id: 'result', label: '写入结果', dataType: 'object' }],
  },
};
