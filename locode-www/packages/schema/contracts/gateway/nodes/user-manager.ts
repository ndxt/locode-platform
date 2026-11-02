import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  booleanProp,
  enumOption,
  enumProp,
  propEntry,
  typedValueSetter,
  variableProp,
} from '../props';

export const userManagerProps: ContractProps = [
  propEntry(
    'optType',
    enumProp(
      '操作类型：create(创建用户) | update(更新用户) | delete(删除用户) | changeStatus(启用/禁用用户) | resetPassword(重置密码) | changePassword(修改密码)',
      [
        enumOption('create', '创建用户'),
        enumOption('update', '更新用户'),
        enumOption('delete', '删除用户'),
        enumOption('changeStatus', '启用/禁用用户'),
        enumOption('resetPassword', '重置密码'),
        enumOption('changePassword', '修改密码'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'userInfo',
    variableProp(
      '用户信息JSON：各 optType 传入对应字段（userCode、userName、userStatus、userPin、oldUserPin 等）；普通更新只写入明确提供的非 null 属性，省略 userOrder 时保留原排序；密码仍使用专门动作',
      {
        setter: typedValueSetter({ valueKinds: ['variable', 'template'] }),
      },
    ),
  ),
  propEntry(
    'userUnit',
    variableProp('用户机构关系（unitCode, topUnit等）', {
      setter: typedValueSetter({ valueKinds: ['variable', 'template'] }),
      dependsOn: { field: 'optType', value: 'create' },
    }),
  ),
  propEntry(
    'force',
    booleanProp(
      'true | false 删除类型：true 物理删除 | false 逻辑删除，默认false，仅 optType=delete 时有效',
      {
        default: false,
        dependsOn: { field: 'optType', value: 'delete' },
      },
    ),
  ),
];

export const userManagerContract: GatewayNodeContract = {
  componentType: 'Gateway.UserManager',
  nodeType: 'user-manager',
  displayNameKey: '用户管理',
  category: 'gateway-system',
  icon: 'Users',
  color: '#3b82f6',
  description: '管理用户',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: userManagerProps,
  ports: {
    inputs: [{ id: 'user', label: '用户', dataType: 'object' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
