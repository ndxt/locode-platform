import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  propEntry,
  textProp,
  booleanProp,
  enumProp,
  enumOption,
  expressionStringProp,
  typedValueProp,
} from '../props';

export const unitFilterProps: ContractProps = [
  propEntry(
    'filterType',
    enumProp(
      '查询方式：express | properties | roleFormula ,表达式、关键字、属性过滤',
      [
        enumOption('express', 'express'),
        enumOption('properties', 'properties'),
        enumOption('roleFormula', 'roleFormula'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'unitFilter',
    expressionStringProp('机构过滤表达式，支持模板变量 queryType = express', ''),
  ),
  propEntry(
    'propertyFilter',
    typedValueProp('机构属性过滤，支持模板变量 queryType = properties', {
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
  propEntry('includeSubUnits', booleanProp('true | false 是否包含子机构', { default: false })),
  propEntry('includeUsers', booleanProp('true | false 是否包含用户列表', { default: false })),
  propEntry('asTree', booleanProp('true | false 是否返回树形结构', { default: false })),
];

export const unitFilterContract: GatewayNodeContract = {
  componentType: 'Gateway.UnitFilter',
  nodeType: 'unit-filter',
  displayNameKey: '单位筛选',
  category: 'gateway-system',
  icon: 'Filter',
  color: '#64748b',
  description: '按单位筛选',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: unitFilterProps,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'units', label: '单位列表', dataType: 'array' }],
  },
};
