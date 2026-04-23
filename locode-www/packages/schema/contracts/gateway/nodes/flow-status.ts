import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const flowStatusProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'optType',
    description:
      'stopFlow | suspendFlow | activateFlow | deleteFlow | suspendNode | activateNode | updateNodeState',
    kind: 'enum',
    values: [
      'stopFlow',
      'suspendFlow',
      'activateFlow',
      'deleteFlow',
      'suspendNode',
      'activateNode',
      'updateNodeState',
    ],
  },
  {
    key: 'flowInstId',
    description: '流程实例ID（stopFlow/suspendFlow/activateFlow/deleteFlow必填）',
    required: true,
  },
  {
    key: 'adminDesc',
    description: '管理原因说明（stopFlow/suspendFlow/activateFlow可选）',
  },
  {
    key: 'nodeInstId',
    description: '节点实例ID（suspendNode/activateNode/updateNodeState必填）',
    required: true,
  },
  {
    key: 'newState',
    description: '节点状态（updateNodeState必填）',
    required: true,
  },
  {
    key: 'managerUser',
    description: '用户代码（deleteFlow可选，默认当前用户）',
  },
]);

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
