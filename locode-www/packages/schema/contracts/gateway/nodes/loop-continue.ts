import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {enumOption, enumProp, propEntry, readOnlyMirrorProp, textProp} from '../props';

export const loopContinueProps: ContractProps = [
   propEntry('endType',
     enumProp(
     '进入下一个循环',
       [enumOption('continue', 'continue')],
       { default: 'continue', setter: 'enum' },
   )),
];

export const loopContinueContract: GatewayNodeContract = {
  componentType: 'Gateway.LoopContinue',
  kind: 'loop-continue',
  nodeType: 'jump-cycle',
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
