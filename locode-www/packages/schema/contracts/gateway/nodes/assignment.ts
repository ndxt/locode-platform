import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { enumOption, enumProp, propEntry, rightValueProp, typedValueSetter } from '../props';

const assignTypeOptions = [
  enumOption('assign', '直接赋值'),
  enumOption('append', '追加记录'),
  enumOption('merge', '合并属性'),
  enumOption('property', '属性赋值'),
  enumOption('delete', '删除属性'),
];

export const assignmentProps: ContractProps = [
  propEntry('targetData', {
    ...rightValueProp('目标数据集，指向需要添加派生字段的数据集'),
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
    default: '',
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
    default: '',
    required: true,
    description: '根据描述语言生成新的数据集',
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
  description: '给一个已存在的数据集进行赋值',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: assignmentProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'any' }],
  },
};
