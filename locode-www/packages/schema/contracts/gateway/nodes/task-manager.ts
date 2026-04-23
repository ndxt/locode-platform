import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const taskManagerProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'taskType',
    description: 'moveTask | createRelegate | listGrantee | listGrantor | deleteRelegate',
    kind: 'enum',
    values: ['moveTask', 'createRelegate', 'listGrantee', 'listGrantor', 'deleteRelegate'],
  },
  {
    key: 'fromUserCode',
    description: '原任务处理人代码（moveTask）',
  },
  {
    key: 'toUserCode',
    description: '新任务处理人代码（moveTask）',
  },
  {
    key: 'isAllApp',
    description: '是否包含所有应用（moveTask）',
  },
  {
    key: 'unitCode',
    description: '机构代码过滤（moveTask/createRelegate）',
  },
  {
    key: 'flowCode',
    description: '流程代码过滤（moveTask）',
  },
  {
    key: 'flowOptId',
    description: '流程业务主键过滤（moveTask）',
  },
  {
    key: 'flowOptTag',
    description: '流程业务标签过滤（moveTask）',
  },
  {
    key: 'flowInstId',
    description: '流程实例ID过滤（moveTask）',
  },
  {
    key: 'applicationId',
    description: '应用ID过滤（moveTask）（可选，isAllApp=false时默认当前应用）',
  },
  {
    key: 'grantor',
    description: '委托人代码（createRelegate/listGrantor/deleteRelegate）',
  },
  {
    key: 'grantee',
    description: '受委托人代码（createRelegate/listGrantee/deleteRelegate）',
  },
  {
    key: 'expireTime',
    description: '委托过期时间（createRelegate）',
  },
  {
    key: 'roleType',
    description: '角色类型（createRelegate）',
  },
  {
    key: 'roleCode',
    description: '角色代码（createRelegate）',
  },
  {
    key: 'moduleId',
    description: '业务模块ID（createRelegate）',
  },
  {
    key: 'relegateStatus',
    description: '委托状态（createRelegate）',
  },
  {
    key: 'grantDesc',
    description: '委托描述（createRelegate）',
  },
  {
    key: 'relegateId',
    description: '委托ID（deleteRelegate）',
  },
  {
    key: 'queryParams',
    description: '查询过滤条件',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: 'pageNo',
      },
      {
        key: 'value',
        label: 'value',
        description: '1',
      },
    ],
  },
]);

export const taskManagerContract: GatewayNodeContract = {
  componentType: 'Gateway.TaskManager',
  nodeType: 'task-manager',
  displayNameKey: '任务管理',
  category: 'gateway-workflow',
  icon: 'Settings',
  color: '#64748b',
  description: '管理任务',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: taskManagerProps,
  ports: {
    inputs: [{ id: 'task', label: '任务', dataType: 'object' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
