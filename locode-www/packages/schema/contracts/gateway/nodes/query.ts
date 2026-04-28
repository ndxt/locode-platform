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
  typedValueProp,
  typedValueSetter,
} from '../props';

const gatewayQueryTypeOptions = [enumOption('get', 'Get'), enumOption('list', 'List')];

export const queryProps: ContractProps = [
  propEntry(
    'tableId',
    textProp('元数据表ID, 必填', {
      default: '',
      required: true,
      setter: {
        type: 'commandEnum',
        commandId: 'locode.database.listMetadataTableOptions',
      },
    }),
  ),
  propEntry(
    'queryType',
    enumProp('查询类别：get|list，默认get', gatewayQueryTypeOptions, {
      default: 'get',
      setter: 'enum',
    }),
  ),
  propEntry(
    'withChildrenDeep',
    numberProp('级联查询深度，仅 queryType=get 时有效，默认1', {
      default: 1,
      dependsOn: { field: 'queryType', value: 'get' },
    }),
  ),
  propEntry(
    'queryParams',
    typedValueProp(
      '这个是过滤条件；key为带查询语义后缀的字段名，value或者template为对应的过滤参数',
      {
        valueKinds: [
          'constant',
          'template',
          'variable',
          'json-string',
          'json-string-template',
          'list-as-map',
        ],
        defaultValue: {
          __type__: 'variable',
          value: '',
        },
        columns: [
          {
            key: 'key',
            label: '字段名(语义后缀)',
            prop: textProp('字段名(语义后缀)', { default: '' }),
          },
        ],
      },
    ),
  ),
  propEntry(
    'isAppendRequestParams',
    booleanProp('是否将 HTTP 请求参数追加到查询条件，默认false', { default: false }),
  ),
  propEntry(
    'pageNo',
    numberProp('页码，默认1', {
      default: 1,
      dependsOn: { field: 'queryType', value: 'list' },
      setter: typedValueSetter({
        valueKinds: ['constant', 'template', 'variable'],
      }),
    }),
  ),
  propEntry(
    'pageSize',
    numberProp('每页数量，默认20', {
      default: 20,
      dependsOn: { field: 'queryType', value: 'list' },
      setter: typedValueSetter({
        valueKinds: ['constant', 'template', 'variable'],
      }),
    }),
  ),
  propEntry(
    'isReturnPageInfo',
    booleanProp('是否返回分页数据，仅 queryType=list 时有效，默认false', {
      default: true,
      dependsOn: { field: 'queryType', value: 'list' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry('desensitize', booleanProp('结果是否脱敏处理，默认false', { default: false })),
  propEntry(
    'mapTableHorizontalExample',
    mapTableProp('mapTable 水平布局示例，回写为 key/value 对象 MAP', '参数名', '参数值'),
  ),
  propEntry(
    'mapTableTableExample',
    mapTableProp('mapTable 表格布局示例，回写为 key/value 对象 MAP', '参数名', '参数值', {
      setter: {
        type: 'mapTable',
        mapTableLayout: 'table',
      },
    }),
  ),
];

export const queryContract: GatewayNodeContract = {
  componentType: 'Gateway.Query',
  nodeType: 'query',
  displayNameKey: '元数据查询',
  category: 'gateway-database',
  icon: 'Search',
  color: '#f59e0b',
  description: '根据元数据对象查询，支持单个对象查询和列表查询',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: queryProps,
  ports: {
    inputs: [{ id: 'params', label: '查询参数', dataType: 'object' }],
    outputs: [{ id: 'result', label: '查询结果', dataType: 'any' }],
  },
};
