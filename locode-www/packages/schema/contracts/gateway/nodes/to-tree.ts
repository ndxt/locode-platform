import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const toTreeContract: GatewayNodeContract = {
  componentType: 'Gateway.ToTree',
  nodeType: 'to-tree',
  displayNameKey: '生成树形',
  category: 'gateway-data-proc',
  icon: 'GitFork',
  color: '#a855f7',
  description: '将列表数据转换为树形结构的数据集',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
    outputs: [{ id: 'output', label: '树形数据', dataType: 'array' }],
  },
};
