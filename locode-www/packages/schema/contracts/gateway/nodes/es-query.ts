import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  propEntry,
  textProp,
  numberProp,
  booleanProp,
  enumProp,
  enumOption,
  expressionStringProp,
  typedValueProp,
} from '../props';

export const esQueryProps: ContractProps = [
  propEntry('databaseId', textProp('ES 数据库资源ID', { default: '' })),
  propEntry('index', textProp('查询的索引名', { default: '' })),
  propEntry('queryWord', textProp('查询关键字', { default: '' })),
  propEntry('minimumShouldMath', textProp('最小匹配数量', { default: '' })),
  propEntry('highlightColor', textProp('高亮颜色', { default: '' })),
  propEntry(
    'filterMap',
    typedValueProp('这个是过滤条件', {
      valueKinds: [
        'constant',
        'template',
        'variable',
        'json-string',
        'json-string-template',
        'list-as-map',
      ],
      defaultValue: { __type__: 'list-as-map', value: [] },
      columns: [
        { key: 'key', label: 'key', prop: textProp('请求参数名', { default: '' }) },
        {
          key: 'template',
          label: 'template',
          prop: expressionStringProp('字符串模版，或者表达式（=开头），优先级高于下面的value', ''),
        },
        { key: 'value', label: 'value', prop: textProp('参数值常量', { default: '' }) },
      ],
    }),
  ),
  propEntry(
    'queryFields',
    typedValueProp('查询返回的字段列表', {
      valueKinds: [
        'constant',
        'template',
        'variable',
        'json-string',
        'json-string-template',
        'list-as-map',
      ],
      defaultValue: { __type__: 'list-as-map', value: [] },
      columns: [
        { key: 'key', label: 'key', prop: textProp('字段名', { default: '' }) },
        {
          key: 'value',
          label: 'value',
          prop: booleanProp('true|false 是否高亮显示', { default: false }),
        },
      ],
    }),
  ),
  propEntry(
    'sortFields',
    typedValueProp('排序字段', {
      valueKinds: [
        'constant',
        'template',
        'variable',
        'json-string',
        'json-string-template',
        'list-as-map',
      ],
      defaultValue: { __type__: 'list-as-map', value: [] },
      columns: [
        { key: 'key', label: 'key', prop: textProp('字段', { default: '' }) },
        {
          key: 'value',
          label: 'value',
          prop: enumProp('ASC|DESC', [enumOption('ASC', 'ASC'), enumOption('DESC', 'DESC')], {
            setter: 'enum',
          }),
        },
      ],
    }),
  ),
  propEntry('pageNo', numberProp('1 页码', { default: 1 })),
  propEntry('pageSize', textProp('20 每页数量', { default: '' })),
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
