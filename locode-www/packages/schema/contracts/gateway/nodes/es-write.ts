import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const esWriteProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'databaseId',
    description: 'ES 数据库资源ID',
  },
  {
    key: 'index',
    description: '索引名',
  },
  {
    key: 'optType',
    description: 'insert | update | delete | merge',
    kind: 'enum',
    values: ['insert', 'update', 'delete', 'merge'],
  },
  {
    key: 'documentId',
    description:
      '主键字段名，所有操作类型都需要：insert/update/merge时为数据中的主键字段名，delete时为要删除的文档ID',
  },
  {
    key: 'data',
    description: '写入的数据，optType = insert | update | merge 时有效',
    kind: 'typedValue',
  },
]);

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
