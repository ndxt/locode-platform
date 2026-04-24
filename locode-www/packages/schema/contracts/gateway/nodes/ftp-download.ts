import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp } from '../props';

export const ftpDownloadProps: ContractProps = [
  propEntry('ftpServerId', textProp('FTP 服务器资源ID String', { default: '' })),
  propEntry(
    'filePath',
    textProp('FTP 服务器上的文件路径 String 模板，默认为根目录 /', { default: '' }),
  ),
  propEntry('fileName', textProp('要下载的文件名 String 模板', { default: '' })),
];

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
