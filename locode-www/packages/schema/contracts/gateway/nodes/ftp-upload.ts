import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp } from '../props';

export const ftpUploadProps: ContractProps = [
  propEntry('ftpServerId', textProp('FTP 服务器资源ID String', { default: '' })),
  propEntry('file', textProp('文件数据源', { default: '' })),
  propEntry(
    'filePath',
    textProp('FTP 服务器上的目标路径 String 模板，默认为根目录 /', { default: '' }),
  ),
];

export const ftpUploadContract: GatewayNodeContract = {
  componentType: 'Gateway.FtpUpload',
  nodeType: 'ftp-upload',
  displayNameKey: 'FTP 上传',
  category: 'gateway-file',
  icon: 'Upload',
  color: '#22c55e',
  description: '上传文件到 FTP',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: ftpUploadProps,
  ports: {
    inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
