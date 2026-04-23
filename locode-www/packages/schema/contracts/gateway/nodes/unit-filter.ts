import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const unitFilterProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'filterType',
    description: '查询方式：express | properties | roleFormula ,表达式、关键字、属性过滤',
    kind: 'enum',
    values: ['express', 'properties', 'roleFormula'],
  },
  {
    key: 'unitFilter',
    description: '机构过滤表达式，支持模板变量 queryType = express',
    kind: 'expression',
  },
  {
    key: 'propertyFilter',
    description: '机构属性过滤，支持模板变量 queryType = properties',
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
  {
    key: 'includeSubUnits',
    description: 'true | false 是否包含子机构',
    kind: 'boolean',
    default: false,
  },
  {
    key: 'includeUsers',
    description: 'true | false 是否包含用户列表',
    kind: 'boolean',
    default: false,
  },
  {
    key: 'asTree',
    description: 'true | false 是否返回树形结构',
    kind: 'boolean',
    default: false,
  },
]);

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
