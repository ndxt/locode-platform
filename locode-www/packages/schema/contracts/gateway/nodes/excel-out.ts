import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  booleanProp,
  enumOption,
  enumProp,
  fileProp,
  mapTableProp,
  numberProp,
  propEntry,
  textProp,
  typedValueSetter,
  variableProp,
} from '../props';

export const excelOutProps: ContractProps = [
  propEntry(
    'data',
    variableProp('数据集名.变量名', {
      required: true,
      setter: typedValueSetter({
        valueKinds: ['variable', 'template', 'variable-template'],
      }),
    }),
  ),
  propEntry(
    'optType',
    enumProp(
      '导出方式',
      [
        enumOption('blank', '新建文件'),
        enumOption('append', '追加数据'),
        enumOption('template', '指定位置'),
        enumOption('jxls', 'jxls模版'),
      ],
      { default: 'blank', setter: 'enum' },
    ),
  ),
  propEntry(
    'fileName',
    textProp('excel文件名', {
      required: true,
      setter: typedValueSetter({ valueKinds: ['constant', 'template'] }),
      dependsOn: { field: 'optType', op: 'ne', value: 'append' },
    }),
  ),
  propEntry(
    'templateFile',
    fileProp('模版文件', {
      required: true,
      setter: {
        type: 'file',
        valueKinds: ['filePath', 'fileId', 'variable'],
        accept: '.xlsx,.xls',
        defaultFolderPath: 'templates',
        resourceLabel: 'Excel 模板文件',
        placeholder: '应用ID:templates/模板.xlsx',
      },
      dependsOn: {
        any: [
          { field: 'optType', value: 'template' },
          { field: 'optType', value: 'jxls' },
        ],
      },
    }),
  ),
  propEntry(
    'excelFile',
    fileProp('现有excel文件', {
      required: true,
      setter: {
        type: 'file',
        valueKinds: ['filePath', 'fileId', 'variable'],
        accept: '.xlsx,.xls',
        defaultFolderPath: 'excel',
        resourceLabel: 'Excel 文件',
        placeholder: '应用ID:excel/文件.xlsx',
      },
      dependsOn: { field: 'optType', value: 'append' },
    }),
  ),
  propEntry(
    'mergeCellColumnRange',
    textProp('合并单元格列范围 2,3, AA-AC 支持枚举和范围设置， 0 和 空表示没有合并的列', {
      dependsOn: { field: 'optType', op: 'ne', value: 'append' },
    }),
  ),
  propEntry(
    'sheetName',
    textProp('sheetName （文字）或者 sheetIndex（数字）', {
      default: 'Sheet1',
      required: true,
      setter: typedValueSetter({
        valueKinds: ['constant', 'variable'],
      }),
      dependsOn: {
        any: [
          { field: 'optType', value: 'template' },
          { field: 'optType', value: 'append' },
        ],
      },
    }),
  ),
  propEntry(
    'asTemplate',
    booleanProp('是否作为模版', {
      default: false,
      dependsOn: { field: 'optType', value: 'append' },
      resetOnHidden: false,
    }),
  ),
  propEntry(
    'beginRow',
    numberProp('开始行', {
      default: 0,
      dependsOn: {
        any: [
          { field: 'optType', value: 'template' },
          { field: 'asTemplate', op: 'truthy' },
        ],
      },
    }),
  ),
  propEntry(
    'columnFieldMap',
    mapTableProp('列字段映射', '列名AA/标题名', '属性名', {
      dependsOn: { field: 'headerInRow', op: 'ne', value: 'jxls' },
    }),
  ),
  propEntry('toPdf', booleanProp('true | false 文件是否转换为pdf', { default: false })),
];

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
