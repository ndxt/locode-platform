import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const ftpDownloadContract: GatewayNodeContract = {
  componentType: 'Gateway.FtpDownload',
  nodeType: 'ftp-download',
  displayNameKey: 'FTP 下载',
  category: 'gateway-file',
  icon: 'Download',
  color: '#22c55e',
  description: '从 FTP 下载文件',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'path', label: '路径', dataType: 'string' }],
    outputs: [{ id: 'file', label: '文件', dataType: 'any' }],
  },
};
