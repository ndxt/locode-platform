import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const excelInProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'excelFile',
    description: 'excel文件',
  },
  {
    key: 'sheet',
    description: 'sheetName （文字）或者 sheetIndex（数字）',
    kind: 'number',
    default: 0,
  },
  {
    key: 'beginRow',
    description: '开始行',
    kind: 'number',
    default: 0,
  },
  {
    key: 'endRow',
    description: '结束行',
    kind: 'number',
    default: 0,
  },
  {
    key: 'headerInRow',
    description: 'true | false 标题是否在行头',
    kind: 'boolean',
    default: false,
  },
  {
    key: 'headerRow',
    description: '标题行 headerInRow = true',
    kind: 'number',
    default: 0,
  },
  {
    key: 'beginColumn',
    description: '开始列 headerInRow = true',
    kind: 'number',
    default: 0,
  },
  {
    key: 'endColumn',
    description: '结束列 headerInRow = true',
    kind: 'number',
    default: 0,
  },
  {
    key: 'columnFieldMap',
    description: '列字段映射 headerInRow = false',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: '列：列名 AA 或者 列需要 27',
      },
      {
        key: 'value',
        label: 'value',
        description: '属性名',
      },
    ],
  },
  {
    key: 'mergedCellUserUpper',
    description: 'true | false true 合并单元格使用上一行的值， false 为null',
    kind: 'boolean',
    default: false,
  },
]);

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
