import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {enumOption, enumProp, propEntry, textProp} from '../props';

export const loopBreakProps: ContractProps = [
  propEntry('endType',
    enumProp(
      '跳出循环',
      [enumOption('break', 'break')],
      { default: 'break', setter: 'enum' },
    )),
];

export const loopBreakContract: GatewayNodeContract = {
  componentType: 'Gateway.LoopBreak',
  kind: 'loop-break',
  nodeType: 'jump-cycle',
  displayNameKey: '跳出循环',
  category: 'gateway-flow',
  icon: 'LogOut',
  color: '#0f766e',
  description: '提前结束循环并跳到循环外继续执行',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: loopBreakProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'any' }],
  },
};
