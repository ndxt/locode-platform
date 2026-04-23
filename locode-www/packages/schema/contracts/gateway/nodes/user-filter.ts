import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const userFilterProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'filterType',
    description:
      '过滤类型：properties(按属性查询) | express(表达式过滤) | roleFormula（内置权限表达式）',
    kind: 'expression',
  },
  {
    key: 'userFilter',
    description: '用户过滤表达式，支持模板变量 queryType = express',
    kind: 'expression',
  },
  {
    key: 'propertyFilter',
    description: '用户属性过滤，支持模板变量 queryType = properties',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: '属性名 支持 _lk ，_in 等后缀，默认 _eq',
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
        description: '数值常量',
      },
    ],
  },
  {
    key: 'formulaCode',
    description: '// 角色公式ID， queryType = roleFormula',
  },
  {
    key: 'calcParams',
    description: '参数列表，支持模板变量 queryType = roleFormula | express',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: '参数名',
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
        description: '数值常量',
      },
    ],
  },
]);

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
