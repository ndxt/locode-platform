import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const sqlWriteProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'databaseId',
    description: '数据库资源ID',
  },
  {
    key: 'tableId',
    description: '元数据表ID',
  },
  {
    key: 'writeType',
    description: 'insert | merge | update',
    kind: 'enum',
    values: ['insert', 'merge', 'update'],
  },
  {
    key: 'saveAsWhole',
    description: 'true | false , 整体提交，还是逐条提交',
    kind: 'boolean',
    default: false,
  },
  {
    key: 'resultTag',
    description: '写入结果标记项， saveAsWhole = false 有效',
  },
  {
    key: 'resultMsgTag',
    description: '写入结果信息标记项，一般错误时会添加， saveAsWhole = false 有效',
  },
  {
    key: 'data',
    description: '变量， 数据集就用这个',
    kind: 'variable',
  },
  {
    key: 'fieldMap',
    description:
      '[{"key":"数据库中的字段","template":"字符串模版，或者表达式（=开头），优先级高于下面的value","value":"数值常量"}]',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: '数据库中的字段',
      },
      {
        key: 'template',
        label: 'template',
        description: '字符串模版，或者表达式（=开头），优先级高于下面的value',
        kind: 'expression',
      },
      {
        key: 'value',
        label: 'value',
        description: '数值常量',
      },
    ],
  },
]);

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
