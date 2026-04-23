import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, enumProp, enumOption, variableProp } from '../props';

export const userRoleMProps: ContractProps = [
  propEntry(
    'optType',
    enumProp(
      '操作类型：create(创建用户角色关系) | delete(删除用户角色关系)',
      [enumOption('create', '创建用户角色关系'), enumOption('delete', '删除用户角色关系')],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'userRole',
    variableProp(
      '-------------------------------------------------------------------------------------------------------------- 创建用户角色关系时必须包含： - userRole: 用户角色关系信息（userCode, roleCode） - topUnit 从上下文自动获取 删除用户角色关系时必须包含： - userRole.userCode: 用户代码 - userRole.roleCode: 角色代码',
    ),
  ),
];

export const userRoleMContract: GatewayNodeContract = {
  componentType: 'Gateway.UserRoleM',
  nodeType: 'user-role-m',
  displayNameKey: '用户角色管理',
  category: 'gateway-system',
  icon: 'UserCheck',
  color: '#8b5cf6',
  description: '管理用户角色',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: userRoleMProps,
  ports: {
    inputs: [{ id: 'data', label: '数据', dataType: 'object' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
