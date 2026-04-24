import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  propEntry,
  textProp,
  booleanProp,
  enumProp,
  enumOption,
  stringListProp,
  variableProp, typedValueSetter,
} from '../props';

export const crossTableProps: ContractProps = [
  propEntry('data', variableProp('数据集名.变量名', {
    default: '', required: true,
    setter: typedValueSetter({
      valueKinds: ['variable', 'template'],
    }),
  })),
  propEntry('rowFields', stringListProp('fieldName，fieldName2，fieldName3', {
    required: true,
    setter: typedValueSetter({
      valueKinds: ['constant', 'template'],
    }),
  })),
  propEntry('columnFields', stringListProp('fieldName，fieldName2，fieldName3', {
    required: true,
    setter: typedValueSetter({
      valueKinds: ['constant', 'template'],
    }),
  })),
  propEntry('filedConcatChar', textProp(': 字段名之间的连接字符，默认值为 ：', { default: '：' })),
  propEntry(
    'fieldContainColumn',
    booleanProp(
      'true : false 属性名是否保留旧的字段名 默认为false， 用五月份的销售额为例来说明差别 false 5:sales , true month:5:sales',
      { default: false },
    ),
  ),
  propEntry(
    'appendStatField',
    enumProp(
      '添加 统计字段： 0 none 没有 1 only total 只有总计 2 明细 3 cube 明细和和总',
      [
        enumOption(0, '无'),
        enumOption(1, '仅总计'),
        enumOption(2, '明细'),
        enumOption(3, '明细和总计'),
      ],
      { default: 0, setter: 'enum' },
    ),
  ),
];

export const crossTableContract: GatewayNodeContract = {
  componentType: 'Gateway.CrossTable',
  nodeType: 'cross-table',
  displayNameKey: '交叉制表',
  category: 'gateway-data-proc',
  icon: 'Table',
  color: '#a855f7',
  description: '交叉制表，主要功能是行转列',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: crossTableProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
  },
};
