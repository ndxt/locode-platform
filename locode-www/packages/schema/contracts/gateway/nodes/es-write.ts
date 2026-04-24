import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, enumProp, enumOption, typedValueProp } from '../props';

export const esWriteProps: ContractProps = [
  propEntry('databaseId', textProp('ES 数据库资源ID', { default: '' })),
  propEntry('index', textProp('索引名', { default: '' })),
  propEntry(
    'optType',
    enumProp(
      'insert | update | delete | merge',
      [
        enumOption('insert', 'insert'),
        enumOption('update', 'update'),
        enumOption('delete', 'delete'),
        enumOption('merge', 'merge'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'documentId',
    textProp(
      '主键字段名，所有操作类型都需要：insert/update/merge时为数据中的主键字段名，delete时为要删除的文档ID',
      { default: '' },
    ),
  ),
  propEntry(
    'data',
    typedValueProp('写入的数据，optType = insert | update | merge 时有效', {
      defaultValue: { __type__: 'template', value: '' },
    }),
  ),
];

export const esWriteContract: GatewayNodeContract = {
  componentType: 'Gateway.EsWrite',
  nodeType: 'es-write',
  displayNameKey: 'ES 写入',
  category: 'gateway-data',
  icon: 'Database',
  color: '#10b981',
  description: '写入数据到 Elasticsearch',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: esWriteProps,
  ports: {
    inputs: [{ id: 'data', label: '数据', dataType: 'object' }],
    outputs: [{ id: 'result', label: '写入结果', dataType: 'object' }],
  },
};
