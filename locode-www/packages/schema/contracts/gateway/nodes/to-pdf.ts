import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const toPdfContract: GatewayNodeContract = {
  componentType: 'Gateway.ToPdf',
  nodeType: 'to-pdf',
  displayNameKey: '转 PDF',
  category: 'gateway-file',
  icon: 'FileText',
  color: '#ef4444',
  description: '转换为 PDF 文件',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
    outputs: [{ id: 'pdf', label: 'PDF', dataType: 'any' }],
  },
};
