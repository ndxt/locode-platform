import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  booleanProp,
  enumOption,
  enumProp,
  objectListProp,
  propEntry,
  stringListProp,
  textProp,
  typedValueSetter,
  variableProp,
} from '../props';

export const statProps: ContractProps = [
  propEntry(
    'data',
    variableProp('数据集名.变量名', {
      setter: typedValueSetter({ valueKinds: ['variable', 'template'] }),
    }),
  ),
  propEntry('groupBy', stringListProp('fieldName，fieldName2，fieldName3')),
  propEntry(
    'calcFields',
    objectListProp(
      'calcFields 列表',
      [
        { key: 'targetField', label: '目标字段名', prop: textProp('fieldName', { default: '' }) },
        {
          key: 'statField',
          label: '统计字段',
          prop: textProp('fieldName 被统计的字段名', { default: '' }),
        },
        {
          key: 'statType',
          label: '统计方式',
          prop: enumProp(
            'count | countDistinct | min | max | mean | sum | sumSq | prod | sumLog | geometricMean | variance | gather | concat',
            [
              enumOption('count', '计数'),
              enumOption('countDistinct', '计数不同值'),
              enumOption('min', '最小值'),
              enumOption('max', '最大值'),
              enumOption('mean', '平均值'),
              enumOption('sum', '求和'),
              enumOption('sumSq', '平方和'),
              enumOption('prod', '乘积'),
              enumOption('sumLog', '对数和'),
              enumOption('geometricMean', '几何平均数'),
              enumOption('variance', '方差'),
              enumOption('gather', '合并为数组'),
              enumOption('concat', '字符串连接'),
            ],
            { setter: 'enum' },
          ),
        },
      ],
      { targetField: '', statField: '', statType: '' },
    ),
  ),
  propEntry(
    'profile',
    booleanProp('显式启用字段质量剖析；启用时 calcFields 可省略', { default: false }),
  ),
];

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
