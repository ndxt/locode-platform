import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  propEntry,
  textProp,
  numberProp,
  enumProp,
  enumOption,
  expressionStringProp,
} from '../props';

const gatewayCycleTypeOptions = [
  enumOption('forEach', 'For Each'),
  enumOption('range', 'Range'),
  enumOption('traverseTree', 'Traverse Tree'),
];

const gatewayTraverseTypeOptions = [
  enumOption('depthFirst', 'Depth First'),
  enumOption('breadthFirst', 'Breadth First'),
];

export const loopStartProps: ContractProps = [
  propEntry(
    'cycleType',
    enumProp('循环方式：forEach|range|traverseTree，默认forEach', gatewayCycleTypeOptions, {
      default: 'forEach',
      setter: 'enum',
    }),
  ),
  propEntry('loopObject', {
    ...expressionStringProp('forEach/traverseTree 的遍历对象，通常为数据集引用'),
    dependsOn: { field: 'cycleType', op: 'in', values: ['forEach', 'traverseTree'] },
    resetOnHidden: 'default',
  }),
  propEntry('source', {
    ...expressionStringProp('兼容旧字段，等同 loopObject'),
    dependsOn: { field: 'cycleType', op: 'in', values: ['forEach', 'traverseTree'] },
    resetOnHidden: 'default',
  }),
  propEntry(
    'rangeBegin',
    numberProp('range 起始值，默认0', {
      default: 0,
      dependsOn: { field: 'cycleType', value: 'range' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'rangeEnd',
    numberProp('range 结束值（不包含），默认0', {
      default: 0,
      dependsOn: { field: 'cycleType', value: 'range' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'rangeStep',
    numberProp('range 步长，默认1', {
      default: 1,
      dependsOn: { field: 'cycleType', value: 'range' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'traverseType',
    enumProp(
      'traverseTree 遍历方式：depthFirst|breadthFirst，默认depthFirst',
      gatewayTraverseTypeOptions,
      {
        default: 'depthFirst',
        setter: 'enum',
        dependsOn: { field: 'cycleType', value: 'traverseTree' },
        resetOnHidden: 'default',
      },
    ),
  ),
  propEntry(
    'childrenField',
    textProp('traverseTree 子节点字段名，默认children', {
      default: 'children',
      dependsOn: { field: 'cycleType', value: 'traverseTree' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry('maxLoopTimes', numberProp('最大循环次数，默认10000', { default: 10000 })),
];

export const loopStartContract: GatewayNodeContract = {
  componentType: 'Gateway.LoopStart',
  nodeType: 'loop-start',
  displayNameKey: '开始循环',
  category: 'gateway-flow',
  icon: 'Play',
  color: '#14b8a6',
  description: '开始遍历数组或集合，并把当前项送入循环体',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: loopStartProps,
  ports: {
    inputs: [{ id: 'items', label: '数据集', dataType: 'array' }],
    outputs: [{ id: 'item', label: '当前项', dataType: 'any' }],
  },
};
