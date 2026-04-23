import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const interLineProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'data',
    description: '数据集名.变量名',
    kind: 'variable',
  },
  {
    key: 'groupBy',
    description: 'fieldName，fieldName2，fieldName3',
    kind: 'stringList',
  },
  {
    key: 'sortBy',
    description: 'fieldName，fieldName2，fieldName3',
    kind: 'stringList',
  },
  {
    key: 'calcFields',
    description: 'calcFields 列表',
    kind: 'objectList',
    columns: [
      {
        key: 'targetField',
        label: 'targetField',
        description: 'fieldName',
      },
      {
        key: 'expression',
        label: 'expression',
        description: '计算表达式',
        kind: 'expression',
      },
    ],
    rowTemplate: {
      targetField: '',
      expression: '',
    },
  },
]);

export const interLineContract: GatewayNodeContract = {
  componentType: 'Gateway.InterLine',
  nodeType: 'inter-line',
  displayNameKey: '跨行计算',
  category: 'gateway-data-proc',
  icon: 'Rows',
  color: '#a855f7',
  description: '类似 Oracle lag/lead 函数，在同一分组中按排序进行跨行操作',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: interLineProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
  },
};
