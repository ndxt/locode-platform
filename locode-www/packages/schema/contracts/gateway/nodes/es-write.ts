import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  enumOption,
  enumProp,
  propEntry,
  textProp,
  typedValueSetter,
  variableProp,
} from '../props';

export const esWriteProps: ContractProps = [
  propEntry(
    'databaseId',
    textProp('ES 数据库资源ID', {
      required: true,
      setter: {
        type: 'commandEnum',
        commandId: 'locode.database.listBoundResourceOptions',
      },
    }),
  ),
  propEntry(
    'index',
    textProp('索引名', {
      required: true,
      setter: typedValueSetter({
        valueKinds: ['constant', 'template'],
      }),
    }),
  ),
  propEntry(
    'optType',
    enumProp(
      '操作方式 insert | update | delete | merge',
      [
        enumOption('insert', '插入'),
        enumOption('update', '更新'),
        enumOption('delete', '删除'),
        enumOption('merge', '合并'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'documentId',
    textProp(
      '主键字段名，所有操作类型都需要：insert/update/merge时为数据中的主键字段名，delete时为要删除的文档ID',
      {
        required: true,
        setter: typedValueSetter({
          valueKinds: ['constant', 'template'],
        }),
      },
    ),
  ),
  propEntry(
    'data',
    variableProp('写入的数据', {
      setter: typedValueSetter({
        valueKinds: ['variable', 'template', 'variable-template'],
      }),
      dependsOn: { field: 'optType', op: 'ne', value: 'delete' },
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
