import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {fileProp, propEntry, textProp, typedValueSetter, variableProp} from '../props';

export const toPdfProps: ContractProps = [
  propEntry('file', fileProp('文件数据源，支持 doc、docx、xls、xlsx、ofd、pdf 等格式，可以是一个或多个文件', {
    required: true,
    setter: typedValueSetter({ valueKinds: ['fileId', 'filePath', 'variable'] }),
  })),
  propEntry(
    'fileType',
    textProp('文件类型，如 doc、docx、xls、xlsx，当文件名没有扩展名时使用', {
      default: 'docx' }),
  ),
];

export const toPdfContract: GatewayNodeContract = {
  componentType: 'Gateway.ToPdf',
  nodeType: 'to-pdf',
  displayNameKey: '转 PDF',
  category: 'gateway-file',
  icon: 'FileText',
  color: '#ef4444',
  description: '转换为 PDF 文件',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: toPdfProps,
  ports: {
    inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
    outputs: [{ id: 'pdf', label: 'PDF', dataType: 'any' }],
  },
};
