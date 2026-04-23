import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  propEntry,
  textProp,
  booleanProp,
  enumProp,
  enumOption,
  expressionStringProp,
  typedValueProp,
  variableProp,
} from '../props';

export const sqlWriteProps: ContractProps = [
  propEntry('databaseId', textProp('数据库资源ID', { default: '' })),
  propEntry('tableId', textProp('元数据表ID', { default: '' })),
  propEntry(
    'writeType',
    enumProp(
      'insert | merge | update',
      [
        enumOption('insert', 'insert'),
        enumOption('merge', 'merge'),
        enumOption('update', 'update'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'saveAsWhole',
    booleanProp('true | false , 整体提交，还是逐条提交', { default: false }),
  ),
  propEntry('resultTag', textProp('写入结果标记项， saveAsWhole = false 有效', { default: '' })),
  propEntry(
    'resultMsgTag',
    textProp('写入结果信息标记项，一般错误时会添加， saveAsWhole = false 有效', { default: '' }),
  ),
  propEntry('data', variableProp('变量， 数据集就用这个')),
  propEntry(
    'fieldMap',
    typedValueProp(
      '[{"key":"数据库中的字段","template":"字符串模版，或者表达式（=开头），优先级高于下面的value","value":"数值常量"}]',
      {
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
          { key: 'key', label: 'key', prop: textProp('数据库中的字段', { default: '' }) },
          {
            key: 'template',
            label: 'template',
            prop: expressionStringProp(
              '字符串模版，或者表达式（=开头），优先级高于下面的value',
              '',
            ),
          },
          { key: 'value', label: 'value', prop: textProp('数值常量', { default: '' }) },
        ],
      },
    ),
  ),
];

export const sqlWriteContract: GatewayNodeContract = {
  componentType: 'Gateway.SqlWrite',
  nodeType: 'sql-write',
  displayNameKey: 'SQL 写入',
  category: 'gateway-database',
  icon: 'DatabaseZap',
  color: '#f59e0b',
  description: '将指定的数据写入到关系型数据库的特定表中',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: sqlWriteProps,
  ports: {
    inputs: [{ id: 'data', label: '数据', dataType: 'array' }],
    outputs: [{ id: 'result', label: '写入结果', dataType: 'object' }],
  },
};
