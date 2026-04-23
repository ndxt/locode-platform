import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const commitProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'optType',
    description: 'commit ｜ rollback',
  },
  {
    key: 'databaseType',
    description: 'all ｜ list',
  },
  {
    key: 'databaseCodes',
    description: '{ databaseType = list //可以是多个数据库 代码 }',
    kind: 'number',
    default: 0,
  },
]);

export const commitContract: GatewayNodeContract = {
  componentType: 'Gateway.Commit',
  nodeType: 'commit',
  displayNameKey: '事务提交',
  category: 'gateway-database',
  icon: 'CheckCircle',
  color: '#f59e0b',
  description: '手动事务操作，支持提交或回滚数据库操作',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: commitProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'any' }],
  },
};
