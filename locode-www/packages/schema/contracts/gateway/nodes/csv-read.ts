import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, numberProp, booleanProp, enumProp, enumOption } from '../props';

export const csvReadProps: ContractProps = [
  propEntry('file', textProp('CSV 文件数据源', { default: '' })),
  propEntry(
    'charset',
    enumProp(
      'UTF-8 | GBK | GB2312 CSV 文件编码',
      [enumOption('UTF-8', 'UTF-8'), enumOption('GBK', 'GBK'), enumOption('GB2312', 'GB2312')],
      { setter: 'enum' },
    ),
  ),
  propEntry('firstRowAsHeader', booleanProp('true | false 是否第一行是标题行', { default: false })),
  propEntry(
    'header',
    numberProp('column1,column2,column3 CSV 文件的列名，多个列用逗号分隔', { default: 1 }),
  ),
];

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
