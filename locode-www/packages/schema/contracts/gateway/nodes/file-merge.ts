import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp } from '../props';

export const fileMergeProps: ContractProps = [
  propEntry('file', textProp('文件数据源，可以是一个文件，也可以是多个文件', { default: '' })),
  propEntry(
    'fileType',
    textProp('文件类型，pdf、txt、jpeg 等 String 目前支持 pdf', { default: '' }),
  ),
  propEntry('fileName', textProp('合并后的文件名 String', { default: '' })),
];

export const fileMergeContract: GatewayNodeContract = {
  componentType: 'Gateway.FileMerge',
  nodeType: 'file-merge',
  displayNameKey: '文件合并',
  category: 'gateway-file',
  icon: 'Combine',
  color: '#3b82f6',
  description: '合并多个文件',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: fileMergeProps,
  ports: {
    inputs: [{ id: 'files', label: '文件列表', dataType: 'array' }],
    outputs: [{ id: 'file', label: '合并后的文件', dataType: 'any' }],
  },
};
