import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, expressionStringProp, typedValueProp } from '../props';

export const userFilterProps: ContractProps = [
  propEntry(
    'filterType',
    expressionStringProp(
      '过滤类型：properties(按属性查询) | express(表达式过滤) | roleFormula（内置权限表达式）',
      '',
    ),
  ),
  propEntry(
    'userFilter',
    expressionStringProp('用户过滤表达式，支持模板变量 queryType = express', ''),
  ),
  propEntry(
    'propertyFilter',
    typedValueProp('用户属性过滤，支持模板变量 queryType = properties', {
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
        {
          key: 'key',
          label: 'key',
          prop: textProp('属性名 支持 _lk ，_in 等后缀，默认 _eq', { default: '' }),
        },
        {
          key: 'template',
          label: 'template',
          prop: expressionStringProp('字符串模版，或者表达式（=开头），优先级高于下面的value', ''),
        },
        { key: 'value', label: 'value', prop: textProp('数值常量', { default: '' }) },
      ],
    }),
  ),
  propEntry('formulaCode', textProp('// 角色公式ID， queryType = roleFormula', { default: '' })),
  propEntry(
    'calcParams',
    typedValueProp('参数列表，支持模板变量 queryType = roleFormula | express', {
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
        { key: 'key', label: 'key', prop: textProp('参数名', { default: '' }) },
        {
          key: 'template',
          label: 'template',
          prop: expressionStringProp('字符串模版，或者表达式（=开头），优先级高于下面的value', ''),
        },
        { key: 'value', label: 'value', prop: textProp('数值常量', { default: '' }) },
      ],
    }),
  ),
];

export const userFilterContract: GatewayNodeContract = {
  componentType: 'Gateway.UserFilter',
  nodeType: 'user-filter',
  displayNameKey: '用户筛选',
  category: 'gateway-system',
  icon: 'Filter',
  color: '#64748b',
  description: '按用户筛选',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: userFilterProps,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'users', label: '用户列表', dataType: 'array' }],
  },
};
