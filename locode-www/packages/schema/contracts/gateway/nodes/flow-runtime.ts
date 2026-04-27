import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {enumOption, enumProp, mapTableProp, propEntry, textProp} from '../props';

export const flowRuntimeProps: ContractProps = [
  propEntry(
    'setType',
    enumProp('byFlow | byNode',
      [enumOption('byFlow', 'byFlow'), enumOption('byNode', 'byNode')], {
      setter: 'enum',
    }),
  ),
  propEntry(
    'flowInstId',
    textProp('流程实例ID（setType=byFlow必填）', {
      dependsOn: { field: 'setType', value: 'byFlow' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'nodeInstId',
    textProp('节点实例ID（setType=byNode必填）', {
      dependsOn: { field: 'setType', value: 'byNode' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry('flowVariable', mapTableProp(
    '流程变量，value为空则删除对应变量', '变量名', '变量值')),
  propEntry('flowTeam', mapTableProp(
    '流程角色人员，value为空则删除对应角色', '角色代码', '人员代码')),
  propEntry('flowOrganize', mapTableProp(
    '流程机构角色，value为空则删除对应机构角色', '机构角色', '机构代码')),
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
