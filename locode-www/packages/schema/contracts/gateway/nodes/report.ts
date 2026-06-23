import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  booleanProp,
  fileProp,
  mapTableProp,
  propEntry,
  textProp,
  typedValueSetter,
  variableProp,
} from '../props';

export const reportProps: ContractProps = [
  propEntry(
    'data',
    variableProp('变量， 数据集就用这个', {
      setter: typedValueSetter({ valueKinds: ['variable', 'template', 'variable-template'] }),
    }),
  ),
  propEntry(
    'fileName',
    textProp('文书文件名', {
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
    }),
  ),
  propEntry(
    'templateFile',
    fileProp('Word 模板文件', {
      setter: {
        type: 'file',
        valueKinds: ['filePath', 'fileId', 'variable'],
        accept: '.docx',
        defaultFolderPath: 'blank-cert/templates',
        resourceLabel: 'Word 模板文件',
        placeholder: '应用ID:blank-cert/templates/模板.docx',
      },
    }),
  ),
  propEntry('toPdf', booleanProp('true | false 文件是否转换为pdf', { default: false })),
  propEntry('pictures', mapTableProp('图片MAP', '图片名', '图片路径')),
];

export const reportContract: GatewayNodeContract = {
  componentType: 'Gateway.Report',
  nodeType: 'report',
  displayNameKey: '报表',
  category: 'gateway-file',
  icon: 'FileText',
  color: '#3b82f6',
  description: '生成报表文件',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: reportProps,
  ports: {
    inputs: [{ id: 'data', label: '数据', dataType: 'object' }],
    outputs: [{ id: 'file', label: '文件', dataType: 'any' }],
  },
};
