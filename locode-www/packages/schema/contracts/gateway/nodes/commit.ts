import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, enumProp, enumOption, stringListProp } from '../props';

export const commitProps: ContractProps = [
  propEntry(
    'optType',
    enumProp(
      'commit ｜ rollback',
      [enumOption('commit', '提交事务'), enumOption('rollback', '会滚事务')],
      { default: 'commit', setter: 'enum' },
    ),
  ),
  propEntry(
    'databaseType',
    enumProp('all ｜ list', [enumOption('all', 'all'), enumOption('list', 'list')], {
      setter: 'enum',
    }),
  ),
  propEntry('databaseCodes', {
    ...stringListProp('{ databaseType = list //可以是多个数据库 代码 }', {
      setter: {
        type: 'commandEnum',
        commandId: 'locode.database.listBoundResourceOptions',
        multiSelect: true,
        separator: ',',
      },
    }),
    dependsOn: { field: 'databaseType', value: 'list' },
    resetOnHidden: 'default',
  }),
];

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
