import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp } from '../props';

export const userUnitQProps: ContractProps = [
  propEntry(
    'queryType',
    textProp('userUnit 查询当前租户下的角色，unitUser 查询当前应用下的角色', { default: '' }),
  ),
  propEntry('userCode', textProp('用户代码， queryType = userUnit', { default: '' })),
  propEntry('unitCode', textProp('机构代码， queryType = unitUser', { default: '' })),
];

export const userUnitQContract: GatewayNodeContract = {
  componentType: 'Gateway.UserUnitQ',
  nodeType: 'user-unit-q',
  displayNameKey: '用户单位查询',
  category: 'gateway-system',
  icon: 'UserSearch',
  color: '#22c55e',
  description: '查询用户单位',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: userUnitQProps,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'units', label: '单位列表', dataType: 'array' }],
  },
};
