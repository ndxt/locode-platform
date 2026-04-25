import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, booleanProp, mapTableProp, variableProp } from '../props';

export const reportProps: ContractProps = [
  propEntry('data', variableProp('变量， 数据集就用这个')),
  propEntry('fileName', textProp('文书文件名', { default: '' })),
  propEntry('templateFile', textProp('模版文件word模版文件.docx', { default: '' })),
  propEntry('toPdf', booleanProp('true | false 文件是否转换为pdf', { default: false })),
  propEntry('pictures', mapTableProp('图片MAP',
    '图片名', '图片路径')),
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
