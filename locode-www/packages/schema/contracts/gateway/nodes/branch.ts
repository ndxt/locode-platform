import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, booleanProp, branchConditionsProp } from '../props';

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
