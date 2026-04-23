import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const taskListProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'taskType',
    description: 'static | grantor | dynamic | staticGrantor | all | nodeOperators | unit',
    kind: 'enum',
    values: ['static', 'grantor', 'dynamic', 'staticGrantor', 'all', 'nodeOperators', 'unit'],
  },
  {
    key: 'queryParams',
    description: '查询过滤条件',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: 'userCode',
      },
      {
        key: 'template',
        label: 'template',
        description: '#{session.userCode}',
      },
      {
        key: 'value',
        label: 'value',
        description: '常量值',
      },
    ],
  },
  {
    key: 'paramList',
    description: 'paramList 列表',
    kind: 'objectList',
    columns: [
      {
        key: 'fieldName',
        label: 'fieldName',
        description: 'flowInstId',
      },
      {
        key: 'fieldValue',
        label: 'fieldValue',
        description: '#{flowInstId}',
      },
    ],
    rowTemplate: {
      fieldName: '',
      fieldValue: '',
    },
  },
  {
    key: 'sortField',
    description: 'createTime',
  },
  {
    key: 'sortOrder',
    description: 'desc',
  },
  {
    key: 'isReturnPageInfo',
    description: 'true|false',
    kind: 'boolean',
    default: false,
  },
]);

export const taskListContract: GatewayNodeContract = {
  componentType: 'Gateway.TaskList',
  nodeType: 'task-list',
  displayNameKey: '任务列表',
  category: 'gateway-workflow',
  icon: 'List',
  color: '#3b82f6',
  description: '获取任务列表',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: taskListProps,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'tasks', label: '任务列表', dataType: 'array' }],
  },
};
