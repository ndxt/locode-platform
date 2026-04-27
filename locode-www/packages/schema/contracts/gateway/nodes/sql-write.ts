import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {booleanProp, enumOption, enumProp, mapTableProp, propEntry, textProp, variableProp,} from '../props';

export const sqlWriteProps: ContractProps = [
  propEntry(
    'databaseId',
    textProp('数据库资源ID', {
      default: '',
      required: true,
      setter: {
        type: 'commandEnum',
        commandId: 'locode.database.listBoundResourceOptions',
      },
    }),
  ),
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
    'writeType',
    enumProp(
      'insert | merge | update',
      [
        enumOption('insert', 'insert'),
        enumOption('merge', 'merge'),
        enumOption('update', 'update'),
      ],
      { default: 'insert', setter: 'enum' },
    ),
  ),
  propEntry(
    'saveAsWhole',
    booleanProp('true | false , 整体提交，还是逐条提交', { default: false }),
  ),
  propEntry('resultTag', textProp('写入结果标记项， saveAsWhole = false 有效', {
    default: '',
    dependsOn: { field: 'saveAsWhole', op: 'falsy' },
  })),
  propEntry(
    'resultMsgTag',
    textProp('写入结果信息标记项，一般错误时会添加， saveAsWhole = false 有效', {
      default: '',
      dependsOn: { field: 'saveAsWhole', op: 'falsy' },
    }),
  ),
  propEntry('data', variableProp('数据集')),
  propEntry('fieldMap', mapTableProp('字段映射', '数据库中的字段', '表达式')),
];

export const sqlWriteContract: GatewayNodeContract = {
  componentType: 'Gateway.SqlWrite',
  nodeType: 'sql-write',
  displayNameKey: 'SQL 写入',
  category: 'gateway-database',
  icon: 'DatabaseZap',
  color: '#f59e0b',
  description: '将指定的数据写入到关系型数据库的特定表中',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: sqlWriteProps,
  ports: {
    inputs: [{ id: 'data', label: '数据', dataType: 'array' }],
    outputs: [{ id: 'result', label: '写入结果', dataType: 'object' }],
  },
};
