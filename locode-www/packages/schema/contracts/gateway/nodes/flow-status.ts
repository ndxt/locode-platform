import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, enumProp, enumOption } from '../props';

export const flowStatusProps: ContractProps = [
  propEntry(
    'optType',
    enumProp(
      'stopFlow | suspendFlow | activateFlow | deleteFlow | suspendNode | activateNode | updateNodeState',
      [
        enumOption('stopFlow', 'stopFlow'),
        enumOption('suspendFlow', 'suspendFlow'),
        enumOption('activateFlow', 'activateFlow'),
        enumOption('deleteFlow', 'deleteFlow'),
        enumOption('suspendNode', 'suspendNode'),
        enumOption('activateNode', 'activateNode'),
        enumOption('updateNodeState', 'updateNodeState'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'flowInstId',
    textProp('流程实例ID（stopFlow/suspendFlow/activateFlow/deleteFlow必填）', {
      default: '',
      required: true,
      dependsOn: {
        field: 'optType',
        op: 'in',
        values: ['stopFlow', 'suspendFlow', 'activateFlow', 'deleteFlow'],
      },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'adminDesc',
    textProp('管理原因说明（stopFlow/suspendFlow/activateFlow可选）', {
      default: '',
      dependsOn: {
        field: 'optType',
        op: 'in',
        values: ['stopFlow', 'suspendFlow', 'activateFlow'],
      },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'nodeInstId',
    textProp('节点实例ID（suspendNode/activateNode/updateNodeState必填）', {
      default: '',
      required: true,
      dependsOn: {
        field: 'optType',
        op: 'in',
        values: ['suspendNode', 'activateNode', 'updateNodeState'],
      },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'newState',
    textProp('节点状态（updateNodeState必填）', {
      default: '',
      required: true,
      dependsOn: { field: 'optType', value: 'updateNodeState' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'managerUser',
    textProp('用户代码（deleteFlow可选，默认当前用户）', {
      default: '',
      dependsOn: { field: 'optType', value: 'deleteFlow' },
      resetOnHidden: 'default',
    }),
  ),
];

export const flowStatusContract: GatewayNodeContract = {
  componentType: 'Gateway.FlowStatus',
  nodeType: 'flow-status',
  displayNameKey: '流程状态',
  category: 'gateway-workflow',
  icon: 'Activity',
  color: '#f59e0b',
  description: '获取流程状态',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: flowStatusProps,
  ports: {
    inputs: [{ id: 'flowId', label: '流程 ID', dataType: 'string' }],
    outputs: [{ id: 'status', label: '状态', dataType: 'object' }],
  },
};
