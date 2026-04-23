import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const ftpUploadContract: GatewayNodeContract = {
  componentType: 'Gateway.FtpUpload',
  nodeType: 'ftp-upload',
  displayNameKey: 'FTP 上传',
  category: 'gateway-file',
  icon: 'Upload',
  color: '#22c55e',
  description: '上传文件到 FTP',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
