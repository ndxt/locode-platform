import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, booleanProp, enumProp, enumOption, typedValueProp } from '../props';

export const taskManagerProps: ContractProps = [
  propEntry(
    'taskType',
    enumProp(
      'moveTask | createRelegate | listGrantee | listGrantor | deleteRelegate',
      [
        enumOption('moveTask', 'moveTask'),
        enumOption('createRelegate', 'createRelegate'),
        enumOption('listGrantee', 'listGrantee'),
        enumOption('listGrantor', 'listGrantor'),
        enumOption('deleteRelegate', 'deleteRelegate'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'fromUserCode',
    textProp('原任务处理人代码（moveTask）', {
      default: '',
      dependsOn: { field: 'taskType', value: 'moveTask' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'toUserCode',
    textProp('新任务处理人代码（moveTask）', {
      default: '',
      dependsOn: { field: 'taskType', value: 'moveTask' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'isAllApp',
    booleanProp('是否包含所有应用（moveTask）', {
      default: false,
      dependsOn: { field: 'taskType', value: 'moveTask' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'unitCode',
    textProp('机构代码过滤（moveTask/createRelegate）', {
      default: '',
      dependsOn: { field: 'taskType', op: 'in', values: ['moveTask', 'createRelegate'] },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'flowCode',
    textProp('流程代码过滤（moveTask）', {
      default: '',
      dependsOn: { field: 'taskType', value: 'moveTask' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'flowOptId',
    textProp('流程业务主键过滤（moveTask）', {
      default: '',
      dependsOn: { field: 'taskType', value: 'moveTask' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'flowOptTag',
    textProp('流程业务标签过滤（moveTask）', {
      default: '',
      dependsOn: { field: 'taskType', value: 'moveTask' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'flowInstId',
    textProp('流程实例ID过滤（moveTask）', {
      default: '',
      dependsOn: { field: 'taskType', value: 'moveTask' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'applicationId',
    textProp('应用ID过滤（moveTask）（可选，isAllApp=false时默认当前应用）', {
      default: '',
      dependsOn: {
        all: [
          { field: 'taskType', value: 'moveTask' },
          { field: 'isAllApp', op: 'falsy' },
        ],
      },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'grantor',
    textProp('委托人代码（createRelegate/listGrantor/deleteRelegate）', {
      default: '',
      dependsOn: {
        field: 'taskType',
        op: 'in',
        values: ['createRelegate', 'listGrantor', 'deleteRelegate'],
      },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'grantee',
    textProp('受委托人代码（createRelegate/listGrantee/deleteRelegate）', {
      default: '',
      dependsOn: {
        field: 'taskType',
        op: 'in',
        values: ['createRelegate', 'listGrantee', 'deleteRelegate'],
      },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'expireTime',
    textProp('委托过期时间（createRelegate）', {
      default: '',
      dependsOn: { field: 'taskType', value: 'createRelegate' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'roleType',
    textProp('角色类型（createRelegate）', {
      default: '',
      dependsOn: { field: 'taskType', value: 'createRelegate' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'roleCode',
    textProp('角色代码（createRelegate）', {
      default: '',
      dependsOn: { field: 'taskType', value: 'createRelegate' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'moduleId',
    textProp('业务模块ID（createRelegate）', {
      default: '',
      dependsOn: { field: 'taskType', value: 'createRelegate' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'relegateStatus',
    textProp('委托状态（createRelegate）', {
      default: '',
      dependsOn: { field: 'taskType', value: 'createRelegate' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'grantDesc',
    textProp('委托描述（createRelegate）', {
      default: '',
      dependsOn: { field: 'taskType', value: 'createRelegate' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'relegateId',
    textProp('委托ID（deleteRelegate）', {
      default: '',
      dependsOn: { field: 'taskType', value: 'deleteRelegate' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'queryParams',
    typedValueProp('查询过滤条件', {
      valueKinds: [
        'constant',
        'template',
        'variable',
        'json-string',
        'json-string-template',
        'list-as-map',
      ],
      defaultValue: { __type__: 'list-as-map', value: [] },
      columns: [
        { key: 'key', label: 'key', prop: textProp('pageNo', { default: '' }) },
        { key: 'value', label: 'value', prop: textProp('1', { default: '' }) },
      ],
    }),
  ),
];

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
