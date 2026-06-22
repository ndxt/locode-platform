import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { enumOption, enumProp, fileProp, propEntry, textProp } from '../props';

export const fileCheckProps: ContractProps = [
  propEntry(
    'file',
    fileProp('文件数据源', {
      required: true,
      setter: {
        type: 'file',
        valueKinds: ['filePath', 'fileId', 'variable'],
        resourceLabel: '文件',
        placeholder: '应用ID:目录/文件名',
      },
    }),
  ),
  propEntry(
    'checkType',
    enumProp(
      '检查类型：fileSize(文件大小) | xmlSchema(XML Schema) | imageSize(图片尺寸) |txtTemplate（Txt文件模版) | readability（文件可读性）',
      [
        enumOption('fileSize', '文件大小'),
        enumOption('xmlSchema', 'XML Schema'),
        enumOption('imageSize', '图片尺寸'),
        enumOption('txtTemplate', 'Txt文件模版'),
        enumOption('readability', '文件可读性'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'ruleExpr',
    textProp('规则表达式，用于 fileSize (变量fileSize) 和 imageSize （变量 width、height、dpi ）', {
      dependsOn: {
        field: 'checkType',
        op: 'in',
        values: ['fileSize', 'imageSize'],
      },
    }),
  ),
  propEntry(
    'schemaFile',
    fileProp('Schema 文件ID，用于 xmlSchema', {
      setter: {
        type: 'file',
        valueKinds: ['filePath', 'fileId', 'variable'],
        accept: '.xsd,.xml',
        defaultFolderPath: 'templates',
        resourceLabel: 'Schema 文件',
        placeholder: '应用ID:templates/schema.xsd',
      },
      dependsOn: { field: 'checkType', value: 'xmlSchema' },
    }),
  ),
  propEntry(
    'templateFile',
    fileProp('Txt Template 文件，用于 txtTemplate', {
      setter: {
        type: 'file',
        valueKinds: ['filePath', 'fileId', 'variable'],
        accept: '.txt',
        defaultFolderPath: 'templates',
        resourceLabel: 'Txt 模板文件',
        placeholder: '应用ID:templates/template.txt',
      },
      dependsOn: { field: 'checkType', value: 'txtTemplate' },
    }),
  ),
];

export const fileCheckContract: GatewayNodeContract = {
  componentType: 'Gateway.FileCheck',
  nodeType: 'file-check',
  displayNameKey: '文件检查',
  category: 'gateway-file',
  icon: 'FileCheck',
  color: '#22c55e',
  description: '检查文件',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: fileCheckProps,
  ports: {
    inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
