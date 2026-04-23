import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const decipherContract: GatewayNodeContract = {
  componentType: 'Gateway.Decipher',
  nodeType: 'decipher',
  displayNameKey: '数据解密',
  category: 'gateway-data-proc',
  icon: 'Unlock',
  color: '#a855f7',
  description: '对数据进行解密',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
    outputs: [{ id: 'output', label: '解密结果', dataType: 'any' }],
  },
};
