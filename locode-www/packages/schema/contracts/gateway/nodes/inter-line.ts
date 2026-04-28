import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {
  expressionStringProp,
  objectListProp,
  propEntry,
  stringListProp,
  textProp,
  typedValueSetter,
  variableProp,
} from '../props';

export const interLineProps: ContractProps = [
  propEntry('data', variableProp('数据集名.变量名', {
    setter: typedValueSetter({  valueKinds: ['variable', 'template'],  }),
  }),),
  propEntry('groupBy', stringListProp('fieldName，fieldName2，fieldName3')),
  propEntry('sortBy', stringListProp('fieldName，fieldName2，fieldName3')),
  propEntry(
    'calcFields',
    objectListProp(
      'calcFields 列表',
      [
        { key: 'targetField', label: 'targetField', prop: textProp('fieldName', { default: '' }) },
        { key: 'expression', label: 'expression', prop: expressionStringProp('计算表达式') },
      ],
      { targetField: '', expression: '' },
    ),
  ),
];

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
