import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, enumProp, enumOption, typedValueProp } from '../props';

export const flowRuntimeProps: ContractProps = [
  propEntry(
    'setType',
    enumProp('byFlow | byNode', [enumOption('byFlow', 'byFlow'), enumOption('byNode', 'byNode')], {
      setter: 'enum',
    }),
  ),
  propEntry(
    'flowInstId',
    textProp('流程实例ID（setType=byFlow必填）', {
      default: '',
      required: true,
      dependsOn: { field: 'setType', value: 'byFlow' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'nodeInstId',
    textProp('节点实例ID（setType=byNode必填）', {
      default: '',
      required: true,
      dependsOn: { field: 'setType', value: 'byNode' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'flowVariable',
    typedValueProp('流程变量，value为空则删除对应变量', {
      valueKinds: [
        'constant',
        'template',
        'variable',
        'json-string',
        'json-string-template',
        'list-as-map',
      ],
      defaultValue: { __type__: 'list-as-map', value: [] },
      columns: [
        { key: 'key', label: 'key', prop: textProp('变量名', { default: '' }) },
        { key: 'value', label: 'value', prop: textProp('变量值或数组', { default: '' }) },
      ],
    }),
  ),
  propEntry(
    'flowTeam',
    typedValueProp('流程角色人员，value为空则删除对应角色', {
      valueKinds: [
        'constant',
        'template',
        'variable',
        'json-string',
        'json-string-template',
        'list-as-map',
      ],
      defaultValue: { __type__: 'list-as-map', value: [] },
      columns: [
        { key: 'key', label: 'key', prop: textProp('角色代码', { default: '' }) },
        { key: 'value', label: 'value', prop: textProp('人员代码或数组', { default: '' }) },
      ],
    }),
  ),
  propEntry(
    'flowOrganize',
    typedValueProp('流程机构角色，value为空则删除对应机构角色', {
      valueKinds: [
        'constant',
        'template',
        'variable',
        'json-string',
        'json-string-template',
        'list-as-map',
      ],
      defaultValue: { __type__: 'list-as-map', value: [] },
      columns: [
        { key: 'key', label: 'key', prop: textProp('机构角色', { default: '' }) },
        { key: 'value', label: 'value', prop: textProp('机构代码或数组', { default: '' }) },
      ],
    }),
  ),
];

export const flowRuntimeContract: GatewayNodeContract = {
  componentType: 'Gateway.FlowRuntime',
  nodeType: 'flow-runtime',
  displayNameKey: '流程运行时',
  category: 'gateway-workflow',
  icon: 'Play',
  color: '#10b981',
  description: '流程运行时操作',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: flowRuntimeProps,
  ports: {
    inputs: [{ id: 'flowId', label: '流程 ID', dataType: 'string' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
