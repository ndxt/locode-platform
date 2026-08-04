import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { booleanProp, numberProp, propEntry, textProp } from '../props';

export const schemaInspectProps: ContractProps = [
  propEntry(
    'databaseId',
    textProp('数据库资源ID', {
      required: true,
      setter: {
        type: 'commandEnum',
        commandId: 'locode.database.listBoundResourceOptions',
      },
    }),
  ),
  propEntry(
    'catalog',
    textProp(
      'catalog 名过滤（MySQL 中 catalog=database）；省略探查所有 catalog，MySQL 跨库时用此项限定单库',
      {
        default: '',
        setter: { type: 'text', placeholder: '例如 test；留空表示全部 catalog' },
      },
    ),
  ),
  propEntry(
    'schema',
    textProp('schema 名过滤；省略时探查当前连接可访问的全部 schema（系统库默认排除）', {
      default: '',
      setter: { type: 'text', placeholder: '例如 public；留空表示全部可访问 schema' },
    }),
  ),
  propEntry(
    'objectName',
    textProp('对象名过滤，支持 % 通配，默认 %', {
      default: '%',
      setter: { type: 'text', placeholder: '例如 user_%' },
    }),
  ),
  propEntry(
    'objectTypes',
    textProp('对象类型，逗号分隔，如 TABLE,VIEW；默认 TABLE', {
      default: 'TABLE',
      setter: { type: 'text', placeholder: 'TABLE,VIEW' },
    }),
  ),
  propEntry(
    'maxObjects',
    numberProp('最大对象数，默认 200，上限 2000；超过截断并标记 truncated=true', {
      default: 200,
    }),
  ),
  propEntry(
    'maxDetailsPerObject',
    numberProp(
      '单个对象每种明细(列/索引/外键)的采集上限，默认 500，上限 5000；超过截断并在对象 truncatedDetails 标记',
      {
        default: 500,
      },
    ),
  ),
  propEntry('includeColumns', booleanProp('是否输出列、主键', { default: true })),
  propEntry('includeIndexes', booleanProp('是否输出索引', { default: true })),
  propEntry('includeForeignKeys', booleanProp('是否输出外键', { default: true })),
  propEntry(
    'includeSystemSchema',
    booleanProp('是否包含 information_schema/mysql/pg_catalog 等系统 schema', {
      default: false,
    }),
  ),
];

export const schemaInspectContract: GatewayNodeContract = {
  componentType: 'Gateway.SchemaInspect',
  nodeType: 'schema-inspect',
  displayNameKey: '结构探查',
  category: 'gateway-analysis',
  icon: 'ListTree',
  color: '#10b981',
  description: '探查数据源的表/视图、列、主键、外键、索引结构；只读，不依赖元数据表',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: schemaInspectProps,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'result', label: '结构信息', dataType: 'object' }],
  },
};
