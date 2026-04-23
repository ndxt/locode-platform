import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const esQueryProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'databaseId',
    description: 'ES 数据库资源ID',
  },
  {
    key: 'index',
    description: '查询的索引名',
  },
  {
    key: 'queryWord',
    description: '查询关键字',
  },
  {
    key: 'minimumShouldMath',
    description: '最小匹配数量',
    kind: 'number',
    default: 0,
  },
  {
    key: 'highlightColor',
    description: '高亮颜色',
  },
  {
    key: 'filterMap',
    description: '这个是过滤条件',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: '请求参数名',
      },
      {
        key: 'template',
        label: 'template',
        description: '字符串模版，或者表达式（=开头），优先级高于下面的value',
        kind: 'expression',
      },
      {
        key: 'value',
        label: 'value',
        description: '参数值常量',
      },
    ],
  },
  {
    key: 'queryFields',
    description: '查询返回的字段列表',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: '字段名',
      },
      {
        key: 'value',
        label: 'value',
        description: 'true|false 是否高亮显示',
      },
    ],
  },
  {
    key: 'sortFields',
    description: '排序字段',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: '字段',
      },
      {
        key: 'value',
        label: 'value',
        description: 'ASC|DESC',
      },
    ],
  },
  {
    key: 'pageNo',
    description: '1 页码',
    kind: 'number',
    default: 1,
  },
  {
    key: 'pageSize',
    description: '20 每页数量',
    kind: 'number',
    default: 20,
  },
]);

export const esQueryContract: GatewayNodeContract = {
  componentType: 'Gateway.EsQuery',
  nodeType: 'es-query',
  displayNameKey: 'ES 查询',
  category: 'gateway-data',
  icon: 'Database',
  color: '#10b981',
  description: '执行 Elasticsearch 查询',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: esQueryProps,
  ports: {
    inputs: [{ id: 'params', label: '查询参数', dataType: 'object' }],
    outputs: [{ id: 'result', label: '查询结果', dataType: 'array' }],
  },
};
