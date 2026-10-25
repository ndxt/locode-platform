import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  booleanProp,
  enumOption,
  enumProp,
  mapTableProp,
  numberProp,
  propEntry,
  textProp,
  typedValueSetter,
  variableProp,
} from '../props';

export const sqlWriteProps: ContractProps = [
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
    'data',
    variableProp('数据集', {
      setter: typedValueSetter({ valueKinds: ['variable', 'template', 'variable-template'] }),
    }),
  ),
  propEntry(
    'fieldMap',
    mapTableProp(
      '必填非空映射：目标元数据字段 → 当前输入行公式；同名也须显式映射，公式不加=前缀',
      '目标字段 propertyName（或 columnName）',
      '当前行公式（如 updatedAt）',
      { required: true, default: undefined },
    ),
  ),
  propEntry('batchSize', numberProp('整体提交时的 JDBC batch 大小，默认 1000，范围 1-10000')),
  propEntry(
    'transactionMode',
    enumProp(
      '可选事务边界；省略时由 saveAsWhole 推导',
      [enumOption('flow', '流程事务'), enumOption('batch', '批次事务')],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'errorPolicy',
    enumProp(
      '可选批次错误策略；flow 事务不允许 continue',
      [enumOption('stop', '失败停止'), enumOption('continue', '失败批次回滚并继续')],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'writeType',
    enumProp(
      'insert | merge | update',
      [
        enumOption('insert', '插入(insert)'),
        enumOption('merge', '合并(merge)'),
        enumOption('update', '更新(update)'),
        enumOption('insertIgnore', '插入忽略(insert ignore)'),
      ],
      { default: 'insert', setter: 'enum' },
    ),
  ),
  propEntry(
    'saveAsWhole',
    booleanProp('true | false , 整体提交，还是逐条提交', { default: false }),
  ),
  propEntry(
    'resultTag',
    textProp('写入结果标记项， saveAsWhole = false 有效', {
      default: '__rmdb_writer_result',
      dependsOn: { field: 'saveAsWhole', op: 'falsy' },
    }),
  ),
  propEntry(
    'resultMsgTag',
    textProp('写入结果信息标记项，一般错误时会添加， saveAsWhole = false 有效', {
      default: '__rmdb_writer_result_msg',
      dependsOn: { field: 'saveAsWhole', op: 'falsy' },
    }),
  ),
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
