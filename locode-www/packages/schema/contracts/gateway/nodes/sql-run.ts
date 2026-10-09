import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { booleanProp, mapTableProp, propEntry, textProp } from '../props';

export const sqlRunProps: ContractProps = [
  propEntry(
    'databaseId',
    textProp('数据库ID', {
      required: true,
      setter: {
        type: 'commandEnum',
        commandId: 'locode.database.listBoundResourceOptions',
      },
    }),
  ),
  propEntry('runSql', {
    type: 'string',
    default: '',
    required: true,
    description: '执行单条 SQL 或一次存储过程调用；多条 SQL 请拆分为多个 sql-run 节点',
    setter: {
      type: 'code',
      language: 'sql',
      placeholder: 'update demo set name = :name where id = :id',
    },
  }),
  propEntry('isBatch', booleanProp('是否批量执行', { default: false })),
  propEntry(
    'isAppendRequestParams',
    booleanProp('是否添加请求参数，isBatch = false时有效', {
      default: false,
      dependsOn: { field: 'isBatch', op: 'falsy' },
    }),
  ),
  propEntry('runParamTypes', {
    type: 'object',
    default: {},
    description:
      '静态 SQL 命名参数类型，仅支持 CLOB 类型，例如 {formJson: "CLOB"}；值须为字符串或 null，空字符串按 NULL 绑定。类型不能来自变量或表达式；参数须在实际 SQL 中出现。重复参数分别绑定，未声明参数保持默认行为。',
    allowExpression: false,
    setter: { type: 'code', language: 'json' },
  }),
  propEntry(
    'runParams',
    mapTableProp(
      'SQL 执行参数 Map；非批量模式下 key 是 SQL 参数名，value 可绑定请求体或请求参数表达式。批量数组执行仍可手写 JSON，但不是默认编辑形态。',
      '参数名',
      '参数值',
      {
        default: {},
        setter: {
          valueKinds: ['variable', 'template', 'constant'],
        },
      },
    ),
  ),
];

export const sqlRunContract: GatewayNodeContract = {
  componentType: 'Gateway.SqlRun',
  nodeType: 'sql-run',
  displayNameKey: 'SQL 执行',
  category: 'gateway-database',
  icon: 'Play',
  color: '#f59e0b',
  description:
    '执行 SQL，返回 {affectedRows, sql, parameters}；sql 为实际 JDBC SQL，parameters 为按占位符顺序绑定的参数数组。批量执行时 affectedRows 为合计，sql 和 parameters 为逐次执行的对应数组。错误走平台异常通道。',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: sqlRunProps,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [
      { id: 'result', label: '执行结果（affectedRows / sql / parameters）', dataType: 'object' },
    ],
  },
};
