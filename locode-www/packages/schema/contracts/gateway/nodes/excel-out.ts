import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const excelOutProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'data',
    description: '变量， 数据集就用这个',
    kind: 'variable',
  },
  {
    key: 'optType',
    description: 'blank | append | template | jxls',
    kind: 'enum',
    values: ['blank', 'append', 'template', 'jxls'],
  },
  {
    key: 'fileName',
    description: 'excel文件名 optType = blank | template | jxls',
    kind: 'enum',
    values: ['blank', 'template', 'jxls'],
  },
  {
    key: 'toPdf',
    description: 'true | false 文件是否转换为pdf',
    kind: 'boolean',
    default: false,
  },
  {
    key: 'templateFile',
    description: '模版文件 optType = template | jxls',
    kind: 'enum',
    values: ['template', 'jxls'],
  },
  {
    key: 'excelFile',
    description: '已有excel文件 optType = append',
  },
  {
    key: 'mergeCellColumnRange',
    description:
      '合并单元格列范围 2,3, AA-AC 支持枚举和范围设置， 0 和 空表示没有合并的列，optType = blank | append | template',
    kind: 'enum',
    values: ['blank', 'append', 'template'],
  },
  {
    key: 'sheetName',
    description:
      'sheetName （文字）或者 sheetIndex（数字） optType = template | append，默认Sheet1',
    kind: 'enum',
    values: ['template', 'append'],
  },
  {
    key: 'asTemplate',
    description: 'true | false 被最加的文件 excelFile 是否作为模版 optType = append',
    kind: 'boolean',
    default: false,
  },
  {
    key: 'beginRow',
    description: '开始行 optType = template 或者 optType = append && asTemplate = true',
    kind: 'number',
    default: 0,
  },
  {
    key: 'columnFieldMap',
    description: 'optType = blank | append | template',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: '列：列名、 AA 或者 列序号 27; optType = blank key为title标题名',
      },
      {
        key: 'value',
        label: 'value',
        description: '属性名',
      },
    ],
  },
  {
    key: '__note',
    description: 'mergedCellUserUpper 已废弃，引擎不再读取此参数',
  },
]);

export const excelOutContract: GatewayNodeContract = {
  componentType: 'Gateway.ExcelOut',
  nodeType: 'excel-out',
  displayNameKey: 'Excel 输出',
  category: 'gateway-file',
  icon: 'FileSpreadsheet',
  color: '#22c55e',
  description: '写入 Excel 文件',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: excelOutProps,
  ports: {
    inputs: [{ id: 'data', label: '数据', dataType: 'array' }],
    outputs: [{ id: 'file', label: '文件', dataType: 'any' }],
  },
};
