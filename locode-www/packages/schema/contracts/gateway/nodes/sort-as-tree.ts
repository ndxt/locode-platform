import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const sortAsTreeContract: GatewayNodeContract = {
  componentType: 'Gateway.SortAsTree',
  nodeType: 'sort-as-tree',
  displayNameKey: '树形排序',
  category: 'gateway-data-proc',
  icon: 'Network',
  color: '#a855f7',
  description: '按照父子关系进行树形排序，生成深度优先遍历的列表',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
  },
};
