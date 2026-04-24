import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, numberProp, booleanProp, enumProp, enumOption } from '../props';

export const csvWriteProps: ContractProps = [
  propEntry('data', numberProp('数据源，支持列表或单个对象', { default: 0 })),
  propEntry('fileName', textProp('CSV 文件名（可选，支持模板变量）', { default: '' })),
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
    numberProp(
      'column1,column2,column3 CSV 文件的列名，多个列用逗号分隔, 可以为空，如果为空使用对象的属性名',
      { default: 1 },
    ),
  ),
];

export const csvWriteContract: GatewayNodeContract = {
  componentType: 'Gateway.CsvWrite',
  nodeType: 'csv-write',
  displayNameKey: 'CSV 写入',
  category: 'gateway-file',
  icon: 'FileSpreadsheet',
  color: '#22c55e',
  description: '写入 CSV 文件',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: csvWriteProps,
  ports: {
    inputs: [{ id: 'data', label: '数据', dataType: 'array' }],
    outputs: [{ id: 'file', label: '文件', dataType: 'any' }],
  },
};
