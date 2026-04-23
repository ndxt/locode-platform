import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp } from '../props';

export const loopContinueProps: ContractProps = [
  propEntry('columnName', textProp('兼容示例字段，循环节点ID', { default: '' })),
];

export const loopContinueContract: GatewayNodeContract = {
  componentType: 'Gateway.LoopContinue',
  nodeType: 'loop-continue',
  displayNameKey: '继续循环',
  category: 'gateway-flow',
  icon: 'SkipForward',
  color: '#0f766e',
  description: '跳过当前剩余步骤，直接进入下一次循环',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: loopContinueProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'any' }],
  },
};
