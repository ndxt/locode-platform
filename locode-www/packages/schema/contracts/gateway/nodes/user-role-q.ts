import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp } from '../props';

export const userRoleQProps: ContractProps = [
  propEntry(
    'queryType',
    textProp('topUnit 查询当前租户下的角色，application 查询当前应用下的角色', { default: '' }),
  ),
  propEntry('userCode', textProp('用户代码', { default: '' })),
];

export const userRoleQContract: GatewayNodeContract = {
  componentType: 'Gateway.UserRoleQ',
  nodeType: 'user-role-q',
  displayNameKey: '用户角色查询',
  category: 'gateway-system',
  icon: 'UserSearch',
  color: '#22c55e',
  description: '查询用户角色',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: userRoleQProps,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'roles', label: '角色列表', dataType: 'array' }],
  },
};
