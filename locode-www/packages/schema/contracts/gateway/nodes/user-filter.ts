import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {enumOption, enumProp, expressionStringProp, mapTableProp, propEntry, textProp,} from '../props';

export const userFilterProps: ContractProps = [
  propEntry(
    'filterType',
    enumProp(
      '过滤类型',
      [
        enumOption('properties', '属性过滤'),
        enumOption('express', '表达式过滤'),
        enumOption('roleFormula', '角色公式'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry('userFilter', {
    ...expressionStringProp('用户过滤表达式，支持模板变量'),
    dependsOn: { field: 'filterType', value: 'express' },
    resetOnHidden: 'default',
  }),
  propEntry('propertyFilter', {
    ...mapTableProp('用户属性过滤', '属性名(支持_lk,_in等后缀)', '过滤值'),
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
