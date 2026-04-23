import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const flowDispatchProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'optType',
    description: 'rollbackNode | reclaimNode | resetNode | addPreNode',
    kind: 'enum',
    values: ['rollbackNode', 'reclaimNode', 'resetNode', 'addPreNode'],
  },
  {
    key: 'nodeInstId',
    description: '节点实例ID（rollbackNode/reclaimNode/resetNode/addPreNode必填）',
    required: true,
  },
  {
    key: 'managerUser',
    description: '用户代码（reclaimNode可选，默认当前用户）',
  },
  {
    key: 'closeNodeType',
    description: '关闭节点类型（resetNode可选，默认A）',
  },
  {
    key: 'userCode',
    description: '用户代码（resetNode指定操作人员 / addPreNode节点处理人必填）',
    required: true,
  },
  {
    key: 'flowInstId',
    description: '流程实例ID（addPreNode必填）',
    required: true,
  },
  {
    key: 'nodeCode',
    description: '加签节点代码（addPreNode必填）',
    required: true,
  },
  {
    key: 'createUser',
    description: '创建人代码（addPreNode可选，默认当前用户）',
  },
  {
    key: 'unitCode',
    description: '加签节点处理机构（addPreNode可选）',
  },
]);

export const flowDispatchContract: GatewayNodeContract = {
  componentType: 'Gateway.FlowDispatch',
  nodeType: 'flow-dispatch',
  displayNameKey: '流程分发',
  category: 'gateway-workflow',
  icon: 'Share2',
  color: '#8b5cf6',
  description: '流程分发',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: flowDispatchProps,
  ports: {
    inputs: [{ id: 'flowId', label: '流程 ID', dataType: 'string' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
