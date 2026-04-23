import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const redisWriteProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'databaseId',
    description: 'REDIS 数据库资源ID',
  },
  {
    key: 'key',
    description: '数据的key',
  },
  {
    key: 'expireTime',
    description: '数据有效期',
  },
  {
    key: 'expireTimeUnit',
    description:
      '数据有效期单位，可选值：秒（S） | 分钟（M） | 小时（H） | 天（D） | 用不过期（N）',
    kind: 'number',
    default: 0,
  },
  {
    key: 'data',
    description: '主键关键字名 optType = insert | update | merge 时有效',
    kind: 'typedValue',
  },
]);

export const redisWriteContract: GatewayNodeContract = {
  componentType: 'Gateway.RedisWrite',
  nodeType: 'redis-write',
  displayNameKey: 'Redis 写入',
  category: 'gateway-data',
  icon: 'Database',
  color: '#f97316',
  description: '写入数据到 Redis',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: redisWriteProps,
  ports: {
    inputs: [{ id: 'data', label: '数据', dataType: 'object' }],
    outputs: [{ id: 'result', label: '写入结果', dataType: 'object' }],
  },
};
