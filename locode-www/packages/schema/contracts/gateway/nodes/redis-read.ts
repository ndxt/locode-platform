import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {propEntry, textProp} from '../props';

export const redisReadProps: ContractProps = [
  propEntry(
    'databaseId',
    textProp('REDIS 数据库资源ID', {
      default: '',
      required: true,
      setter: {
        type: 'commandEnum',
        commandId: 'locode.database.listBoundResourceOptions',
      },
    }),
  ),
  propEntry('key', textProp('数据的key', { default: '', required: true })),
];

export const redisReadContract: GatewayNodeContract = {
  componentType: 'Gateway.RedisRead',
  nodeType: 'redis-read',
  displayNameKey: 'Redis 读取',
  category: 'gateway-data',
  icon: 'Database',
  color: '#f97316',
  description: '从 Redis 读取数据',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: redisReadProps,
  ports: {
    inputs: [{ id: 'key', label: '键', dataType: 'string' }],
    outputs: [{ id: 'value', label: '值', dataType: 'any' }],
  },
};
