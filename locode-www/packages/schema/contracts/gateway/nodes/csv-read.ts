import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  propEntry,
  fileProp,
  numberProp,
  booleanProp,
  enumProp,
  enumOption,
  typedValueSetter,
  charsetProp
} from '../props';

export const csvReadProps: ContractProps = [
  propEntry('file', fileProp('CSV 文件数据源', {
    default: '', required: true,
    setter: typedValueSetter({
      valueKinds: ['fileId', 'variable'],
    }),
  })),
  propEntry('firstRowAsHeader', booleanProp('true | false 是否第一行是标题行', { default: true })),
  propEntry(
    'header',
    numberProp('column1,column2,column3 CSV 文件的列名，多个列用逗号分隔', {
      default: 1,
      dependsOn: {field: 'firstRowAsHeader', op: "truthy"},
    }),
  ),
  propEntry(
    'charset',
    charsetProp(
      'UTF-8 | GBK | GB2312 CSV 文件编码',
      { default: 'UTF-8', setter: 'enum' },
    ),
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
