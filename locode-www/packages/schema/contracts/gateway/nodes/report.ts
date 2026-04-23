import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const reportProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'data',
    description: '变量， 数据集就用这个',
    kind: 'variable',
  },
  {
    key: 'fileName',
    description: '文书文件名',
  },
  {
    key: 'templateFile',
    description: '模版文件word模版文件.docx',
  },
  {
    key: 'toPdf',
    description: 'true | false 文件是否转换为pdf',
    kind: 'boolean',
    default: false,
  },
  {
    key: 'pictures',
    description: '图片MAP',
    kind: 'mapTable',
  },
]);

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
