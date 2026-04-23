import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const sqliteOutProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'data',
    description: '数据源，支持单表或多表数据',
  },
  {
    key: 'dataModel',
    description: '数据模型类型，single(默认) - 列表作为表, multiTables - 多表模式',
    kind: 'number',
    default: 0,
  },
  {
    key: 'tableName',
    description: '表名，单表模式时必填',
    required: true,
  },
  {
    key: 'primaryKey',
    description: '表主键，支持逗号分隔的复合主键，默认id，单表模式时有效',
  },
  {
    key: 'primaryKeyMap',
    description: '主键字段名，多表模式',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: '表名',
      },
      {
        key: 'value',
        label: 'value',
        description: '主键名，支持逗号分隔的复合主键',
      },
    ],
  },
  {
    key: 'defaultPrimaryKey',
    description: "默认主键字段名，multiTables 模式下使用，默认为 'id'",
  },
  {
    key: 'fileName',
    description: '导出的数据库文件名，支持动态模板',
  },
]);

export const sqliteOutContract: GatewayNodeContract = {
  componentType: 'Gateway.SqliteOut',
  nodeType: 'sqlite-out',
  displayNameKey: 'SQLite 输出',
  category: 'gateway-file',
  icon: 'Database',
  color: '#ef4444',
  description: '输出到 SQLite',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: sqliteOutProps,
  ports: {
    inputs: [{ id: 'data', label: '数据', dataType: 'array' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
