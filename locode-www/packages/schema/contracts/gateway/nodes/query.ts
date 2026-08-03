import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  booleanProp,
  enumOption,
  enumProp,
  mapTableProp,
  numberProp,
  propEntry,
  stringListProp,
  textProp,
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
    'relations',
    stringListProp(
      'queryType=get 时按精确关系路径加载子表，例如 items、items.details；与 withChildrenDeep 互斥，空数组仅查询根对象',
      {
        default: [],
        dependsOn: { field: 'queryType', value: 'get' },
      },
    ),
  ),
  propEntry(
    'queryParams',
    mapTableProp(
      'queryType=list 时是元数据过滤参数，过滤 key 使用元数据 propertyName 加后台过滤后缀/预处理，例如 `(like)userName_lk`、`status_eq`；列表查询需要显式配置 queryParams，不要开启追加请求参数。queryType=get 生成详情接口时通常不配置 queryParams，而是开启追加请求参数，前台直接传真实主键 propertyName，例如 `userCode`，不要为了通用而改成 `id`，也不要写 `userCode_eq`。排序使用独立 sort/order 配置，可信固定 SQL 片段可用 `orderBy`。分页使用独立 pageNo/pageSize 配置，不要放在 queryParams。value/template 使用后台变量模板语法，例如 `${__request_params.userName}`。不要使用 `_like` 或 `{{ ... }}`。',
      '字段名/过滤键',
      '参数表达式',
    ),
  ),
  propEntry(
    'isAppendRequestParams',
    booleanProp(
      '是否将 HTTP 请求参数追加到查询条件。列表查询保持 false 并显式配置 queryParams；单条详情 get 推荐 true 并省略 queryParams',
      { default: false },
    ),
  ),
  propEntry(
    'sort',
    textProp(
      "列表排序字段，使用元数据 propertyName，例如 addTime、userName；除非明确固定排序，建议模板 `=if(__request_params.sort == null || __request_params.sort == '', 'addTime', __request_params.sort)`",
      {
        default: '',
        dependsOn: { field: 'queryType', value: 'list' },
        setter: typedValueSetter({ valueKinds: ['constant', 'template', 'variable'] }),
      },
    ),
  ),
  propEntry(
    'order',
    textProp(
      "列表排序方向，使用 asc 或 desc；除非明确固定排序，建议模板 `=if(__request_params.order == null || __request_params.order == '', 'desc', __request_params.order)`",
      {
        default: '',
        dependsOn: { field: 'queryType', value: 'list' },
        setter: typedValueSetter({ valueKinds: ['constant', 'template', 'variable'] }),
      },
    ),
  ),
  propEntry(
    'pageNo',
    numberProp('列表分页页码，可绑定 `${__request_params.pageNo}`；为空时使用后台默认1', {
      default: 1,
      dependsOn: { field: 'queryType', value: 'list' },
      setter: typedValueSetter({ valueKinds: ['constant', 'template', 'variable'] }),
    }),
  ),
  propEntry(
    'pageSize',
    numberProp('列表分页每页数量，可绑定 `${__request_params.pageSize}`；为空时使用后台默认20', {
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
