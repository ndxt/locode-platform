import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, numberProp, booleanProp, typedValueProp } from '../props';

export const excelInProps: ContractProps = [
  propEntry('excelFile', textProp('excel文件', { default: '' })),
  propEntry('sheet', numberProp('sheetName （文字）或者 sheetIndex（数字）', { default: 0 })),
  propEntry('beginRow', numberProp('开始行', { default: 0 })),
  propEntry('endRow', numberProp('结束行', { default: 0 })),
  propEntry('headerInRow', booleanProp('true | false 标题是否在行头', { default: false })),
  propEntry('headerRow', numberProp('标题行 headerInRow = true', { default: 0 })),
  propEntry('beginColumn', numberProp('开始列 headerInRow = true', { default: 0 })),
  propEntry('endColumn', numberProp('结束列 headerInRow = true', { default: 0 })),
  propEntry(
    'columnFieldMap',
    typedValueProp('列字段映射 headerInRow = false', {
      valueKinds: [
        'constant',
        'template',
        'variable',
        'json-string',
        'json-string-template',
        'list-as-map',
      ],
      defaultValue: { __type__: 'list-as-map', value: [] },
      columns: [
        { key: 'key', label: 'key', prop: textProp('列：列名 AA 或者 列需要 27', { default: '' }) },
        { key: 'value', label: 'value', prop: textProp('属性名', { default: '' }) },
      ],
    }),
  ),
  propEntry(
    'mergedCellUserUpper',
    booleanProp('true | false true 合并单元格使用上一行的值， false 为null', { default: false }),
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
