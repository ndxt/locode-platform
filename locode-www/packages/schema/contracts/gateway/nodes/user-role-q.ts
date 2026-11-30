import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {enumOption, enumProp, propEntry, textProp, typedValueSetter} from '../props';

export const userRoleQProps: ContractProps = [
  propEntry(
    'queryType',
    enumProp(
      '查询范围。application 仅返回应用所属租户有效成员在当前执行应用中获授的专属业务角色。',
      [ enumOption('topUnit', '当前租户下的角色'),
        enumOption('application', '当前应用下的角色')],
      { default: 'topUnit', setter: 'enum' },
    ),
  ),
  propEntry('userCode', textProp('用户代码', {
    required: true,
    setter: typedValueSetter({valueKinds: ['template', 'constant'],}),
  })),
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
