import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const csvReadProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'file',
    description: 'CSV 文件数据源',
  },
  {
    key: 'charset',
    description: 'UTF-8 | GBK | GB2312 CSV 文件编码',
    kind: 'enum',
    values: ['UTF-8', 'GBK', 'GB2312'],
  },
  {
    key: 'firstRowAsHeader',
    description: 'true | false 是否第一行是标题行',
    kind: 'boolean',
    default: false,
  },
  {
    key: 'header',
    description: 'column1,column2,column3 CSV 文件的列名，多个列用逗号分隔',
    kind: 'number',
    default: 1,
  },
]);

export const csvReadContract: GatewayNodeContract = {
  componentType: 'Gateway.CsvRead',
  nodeType: 'csv-read',
  displayNameKey: 'CSV 读取',
  category: 'gateway-file',
  icon: 'FileSpreadsheet',
  color: '#22c55e',
  description: '读取 CSV 文件',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: csvReadProps,
  ports: {
    inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
    outputs: [{ id: 'data', label: '数据', dataType: 'array' }],
  },
};
