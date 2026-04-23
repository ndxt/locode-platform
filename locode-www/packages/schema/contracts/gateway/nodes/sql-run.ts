import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, booleanProp } from '../props';

export const sqlRunProps: ContractProps = [
  propEntry(
    'databaseId',
    textProp('数据库ID', {
      default: '',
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
    description: '执行 SQL 或存储过程调用',
    setter: {
      type: 'textarea',
      placeholder: 'update demo set name = :name where id = :id',
    },
  }),
  propEntry('isBatch', booleanProp('是否批量执行', { default: false })),
  propEntry(
    'isAppendRequestParams',
    booleanProp('是否将 HTTP 请求参数追加到参数对象', { default: false }),
  ),
  propEntry('runParams', {
    type: 'any',
    default: {},
    description: 'SQL 参数对象；批量模式时可填写数组',
    setter: {
      type: 'json',
    },
  }),
];

export const sqlRunContract: GatewayNodeContract = {
  componentType: 'Gateway.SqlRun',
  nodeType: 'sql-run',
  displayNameKey: 'SQL 执行',
  category: 'gateway-database',
  icon: 'Play',
  color: '#f59e0b',
  description: '执行 update、insert、delete 或存储过程调用',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: sqlRunProps,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'result', label: '执行结果', dataType: 'object' }],
  },
};
