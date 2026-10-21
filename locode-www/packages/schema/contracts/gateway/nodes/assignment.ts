import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {enumOption, enumProp, propEntry, leftValueProp, typedValueSetter} from '../props';

const assignTypeOptions = [
  enumOption('assign', '直接赋值'),
  enumOption('append', '追加记录'),
  enumOption('merge', '合并属性'),
  enumOption('property', '属性赋值'),
  enumOption('delete', '删除属性'),
];

export const assignmentProps: ContractProps = [
  propEntry('targetData', {
    ...leftValueProp('生成时指向此前已存在的其他数据集或其属性，禁止使用当前 assignment 节点自身 ID'),
    required: true,
  }),
  propEntry(
    'assignType',
    enumProp(
      '赋值方式：assign | append | merge | property | delete，默认assign',
      assignTypeOptions,
      {
        default: 'assign',
        setter: 'enum',
        resetOnHidden: 'default',
      },
    ),
  ),
  propEntry('property', {
    type: 'string',
    setter: {
      type: 'text',
    },
    dependsOn: {
      any: [
        { field: 'assignType', value: 'append' },
        { field: 'assignType', value: 'property' },
        { field: 'assignType', value: 'delete' },
      ],
    },
  }),
  propEntry('data', {
    type: 'any',
    required: true,
    description: '要赋给已有目标的值；新数据集用 define-data 组装，不进行自赋值',
    setter: typedValueSetter({
      valueKinds: ['constant', 'template', 'variable'],
    }),
    dependsOn: { not: { field: 'assignType', value: 'delete' } },
  }),
];

export const assignmentContract: GatewayNodeContract = {
  componentType: 'Gateway.Assignment',
  nodeType: 'assignment',
  displayNameKey: '数据赋值',
  category: 'gateway-data-proc',
  icon: 'Equal',
  color: '#a855f7',
  description: '向指定目标赋值；生成时只使用已有的其他数据集或属性，不对当前节点自身赋值',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: assignmentProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'any' }],
  },
};
