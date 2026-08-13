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
  propEntry(
    'requiredCatalogs',
    textProp(
      '调用方声明本次必须可见的 catalog 列表，逗号分隔；元数据未返回其中任一 catalog 时记入 inaccessibleObjects 并令 totalKnown=false，避免权限过滤被误判为对象删除',
      {
        default: '',
        setter: { type: 'text', placeholder: '例如 dmp_catalog_a,dmp_catalog_b；留空表示不校验' },
      },
    ),
  ),
  propEntry(
    'flattenDetails',
    booleanProp(
      '为 true 时附加有界的 indexSummaries/indexColumns/foreignKeyRelations/detailIssues 扁平数组，便于通用 cycle/map 逐行投影，不改变 tables 原有结构',
      { default: false },
    ),
  ),
  propEntry(
    'maxFlatDetails',
    numberProp(
      'flattenDetails 所有扁平数组共享的总行上限，默认 5000，上限 20000；超限时 flatTruncated=true 并按部分扫描处理',
      { default: 5000, dependsOn: { field: 'flattenDetails', value: true } },
    ),
  ),
];

export const schemaInspectContract: GatewayNodeContract = {
  componentType: 'Gateway.SchemaInspect',
  nodeType: 'schema-inspect',
  displayNameKey: '结构探查',
  category: 'gateway-data-hub',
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
