import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const chartImageContract: GatewayNodeContract = {
  componentType: 'Gateway.ChartImage',
  nodeType: 'chart-image',
  displayNameKey: '图表图片',
  category: 'gateway-file',
  icon: 'Image',
  color: '#3b82f6',
  description: '生成图表图片',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'data', label: '数据', dataType: 'array' }],
    outputs: [{ id: 'image', label: '图片', dataType: 'any' }],
  },
};
