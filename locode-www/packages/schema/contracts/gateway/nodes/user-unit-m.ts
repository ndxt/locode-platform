import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, enumProp, enumOption, variableProp } from '../props';

export const userUnitMProps: ContractProps = [
  propEntry(
    'optType',
    enumProp(
      '操作类型：create(创建用户机构关系) | update(更新用户机构关系) | delete(删除用户机构关系)',
      [
        enumOption('create', '创建用户机构关系'),
        enumOption('update', '更新用户机构关系'),
        enumOption('delete', '删除用户机构关系'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'userUnit',
    variableProp(
      '-------------------------------------------------------------------------------------------------------------- 创建用户机构关系时必须包含： - userUnit: 用户机构关系信息（userCode, unitCode, userStation, userRank等） - topUnit 从上下文自动获取 更新用户机构关系时必须包含： - userUnit.userUnitId: 用户机构关系ID - userUnit中其他要更新的字段 删除用户机构关系时必须包含： - userUnit.userUnitId: 用户机构关系ID',
    ),
  ),
];

export const userUnitMContract: GatewayNodeContract = {
  componentType: 'Gateway.UserUnitM',
  nodeType: 'user-unit-m',
  displayNameKey: '用户单位管理',
  category: 'gateway-system',
  icon: 'UserCheck',
  color: '#8b5cf6',
  description: '管理用户单位',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: userUnitMProps,
  ports: {
    inputs: [{ id: 'data', label: '数据', dataType: 'object' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
