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
} from '../props';

const gatewayOfflineFileFormatOptions = [
  enumOption('csv', 'CSV'),
  enumOption('json', 'JSON'),
  enumOption('excel', 'Excel'),
];

export const sqlQueryProps: ContractProps = [
  propEntry(
    'databaseId',
    textProp('数据库ID, 必填', {
      required: true,
      setter: {
        type: 'commandEnum',
        commandId: 'locode.database.listBoundResourceOptions',
      },
    }),
  ),
  propEntry('querySql', {
    type: 'string',
    required: true,
    description:
      '查询 SQL 文本。条件表达式和片段源参数来自配置的 queryParams；默认不追加请求参数。预处理使用不同 SQL 别名，如 [userName:(like)userNameLike| ... :userNameLike]，保留源 key userName；已规范化的 LIKE 模式不要重复预处理。不要直接写 __request_params / __request_body。',
    setter: {
      type: 'code',
      language: 'sql',
      placeholder:
        'select * from users u where 1=1 [userName:(like)userNameLike| and u.user_name like :userNameLike]',
    },
  }),
  propEntry(
    'isAppendRequestParams',
    booleanProp(
      '是否将 HTTP 请求参数整体追加到 SQL 参数 Map，默认false；建议显式配置 queryParams',
      {
        default: false,
      },
    ),
  ),
  propEntry(
    'queryParams',
    mapTableProp(
      'SQL 查询参数 Map。key 包含条件/片段源参数和直接绑定参数，例如 userName/status/pageNo/pageSize；value/template 可从 __request_params 映射。预处理别名 userNameLike 由翻译生成，不再配置同名值，避免最终合并冲突。仅配置别名会使读取源 key 的条件失效。分页 SQL 当前需显式提供 pageNo/pageSize。',
      '参数名',
      '参数表达式',
    ),
  ),
  propEntry(
    'extraFilters',
    mapTableProp(
      '额外过滤条件 MAP，仅用于替换 SQL 中的 {condition}；不同于参数驱动 SQL 的权限锚点 {table alias}。',
      '过滤参数与条件',
      '过滤语句',
    ),
  ),
  propEntry(
    'firstRowAsObject',
    booleanProp('是否将第一行作为对象返回，默认false', { default: false }),
  ),
  propEntry(
    'offlineFile',
    booleanProp('是否输出离线文件，默认false', {
      default: false,
      dependsOn: { field: 'firstRowAsObject', op: 'falsy' },
    }),
  ),
  propEntry(
    'offlineFileFormat',
    enumProp('离线文件格式：csv|json|excel，默认csv', gatewayOfflineFileFormatOptions, {
      default: 'csv',
      setter: 'enum',
      dependsOn: { field: 'offlineFile', value: true },
    }),
  ),
  propEntry(
    'isPaging',
    booleanProp('是否按分页查询，默认false', {
      default: false,
      dependsOn: {
        all: [
          { field: 'firstRowAsObject', op: 'falsy' },
          { field: 'offlineFile', op: 'falsy' },
        ],
      },
    }),
  ),
  propEntry(
    'pageNo',
    numberProp('页码，默认1', {
      default: 1,
      dependsOn: {
        all: [
          { field: 'firstRowAsObject', op: 'falsy' },
          { field: 'offlineFile', op: 'falsy' },
          { field: 'isPaging', value: true },
        ],
      },
      setter: typedValueSetter({
        valueKinds: ['constant', 'template'],
      }),
      description:
        '页码，默认1；当前 SQL query 后台分页读取最终参数 Map，生成配置时也要写 queryParams.pageNo',
    }),
  ),
  propEntry(
    'pageSize',
    numberProp('每页数量，默认20', {
      default: 20,
      dependsOn: {
        all: [
          { field: 'firstRowAsObject', op: 'falsy' },
          { field: 'offlineFile', op: 'falsy' },
          { field: 'isPaging', value: true },
        ],
      },
      setter: typedValueSetter({
        valueKinds: ['constant', 'template', 'variable'],
      }),
      description:
        '每页数量，默认20；当前 SQL query 后台分页读取最终参数 Map，生成配置时也要写 queryParams.pageSize',
    }),
  ),
  propEntry(
    'isReturnPageInfo',
    booleanProp('是否返回分页数据，仅分页查询时有效，默认false', {
      default: false,
      dependsOn: {
        all: [
          { field: 'firstRowAsObject', op: 'falsy' },
          { field: 'offlineFile', op: 'falsy' },
          { field: 'isPaging', value: true },
        ],
      },
    }),
  ),
  propEntry(
    'fetchSize',
    numberProp('JDBC ResultSet fetch size，可选；不配置时使用驱动默认值', {
      dependsOn: {
        all: [
          { field: 'firstRowAsObject', op: 'falsy' },
          { field: 'offlineFile', op: 'falsy' },
        ],
      },
    }),
  ),
  propEntry(
    'limit',
    numberProp('单次节点允许读取的最大行数，可选；超过时按既有截断/限额语义处理', {
      dependsOn: { field: 'firstRowAsObject', op: 'falsy' },
    }),
  ),
  propEntry(
    'timeoutSeconds',
    numberProp('JDBC 查询超时时间（秒），可选；与 API deadline 取较小值'),
  ),
];

export const sqlQueryContract: GatewayNodeContract = {
  componentType: 'Gateway.SqlQuery',
  nodeType: 'sql-query',
  displayNameKey: 'SQL 查询',
  category: 'gateway-database',
  icon: 'Database',
  color: '#f59e0b',
  description:
    '执行 SQL 查询；默认数组结果直接保存到当前节点 ID 的数据集，typed variable 的 value 使用节点 ID（如 node_sql），不要追加 .rows；rows 只是连线输出端口，不是结果属性。firstRowAsObject 为对象，分页信息模式为 {objList,pageDesc}，离线模式为文件数据',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: sqlQueryProps,
  ports: {
    inputs: [{ id: 'params', label: '查询参数', dataType: 'object' }],
    outputs: [{ id: 'rows', label: '结果集', dataType: 'any' }],
  },
};
