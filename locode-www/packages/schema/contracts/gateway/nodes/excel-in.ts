import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  booleanProp,
  fileProp,
  mapTableProp,
  numberProp,
  propEntry,
  textProp,
  typedValueSetter,
} from '../props';

export const excelInProps: ContractProps = [
  propEntry(
    'excelFile',
    fileProp('excel文件', {
      required: true,
      setter: {
        type: 'file',
        valueKinds: ['filePath', 'fileId', 'variable'],
      },
    }),
  ),
  propEntry(
    'sheet',
    textProp('sheetName （文字）或者 sheetIndex（数字）', {
      default: '0',
      required: true,
      setter: typedValueSetter({
        valueKinds: ['constant', 'variable'],
      }),
    }),
  ),
  propEntry('beginRow', numberProp('开始行', { default: 0 })),
  propEntry('endRow', numberProp('结束行', { default: -1 })),
  propEntry('headerInRow', booleanProp('true | false 标题是否在行头', { default: false })),
  propEntry(
    'headerRow',
    numberProp('标题行 headerInRow = true', {
      default: 0,
      dependsOn: { field: 'headerInRow', op: 'truthy' },
    }),
  ),
  propEntry(
    'beginColumn',
    numberProp('开始列 headerInRow = true', {
      default: 0,
      dependsOn: { field: 'headerInRow', op: 'truthy' },
    }),
  ),
  propEntry(
    'endColumn',
    numberProp('结束列 headerInRow = true', {
      default: -1,
      dependsOn: { field: 'headerInRow', op: 'truthy' },
    }),
  ),
  propEntry(
    'columnFieldMap',
    mapTableProp('列字段映射', '列名 AA', '属性名', {
      dependsOn: { field: 'headerInRow', op: 'falsy' },
    }),
  ),
  propEntry(
    'mergedCellUserUpper',
    booleanProp('true | false true 合并单元格使用上一行的值， false 为null', {
      default: false,
      required: true,
    }),
  ),
];

export const excelInContract: GatewayNodeContract = {
  componentType: 'Gateway.ExcelIn',
  nodeType: 'excel-in',
  displayNameKey: 'Excel 输入',
  category: 'gateway-file',
  icon: 'FileSpreadsheet',
  color: '#22c55e',
  description: '读取 Excel 文件',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: excelInProps,
  ports: {
    inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
    outputs: [{ id: 'data', label: '数据', dataType: 'array' }],
  },
};
