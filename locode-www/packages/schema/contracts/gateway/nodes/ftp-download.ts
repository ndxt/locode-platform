import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {expressionStringProp, propEntry, textProp} from '../props';

export const ftpDownloadProps: ContractProps = [
  propEntry(
    'ftpServerId',
    textProp('FTP 服务器资源ID', {
      required: true,
      setter: {
        type: 'commandEnum',
        commandId: 'locode.database.listBoundResourceOptions',
      },
    }),
  ),
  propEntry('filePath', expressionStringProp('FTP 服务器上的文件路径，默认为根目录 /', { default: '/' })),
  propEntry('fileName', expressionStringProp('要下载的文件名')),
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
