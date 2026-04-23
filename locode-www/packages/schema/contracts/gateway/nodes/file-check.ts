import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const fileCheckProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'file',
    description: '文件数据源',
  },
  {
    key: 'checkType',
    description: '检查类型：fileSize(文件大小) | xmlSchema(XML Schema) | imageSize(图片尺寸)',
    kind: 'number',
    default: 0,
  },
  {
    key: 'ruleExpr',
    description:
      '规则表达式，用于 fileSize (变量fileSize) 和 imageSize （变量 width、height、dpi ）',
    kind: 'expression',
  },
  {
    key: 'schemaFile',
    description: 'Schema 文件ID，用于 xmlSchema',
  },
]);

export const fileCheckContract: GatewayNodeContract = {
  componentType: 'Gateway.FileCheck',
  nodeType: 'file-check',
  displayNameKey: '文件检查',
  category: 'gateway-file',
  icon: 'FileCheck',
  color: '#22c55e',
  description: '检查文件',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: fileCheckProps,
  ports: {
    inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
