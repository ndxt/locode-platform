import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { booleanProp, numberProp, objectListProp, propEntry, textProp } from '../props';

const branchConditionsProp = objectListProp(
  '分支条件列表，真实执行表达式仍然写在边上。',
  [
    { key: 'id', label: 'ID', prop: textProp('分支条件 ID', { default: '' }) },
    { key: 'name', label: '名称', prop: textProp('分支名称', { default: '' }) },
    {
      key: 'expression',
      label: '表达式',
      prop: {
        type: 'string',
        description: '布尔条件表达式，结果应为 true/false',
        allowExpression: true,
        setter: {
          type: 'expression',
        },
      },
    },
    {
      key: 'order',
      label: '顺序',
      prop: numberProp('分支顺序'),
    },
  ],
  {
    id: '',
    name: '条件',
    expression: '',
  },
);

export const branchProps: ContractProps = [
  propEntry('conditions', branchConditionsProp),
  propEntry('elseBranch', booleanProp('是否保留 else 分支出口', { default: true })),
];

export const branchContract: GatewayNodeContract = {
  componentType: 'Gateway.Branch',
  nodeType: 'branch',
  displayNameKey: '条件分支',
  category: 'gateway-flow',
  icon: 'GitBranch',
  color: '#ec4899',
  description: '根据条件走不同路径',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: branchProps,
  ports: {
    inputs: [{ id: 'condition', label: '条件', dataType: 'any' }],
    outputs: [
      { id: 'true', label: '是', dataType: 'any' },
      { id: 'false', label: '否', dataType: 'any' },
    ],
  },
};
