import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { enumOption, enumProp, propEntry, textProp, typedValueSetter } from '../props';

export const flowStatusProps: ContractProps = [
  propEntry(
    'optType',
    enumProp(
      'stopFlow | suspendFlow | activateFlow | deleteFlow | suspendNode | activateNode | updateNodeState',
      [
        enumOption('stopFlow', '关闭流程'),
        enumOption('suspendFlow', '暂停流程'),
        enumOption('activateFlow', '激活流程'),
        enumOption('deleteFlow', '删除流程'),
        enumOption('suspendNode', '暂停节点'),
        enumOption('activateNode', '激活节点'),
        enumOption('updateNodeState', '更新节点状态'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'flowInstId',
    textProp('流程实例ID（stopFlow/suspendFlow/activateFlow/deleteFlow必填）', {
      dependsOn: {
        field: 'optType',
        op: 'in',
        values: ['stopFlow', 'suspendFlow', 'activateFlow', 'deleteFlow'],
      },
    }),
  ),
  propEntry(
    'nodeInstId',
    textProp('节点实例ID（suspendNode/activateNode/updateNodeState必填）', {
      dependsOn: {
        field: 'optType',
        op: 'in',
        values: ['suspendNode', 'activateNode', 'updateNodeState'],
      },
    }),
  ),
  propEntry(
    'newState',
    enumProp(
      '节点状态 N-正常运行中 B-已回退 C-已完成 F-被强制结束 W-等待子流程返回 P-暂停 S-等待前置节点 T-等待消息触发',
      [
        enumOption('N', '正常运行中'),
        enumOption('B', '已回退'),
        enumOption('C', '已完成'),
        enumOption('F', '被强制结束'),
        enumOption('W', '等待子流程返回'),
        enumOption('P', '暂停'),
        enumOption('S', '等待前置节点'),
        enumOption('T', '等待消息触发'),
      ],
      {
        default: 'N',
        setter: 'enum',
        dependsOn: { field: 'optType', value: 'updateNodeState' },
      },
    ),
  ),
  propEntry(
    'adminDesc',
    textProp('管理原因说明', {
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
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
  description: '管理流程实例状态（停止/暂停/激活/删除）与节点状态（暂停/激活/强制修改）',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: flowStatusProps,
  ports: {
    inputs: [{ id: 'flowId', label: '流程 ID', dataType: 'string' }],
    outputs: [{ id: 'status', label: '状态', dataType: 'object' }],
  },
};
