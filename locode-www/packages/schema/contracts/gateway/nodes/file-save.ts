import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry } from '../props';

export const fileSaveProps: ContractProps = [
  propEntry('fileInfo', {
    type: 'object',
    description: '文件数据对象，包含文件内容和元信息，以下字段为fileInfo对象的子属性',
    default: {},
    setter: 'json',
  }),
];

export const fileSaveContract: GatewayNodeContract = {
  componentType: 'Gateway.FileSave',
  nodeType: 'file-save',
  displayNameKey: '文件保存',
  category: 'gateway-file',
  icon: 'FileDown',
  color: '#64748b',
  description: '保存文件',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: fileSaveProps,
  ports: {
    inputs: [
      { id: 'file', label: '文件', dataType: 'any' },
      { id: 'content', label: '内容', dataType: 'any' },
    ],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
