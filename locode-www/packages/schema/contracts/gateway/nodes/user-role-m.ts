import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { enumOption, enumProp, propEntry, typedValueSetter, variableProp } from '../props';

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
      '用户角色关系（userCode, roleCode）；create 保存已有关系时可更新 changeDesc 并保留原创建人、创建时间；delete 撤销不存在的关系时不报错',
      {
        setter: typedValueSetter({ valueKinds: ['variable', 'template'] }),
      },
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
