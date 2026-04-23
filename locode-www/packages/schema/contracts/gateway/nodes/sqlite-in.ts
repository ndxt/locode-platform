import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const sqliteInProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'file',
    description: 'SQLite 数据库文件',
  },
  {
    key: 'readType',
    description:
      '读取类型: singleTable(单表)、sql(SQL查询)、multiTables(多表)、allTables(所有表,默认)',
  },
  {
    key: 'tableName',
    description: '表名，readType=singleTable 时使用',
  },
  {
    key: 'querySQL',
    description: '查询SQL，readType=sql 时使用',
  },
  {
    key: 'tableNames',
    description: '表名列表(逗号分隔)，readType=multiTables 时使用',
    kind: 'number',
    default: 0,
  },
]);

export const sqliteInContract: GatewayNodeContract = {
  componentType: 'Gateway.SqliteIn',
  nodeType: 'sqlite-in',
  displayNameKey: 'SQLite 输入',
  category: 'gateway-file',
  icon: 'Database',
  color: '#22c55e',
  description: '从 SQLite 读取',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: sqliteInProps,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'data', label: '数据', dataType: 'array' }],
  },
};
