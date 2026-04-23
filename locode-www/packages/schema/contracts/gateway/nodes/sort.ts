import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const sortContract: GatewayNodeContract = {
  componentType: 'Gateway.Sort',
  nodeType: 'sort',
  displayNameKey: '数据排序',
  category: 'gateway-data-proc',
  icon: 'ArrowUpDown',
  color: '#a855f7',
  description: '将指定的数据根据排序字段进行排序',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
  },
};
