import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const markShadeContract: GatewayNodeContract = {
  componentType: 'Gateway.MarkShade',
  nodeType: 'mark-shade',
  displayNameKey: '标记 shading',
  category: 'gateway-file',
  icon: 'Highlighter',
  color: '#f59e0b',
  description: '标记数据区域',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
  },
};
