import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  enumOption,
  enumProp,
  expressionStringProp,
  numberProp,
  propEntry,
  textProp,
  typedValueSetter,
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
    ...expressionStringProp(
      'forEach/traverseTree 的遍历对象；每轮当前值写入本循环节点 ID 的数据集',
    ),
    dependsOn: { field: 'cycleType', op: 'in', values: ['forEach', 'traverseTree'] },
    resetOnHidden: 'default',
  }),
  propEntry(
    'rangeBegin',
    numberProp('range 起始整数；支持常量、模板或变量，默认0', {
      default: 0,
      setter: typedValueSetter({ valueKinds: ['constant', 'template', 'variable'] }),
      dependsOn: { field: 'cycleType', value: 'range' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'rangeEnd',
    numberProp('range 结束整数（不包含）；支持常量、模板或变量，默认0', {
      default: 0,
      setter: typedValueSetter({ valueKinds: ['constant', 'template', 'variable'] }),
      dependsOn: { field: 'cycleType', value: 'range' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'rangeStep',
    numberProp('range 整数步长；支持常量、模板或变量，默认1', {
      default: 1,
      setter: typedValueSetter({ valueKinds: ['constant', 'template', 'variable'] }),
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
  description: '开始循环，每轮当前值写入本节点 ID 的数据集；由引擎自动迭代',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: loopStartProps,
  ports: {
    inputs: [{ id: 'items', label: '数据集', dataType: 'any' }],
    outputs: [{ id: 'item', label: '当前项', dataType: 'any' }],
  },
};
