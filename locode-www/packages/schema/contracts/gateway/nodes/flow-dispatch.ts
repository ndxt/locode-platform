import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, enumProp, enumOption } from '../props';

export const flowDispatchProps: ContractProps = [
  propEntry(
    'optType',
    enumProp(
      'rollbackNode | reclaimNode | resetNode | addPreNode',
      [
        enumOption('rollbackNode', 'rollbackNode'),
        enumOption('reclaimNode', 'reclaimNode'),
        enumOption('resetNode', 'resetNode'),
        enumOption('addPreNode', 'addPreNode'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'nodeInstId',
    textProp('节点实例ID（rollbackNode/reclaimNode/resetNode/addPreNode必填）', {
      default: '',
      required: true,
    }),
  ),
  propEntry(
    'managerUser',
    textProp('用户代码（reclaimNode可选，默认当前用户）', {
      default: '',
      dependsOn: { field: 'optType', value: 'reclaimNode' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'closeNodeType',
    textProp('关闭节点类型（resetNode可选，默认A）', {
      default: '',
      dependsOn: { field: 'optType', value: 'resetNode' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'userCode',
    textProp('用户代码（resetNode指定操作人员 / addPreNode节点处理人必填）', {
      default: '',
      required: true,
      dependsOn: { field: 'optType', op: 'in', values: ['resetNode', 'addPreNode'] },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'flowInstId',
    textProp('流程实例ID（addPreNode必填）', {
      default: '',
      required: true,
      dependsOn: { field: 'optType', value: 'addPreNode' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'nodeCode',
    textProp('加签节点代码（addPreNode必填）', {
      default: '',
      required: true,
      dependsOn: { field: 'optType', value: 'addPreNode' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'createUser',
    textProp('创建人代码（addPreNode可选，默认当前用户）', {
      default: '',
      dependsOn: { field: 'optType', value: 'addPreNode' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'unitCode',
    textProp('加签节点处理机构（addPreNode可选）', {
      default: '',
      dependsOn: { field: 'optType', value: 'addPreNode' },
      resetOnHidden: 'default',
    }),
  ),
];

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
