import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const loopEndProps: ContractProps = gatewayCallParamsProps([]);

export const loopEndContract: GatewayNodeContract = {
  componentType: 'Gateway.LoopEnd',
  nodeType: 'loop-end',
  displayNameKey: '结束循环',
  category: 'gateway-flow',
  icon: 'Square',
  color: '#0f766e',
  description: '结束当前循环体并输出汇总结果',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: loopEndProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'any' }],
  },
};
