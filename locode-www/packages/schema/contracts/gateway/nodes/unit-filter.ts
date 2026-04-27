import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {booleanProp, enumOption, enumProp, expressionStringProp, mapTableProp, propEntry, textProp,} from '../props';

export const unitFilterProps: ContractProps = [
  propEntry(
    'filterType',
    enumProp(
      '查询方式：express | properties | roleFormula',
      [
        enumOption('express', '表达式过滤'),
        enumOption('properties', '属性过滤'),
        enumOption('roleFormula', '角色公式'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry('unitFilter', {
    ...expressionStringProp('机构过滤表达式，支持模板变量'),
    dependsOn: { field: 'filterType', value: 'express' },
    resetOnHidden: 'default',
  }),
  propEntry('propertyFilter', {
    ...mapTableProp('机构属性过滤', '属性名(支持_lk,_in等后缀)', '过滤值'),
    dependsOn: { field: 'filterType', value: 'properties' },
    resetOnHidden: 'default',
  }),
  propEntry('formulaCode', {
    ...textProp('角色公式ID', { default: '' }),
    dependsOn: { field: 'filterType', value: 'roleFormula' },
    resetOnHidden: 'default',
  }),
  propEntry('calcParams', {
    ...mapTableProp('参数列表，支持模板变量', '参数名', '参数值'),
    dependsOn: { field: 'filterType', op: 'in', values: ['roleFormula', 'express'] },
    resetOnHidden: 'default',
  }),
  propEntry('includeSubUnits', booleanProp('是否包含子机构', { default: false })),
  propEntry('includeUsers', booleanProp('是否包含用户列表', { default: false })),
  propEntry('asTree', booleanProp('是否返回树形结构', { default: false })),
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
