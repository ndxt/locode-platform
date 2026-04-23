import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const ftpDownloadProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'ftpServerId',
    description: 'FTP 服务器资源ID String',
  },
  {
    key: 'filePath',
    description: 'FTP 服务器上的文件路径 String 模板，默认为根目录 /',
  },
  {
    key: 'fileName',
    description: '要下载的文件名 String 模板',
  },
]);

export const ftpDownloadContract: GatewayNodeContract = {
  componentType: 'Gateway.FtpDownload',
  nodeType: 'ftp-download',
  displayNameKey: 'FTP 下载',
  category: 'gateway-file',
  icon: 'Download',
  color: '#22c55e',
  description: '从 FTP 下载文件',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: ftpDownloadProps,
  ports: {
    inputs: [{ id: 'path', label: '路径', dataType: 'string' }],
    outputs: [{ id: 'file', label: '文件', dataType: 'any' }],
  },
};
