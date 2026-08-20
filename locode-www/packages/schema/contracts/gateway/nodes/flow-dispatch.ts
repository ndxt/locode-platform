import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { enumOption, enumProp, propEntry, textProp, typedValueSetter } from '../props';

export const flowDispatchProps: ContractProps = [
  propEntry(
    'optType',
    enumProp(
      'rollbackNode | reclaimNode | resetNode | addPreNode',
      [
        enumOption('rollbackNode', '回退到上一步'),
        enumOption('reclaimNode', '回收未启动节点'),
        enumOption('resetNode', '从指定处重新运行'),
        enumOption('addPreNode', '添加前置节点'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'flowInstId',
    textProp('流程实例ID（addPreNode必填）', {
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
      dependsOn: { field: 'optType', value: 'addPreNode' },
      resetOnHidden: 'default',
    }),
  ),

  propEntry(
    'nodeInstId',
    textProp('节点实例ID（rollbackNode/reclaimNode/resetNode/addPreNode必填）', {
      required: true,
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
    }),
  ),

  propEntry(
    'closeNodeType',
    enumProp(
      '关闭节点类型（resetNode可选，默认A）',
      [
        enumOption('A', '自动'),
        enumOption('N', '不关闭其他节点'),
        enumOption('O', '关闭其他所有节点'),
      ],
      {
        default: 'A',
        setter: 'enum',
        dependsOn: { field: 'optType', value: 'resetNode' },
        resetOnHidden: 'default',
      },
    ),
  ),
  propEntry(
    'nodeCode',
    textProp('加签节点代码（addPreNode必填）', {
      dependsOn: { field: 'optType', value: 'addPreNode' },
    }),
  ),
  propEntry(
    'userCode',
    textProp('用户代码（resetNode指定操作人员 / addPreNode节点处理人必填）', {
      dependsOn: { field: 'optType', op: 'in', values: ['resetNode', 'addPreNode'] },
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
    }),
  ),
  propEntry(
    'unitCode',
    textProp('加签节点处理机构（addPreNode可选）', {
      dependsOn: { field: 'optType', value: 'addPreNode' },
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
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
