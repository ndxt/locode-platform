import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  propEntry,
  textProp,
  numberProp,
  booleanProp,
  enumProp,
  enumOption,
  typedValueProp,
  variableProp,
} from '../props';

export const excelOutProps: ContractProps = [
  propEntry('data', variableProp('变量， 数据集就用这个')),
  propEntry(
    'optType',
    enumProp(
      'blank | append | template | jxls',
      [
        enumOption('blank', 'blank'),
        enumOption('append', 'append'),
        enumOption('template', 'template'),
        enumOption('jxls', 'jxls'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'fileName',
    enumProp(
      'excel文件名 optType = blank | template | jxls',
      [
        enumOption('blank', 'blank'),
        enumOption('template', 'template'),
        enumOption('jxls', 'jxls'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry('toPdf', booleanProp('true | false 文件是否转换为pdf', { default: false })),
  propEntry(
    'templateFile',
    enumProp(
      '模版文件 optType = template | jxls',
      [enumOption('template', 'template'), enumOption('jxls', 'jxls')],
      { setter: 'enum' },
    ),
  ),
  propEntry('excelFile', textProp('已有excel文件 optType = append', { default: '' })),
  propEntry(
    'mergeCellColumnRange',
    enumProp(
      '合并单元格列范围 2,3, AA-AC 支持枚举和范围设置， 0 和 空表示没有合并的列，optType = blank | append | template',
      [
        enumOption('blank', 'blank'),
        enumOption('append', 'append'),
        enumOption('template', 'template'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'sheetName',
    enumProp(
      'sheetName （文字）或者 sheetIndex（数字） optType = template | append，默认Sheet1',
      [enumOption('template', 'template'), enumOption('append', 'append')],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'asTemplate',
    booleanProp('true | false 被最加的文件 excelFile 是否作为模版 optType = append', {
      default: false,
    }),
  ),
  propEntry(
    'beginRow',
    numberProp('开始行 optType = template 或者 optType = append && asTemplate = true', {
      default: 0,
    }),
  ),
  propEntry(
    'columnFieldMap',
    typedValueProp('optType = blank | append | template', {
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
        {
          key: 'key',
          label: 'key',
          prop: textProp('列：列名、 AA 或者 列序号 27; optType = blank key为title标题名', {
            default: '',
          }),
        },
        { key: 'value', label: 'value', prop: textProp('属性名', { default: '' }) },
      ],
    }),
  ),
  propEntry('__note', textProp('mergedCellUserUpper 已废弃，引擎不再读取此参数', { default: '' })),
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
