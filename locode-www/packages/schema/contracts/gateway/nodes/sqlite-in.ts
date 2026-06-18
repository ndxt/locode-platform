import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  enumOption,
  enumProp,
  fileProp,
  propEntry,
  stringListProp,
  textProp,
  typedValueSetter,
} from '../props';

export const sqliteInProps: ContractProps = [
  propEntry(
    'file',
    fileProp('SQLite 数据库文件', {
      required: true,
      setter: typedValueSetter({ valueKinds: ['fileId', 'filePath', 'variable'] }),
    }),
  ),
  propEntry(
    'readType',
    enumProp(
      '读取类型: singleTable(单表)、sql(SQL查询)、multiTables(多表)、allTables(所有表,默认)',
      [
        enumOption('singleTable', '单表'),
        enumOption('sql', 'SQL查询'),
        enumOption('multiTables', '多表'),
        enumOption('allTables', '所有表'),
      ],
      { default: 'allTables', setter: 'enum' },
    ),
  ),
  propEntry(
    'tableName',
    textProp('表名，readType=singleTable 时使用', {
      setter: typedValueSetter({ valueKinds: ['constant', 'template'] }),
      dependsOn: { field: 'readType', value: 'singleTable' },
    }),
  ),
  propEntry(
    'querySQL',
    textProp('查询SQL，readType=sql 时使用', {
      setter: { type: 'code', language: 'sql' },
      dependsOn: { field: 'readType', value: 'sql' },
    }),
  ),
  propEntry('tableNames', {
    ...stringListProp('表名列表(逗号分隔)，readType=multiTables 时使用'),
    dependsOn: { field: 'readType', value: 'multiTables' },
    resetOnHidden: 'default',
  }),
];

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
