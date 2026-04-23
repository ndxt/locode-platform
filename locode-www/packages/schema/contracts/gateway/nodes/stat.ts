import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const statProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'data',
    description: '数据集名.变量名',
    kind: 'variable',
  },
  {
    key: 'groupBy',
    description: 'fieldName，fieldName2，fieldName3',
    kind: 'stringList',
  },
  {
    key: 'calcFields',
    description: 'calcFields 列表',
    kind: 'objectList',
    columns: [
      {
        key: 'targetField',
        label: 'targetField',
        description: 'fieldName',
      },
      {
        key: 'statField',
        label: 'statField',
        description: 'fieldName 被统计的字段名',
      },
      {
        key: 'statType',
        label: 'statType',
        description:
          'count | countDistinct | min | max | mean | sum | sumSq | prod | sumLog | geometricMean | variance | gather | concat',
      },
    ],
    rowTemplate: {
      targetField: '',
      statField: '',
      statType: '',
    },
  },
]);

export const statContract: GatewayNodeContract = {
  componentType: 'Gateway.Stat',
  nodeType: 'stat',
  displayNameKey: '分组统计',
  category: 'gateway-data-proc',
  icon: 'BarChart2',
  color: '#a855f7',
  description: '对列表数据集进行分组统计，类似 SQL 的 GROUP BY',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: statProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
    outputs: [{ id: 'output', label: '统计结果', dataType: 'array' }],
  },
};
