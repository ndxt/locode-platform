import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, numberProp, enumProp, enumOption, variableProp } from '../props';

const gatewayUpdateTypeOptions = [
  enumOption('new', 'Create'),
  enumOption('update', 'Update'),
  enumOption('delete', 'Delete'),
  enumOption('merge', 'Merge'),
  enumOption('softDelete', 'Soft Delete'),
  enumOption('updateWithVersion', 'Update With Version'),
];

export const updateProps: ContractProps = [
  propEntry(
    'tableId',
    textProp('元数据表ID', {
      default: '',
      required: true,
      setter: {
        type: 'commandEnum',
        commandId: 'locode.database.listMetadataTableOptions',
      },
    }),
  ),
  propEntry(
    'updateType',
    enumProp('修改类别', gatewayUpdateTypeOptions, {
      default: 'update',
      setter: 'enum',
    }),
  ),
  propEntry('withChildrenDeep', numberProp('级联查询深度', { default: 0 })),
  propEntry('data', {
    ...variableProp('待更新的数据集'),
    required: true,
  }),
];

export const updateContract: GatewayNodeContract = {
  componentType: 'Gateway.Update',
  nodeType: 'update',
  displayNameKey: '元数据更新',
  category: 'gateway-database',
  icon: 'PenLine',
  color: '#f59e0b',
  description: '根据元数据中的表结构自动更新数据库，支持级联更新',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: updateProps,
  ports: {
    inputs: [{ id: 'data', label: '数据', dataType: 'object' }],
    outputs: [{ id: 'result', label: '更新结果', dataType: 'object' }],
  },
};
