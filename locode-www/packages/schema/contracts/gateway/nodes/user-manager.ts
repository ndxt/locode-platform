import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, booleanProp, enumProp, enumOption, variableProp } from '../props';

export const userManagerProps: ContractProps = [
  propEntry(
    'optType',
    enumProp(
      '操作类型：create(创建用户) | update(更新用户) | delete(删除用户)',
      [
        enumOption('create', '创建用户'),
        enumOption('update', '更新用户'),
        enumOption('delete', '删除用户'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'force',
    booleanProp(
      'true | false 删除类型：true 物理删除 | false 逻辑删除，默认false，仅 optType=delete 时有效',
      {
        default: false,
        dependsOn: { field: 'optType', value: 'delete' },
        resetOnHidden: 'default',
      },
    ),
  ),
  propEntry('userInfo', variableProp('数据集名.变量名')),
  propEntry(
    'userUnit',
    variableProp(
      '创建用户时必须包含： - userInfo: 用户基本信息（userName, loginName, phoneNumber/emailId等） - userUnit: 用户机构关系（unitCode, topUnit等） 更新用户时必须包含： - userInfo.userCode: 用户代码 - userInfo中其他要更新的字段 删除用户时必须包含： - userInfo.userCode: 用户代码 - force: 是否物理删除',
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
