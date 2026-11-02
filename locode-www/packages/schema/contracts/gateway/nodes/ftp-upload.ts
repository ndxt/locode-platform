import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { expressionStringProp, fileProp, propEntry, textProp } from '../props';

export const ftpUploadProps: ContractProps = [
  propEntry(
    'ftpServerId',
    textProp('FTP 服务器资源ID', {
      default: '',
      required: true,
      setter: {
        type: 'commandEnum',
        commandId: 'locode.database.listBoundResourceOptions',
      },
    }),
  ),
  propEntry(
    'file',
    fileProp('文件数据源', {
      required: true,
      setter: { type: 'file', valueKinds: ['filePath', 'fileId', 'variable'] },
    }),
  ),
  propEntry(
    'filePath',
    expressionStringProp('FTP 服务器上的目标路径，默认为根目录 /', { default: '/' }),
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
