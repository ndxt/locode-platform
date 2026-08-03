import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { enumOption, enumProp, propEntry, textProp, typedValueSetter } from '../props';

export const flowViewProps: ContractProps = [
  propEntry(
    'flowInstId',
    textProp('流程实例 ID（必填，租户由运行上下文校验）', {
      setter: typedValueSetter({ valueKinds: ['constant', 'template', 'variable'] }),
    }),
  ),
  propEntry(
    'viewType',
    enumProp(
      '查看类型：节点时序列表或流程状态图',
      [enumOption('nodeList', '节点时序列表'), enumOption('flowGraph', '流程状态图')],
      { default: 'nodeList', setter: 'enum' },
    ),
  ),
];

export const flowViewContract: GatewayNodeContract = {
  componentType: 'Gateway.FlowView',
  nodeType: 'view-flow',
  displayNameKey: '流程查看',
  category: 'gateway-workflow',
  icon: 'Eye',
  color: '#6366f1',
  description: '按当前租户查看流程实例的节点时序列表或流程状态图',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: flowViewProps,
  ports: {
    inputs: [{ id: 'flowId', label: '流程实例 ID', dataType: 'string' }],
    outputs: [{ id: 'view', label: '流程视图', dataType: 'object' }],
  },
};
