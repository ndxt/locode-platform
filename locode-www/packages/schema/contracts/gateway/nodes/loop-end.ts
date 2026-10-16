import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const loopEndProps: ContractProps = [];

export const loopEndContract: GatewayNodeContract = {
  componentType: 'Gateway.LoopEnd',
  nodeType: 'finish-cycle',
  displayNameKey: '结束循环',
  category: 'gateway-flow',
  icon: 'Square',
  color: '#0f766e',
  description: '标记循环体边界；循环完成后沿出口继续，不创建数据集或自动汇总',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: loopEndProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'any' }],
  },
};
