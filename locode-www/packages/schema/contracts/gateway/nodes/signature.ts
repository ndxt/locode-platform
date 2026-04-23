import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const signatureContract: GatewayNodeContract = {
  componentType: 'Gateway.Signature',
  nodeType: 'signature',
  displayNameKey: '数字签名',
  category: 'gateway-data-proc',
  icon: 'PenTool',
  color: '#a855f7',
  description: '对文件或数据进行数字签名与验签，支持 SM2_WITH_SM3 算法',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
    outputs: [{ id: 'output', label: '签名结果', dataType: 'any' }],
  },
};
