import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  propEntry,
  textProp,
  booleanProp,
  enumProp,
  enumOption,
  typedValueProp,
  numberProp,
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
      default: '',
      required: true,
      setter: {
        type: 'commandEnum',
        commandId: 'locode.database.listBoundResourceOptions',
      },
    }),
  ),
  propEntry('querySql', {
    type: 'string',
    default: '',
    required: true,
    description: '查询 SQL 文本',
    setter: {
      type: 'textarea',
      placeholder: 'select * from table1 where id = :id',
    },
  }),
  propEntry(
    'isAppendRequestParams',
    booleanProp('是否将 HTTP 请求参数追加到查询条件，默认false', { default: false }),
  ),
  propEntry(
    'queryParams',
    typedValueProp('查询参数 MAP，支持 pageNo 和 pageSize 分页参数', {
      valueKinds: [
        'constant',
        'template',
        'variable',
        'json-string',
        'json-string-template',
        'list-as-map',
      ],
      defaultValue: {
        __type__: 'list-as-map',
        value: [],
      },
      columns: [{ key: 'key', label: '请求参数名', prop: textProp('请求参数名', { default: '' }) }],
    }),
  ),
  propEntry(
    'extraFilters',
    typedValueProp('额外过滤条件 MAP', {
      valueKinds: [
        'constant',
        'template',
        'variable',
        'json-string',
        'json-string-template',
        'list-as-map',
      ],
      defaultValue: {
        __type__: 'list-as-map',
        value: [],
      },
      columns: [{ key: 'key', label: '过滤参数名', prop: textProp('过滤参数名', { default: '' }) }],
    }),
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
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'offlineFileFormat',
    enumProp('离线文件格式：csv|json|excel，默认csv', gatewayOfflineFileFormatOptions, {
      default: 'csv',
      setter: 'enum',
      dependsOn: { field: 'offlineFile', value: true },
      resetOnHidden: 'default',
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
      resetOnHidden: 'default',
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
        valueKinds: ['constant', 'template', 'variable'],
      }),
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
      resetOnHidden: 'default',
    }),
  ),
];

export const sqlQueryContract: GatewayNodeContract = {
  componentType: 'Gateway.SqlQuery',
  nodeType: 'sql-query',
  displayNameKey: 'SQL 查询',
  category: 'gateway-database',
  icon: 'Database',
  color: '#f59e0b',
  description: '执行 SQL 查询语句',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: sqlQueryProps,
  ports: {
    inputs: [{ id: 'params', label: '查询参数', dataType: 'object' }],
    outputs: [{ id: 'rows', label: '结果集', dataType: 'array' }],
  },
};
