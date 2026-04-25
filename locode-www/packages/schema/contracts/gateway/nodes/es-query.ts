import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  propEntry,
  textProp,
  numberProp,
  colorProp,
  typedValueSetter,
  COLOR_CONSTANTS,
  mapTableProp,
} from '../props';

export const esQueryProps: ContractProps = [
  propEntry('databaseId', textProp('ES 数据库资源ID', {
      required: true,
      setter: {
        type: 'commandEnum',
        commandId: 'locode.database.listBoundResourceOptions',
      },
    }),
  ),
  propEntry('index', textProp('查询的索引名', {
    required: true,
    setter: typedValueSetter({
      valueKinds: ['constant', 'template'],
    }),
  })),
  propEntry('queryWord', textProp('查询关键字', {
    required: true,
    setter: typedValueSetter({
      valueKinds: ['constant', 'template'],
    }),
  })),
  propEntry('minimumShouldMath', numberProp('最小匹配度', { default: 0.7 })),
  propEntry('highlightColor', colorProp('高亮颜色', { default: COLOR_CONSTANTS.YELLOW })),
  propEntry(
    'filterMap',
    mapTableProp('这个是过滤条件； key为带查询语义后缀的字段名，value或者template为对应的过滤参数',
      '字段名(语义后缀)', '过滤参数')
  ),
  propEntry(
    'queryFields',
    mapTableProp('查询返回的字段列表； key为返回的字段名，value为true|false 是否高亮显示',
      '字段名', '是否高亮')
  ),
  propEntry(
    'sortFields',
    mapTableProp('排序字段； key为排序的字段名，value为ASC|DESC 排序方式',
      '字段名', '排序方式')
  ),
  propEntry('pageNo', numberProp('1 页码', {
      default: 1,
      setter: typedValueSetter({
        valueKinds: ['constant', 'template'],
      }),
    }),
  ),
  propEntry('pageSize', textProp('20 每页数量', {
      default: 20,
      setter: typedValueSetter({
        valueKinds: ['constant', 'template'],
      }),
    }),
  ),
];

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
