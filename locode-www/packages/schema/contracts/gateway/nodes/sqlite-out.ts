import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  enumOption,
  enumProp,
  mapTableProp,
  propEntry,
  textProp,
  typedValueSetter,
  variableProp,
} from '../props';

export const sqliteOutProps: ContractProps = [
  propEntry(
    'data',
    variableProp('数据源，支持单表或多表数据', {
      setter: typedValueSetter({ valueKinds: ['variable', 'template', 'variable-template'] }),
    }),
  ),
  propEntry(
    'dataModel',
    enumProp(
      '数据模型类型，single(默认) - 列表作为表, multiTables - 多表模式',
      [enumOption('single', '单表'), enumOption('multiTables', '多表')],
      { default: 'single', setter: 'enum' },
    ),
  ),
  propEntry(
    'tableName',
    textProp('表名，单表模式时必填', {
      dependsOn: { field: 'dataModel', value: 'single' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'primaryKey',
    textProp('表主键，支持逗号分隔的复合主键，默认id，单表模式时有效', {
      default: 'id',
      dependsOn: { field: 'dataModel', value: 'single' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry('primaryKeyMap', {
    ...mapTableProp('主键字段名，多表模式', '表名', '主键名'),
    dependsOn: { field: 'dataModel', value: 'multiTables' },
    resetOnHidden: 'default',
  }),
  propEntry(
    'defaultPrimaryKey',
    textProp("默认主键字段名，multiTables 模式下使用，默认为 'id'", {
      default: 'id',
      dependsOn: { field: 'dataModel', value: 'multiTables' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'fileName',
    textProp('导出的数据库文件名，支持动态模板', {
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
    }),
  ),
];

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
