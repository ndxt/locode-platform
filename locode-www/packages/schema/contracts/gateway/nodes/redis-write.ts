import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, enumProp, enumOption, typedValueProp } from '../props';

export const redisWriteProps: ContractProps = [
  propEntry('databaseId', textProp('REDIS 数据库资源ID', { default: '' })),
  propEntry('key', textProp('数据的key', { default: '' })),
  propEntry('expireTime', textProp('数据有效期', { default: '' })),
  propEntry(
    'expireTimeUnit',
    enumProp(
      '数据有效期单位，可选值：秒（S） | 分钟（M） | 小时（H） | 天（D） | 用不过期（N）',
      [
        enumOption('S', '秒'),
        enumOption('M', '分钟'),
        enumOption('H', '小时'),
        enumOption('D', '天'),
        enumOption('N', '用不过期'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'data',
    typedValueProp('主键关键字名 optType = insert | update | merge 时有效', {
      defaultValue: { __type__: 'template', value: '' },
    }),
  ),
];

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
