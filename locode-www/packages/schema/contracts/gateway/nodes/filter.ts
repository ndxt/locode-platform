import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, variableProp, objectListProp } from '../props';

export const filterProps: ContractProps = [
  propEntry('data', {
    ...variableProp('原始数据集变量'),
    required: true,
  }),
  propEntry(
    'filters',
    objectListProp(
      '过滤规则列表',
      [
        {
          key: 'filter',
          label: '过滤表达式',
          prop: {
            type: 'string',
            default: '',
            description: '条件过滤表达式',
            allowExpression: true,
            setter: { type: 'expression' },
          },
        },
        { key: 'description', label: '说明', prop: textProp('过滤条件描述', { default: '' }) },
      ],
      { filter: '', description: '' },
    ),
  ),
];

export const filterContract: GatewayNodeContract = {
  componentType: 'Gateway.Filter',
  nodeType: 'filter',
  displayNameKey: '数据筛选',
  category: 'gateway-data-proc',
  icon: 'Filter',
  color: '#a855f7',
  description: '通过对指定数据集的数据筛选，生成新的数据集',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: filterProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
  },
};
