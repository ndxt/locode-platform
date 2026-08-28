import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  booleanProp,
  datetimeProp,
  enumOption,
  enumProp,
  mapTableProp,
  propEntry,
  textProp,
  typedValueSetter,
} from '../props';

export const taskManagerProps: ContractProps = [
  propEntry(
    'taskType',
    enumProp(
      'moveTask | createRelegate | updateRelegate | changeRelegateValid | batchRelegateByModule | listGrantee | listGrantor | listRelegates | deleteRelegate | urge',
      [
        enumOption('createRelegate', '新建任务委托'),
        enumOption('updateRelegate', '修改任务委托'),
        enumOption('changeRelegateValid', '启用/停用任务委托'),
        enumOption('batchRelegateByModule', '按模块批量委托'),
        enumOption('listGrantee', '查询被委托人'),
        enumOption('listGrantor', '查询委托人'),
        enumOption('listRelegates', '委托管理列表'),
        enumOption('deleteRelegate', '删除任务委托'),
        enumOption('moveTask', '任务转移'),
        enumOption('urge', '催办待办'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'nodeInstId',
    textProp('待办节点实例ID（urge 必填）', {
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
      dependsOn: { field: 'taskType', value: 'urge' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'urgeUserCode',
    textProp('催办人代码（urge 可选，缺省当前用户）', {
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
      dependsOn: { field: 'taskType', value: 'urge' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'fromUserCode',
    textProp('原任务处理人代码（moveTask）', {
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
      dependsOn: { field: 'taskType', value: 'moveTask' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'toUserCode',
    textProp('新任务处理人代码（moveTask）', {
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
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
    'grantor',
    textProp('委托人代码（createRelegate/listGrantor/deleteRelegate）', {
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
      dependsOn: {
        field: 'taskType',
        op: 'in',
        values: [
          'createRelegate',
          'updateRelegate',
          'batchRelegateByModule',
          'listGrantor',
          'deleteRelegate',
        ],
      },
    }),
  ),
  propEntry(
    'grantee',
    textProp('受委托人代码（createRelegate/listGrantee/deleteRelegate）', {
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
      dependsOn: {
        field: 'taskType',
        op: 'in',
        values: [
          'createRelegate',
          'updateRelegate',
          'batchRelegateByModule',
          'listGrantee',
          'deleteRelegate',
        ],
      },
    }),
  ),
  propEntry(
    'unitCode',
    textProp('机构代码过滤（moveTask/createRelegate）', {
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
      dependsOn: {
        field: 'taskType',
        op: 'in',
        values: ['moveTask', 'createRelegate', 'updateRelegate', 'batchRelegateByModule'],
      },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'applicationId',
    textProp('应用ID过滤（moveTask）（可选，isAllApp=false时默认当前应用）', {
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
    'moduleId',
    textProp('业务模块ID（createRelegate）', {
      setter: typedValueSetter({ valueKinds: ['constant', 'template'] }),
      dependsOn: { field: 'taskType', value: 'createRelegate' },
    }),
  ),
  propEntry(
    'roleType',
    textProp('角色类型（createRelegate/updateRelegate/batchRelegateByModule）', {
      setter: typedValueSetter({ valueKinds: ['constant', 'template'] }),
      dependsOn: {
        field: 'taskType',
        op: 'in',
        values: ['createRelegate', 'updateRelegate', 'batchRelegateByModule'],
      },
    }),
  ),
  propEntry(
    'roleCode',
    textProp('角色代码（createRelegate/updateRelegate/batchRelegateByModule）', {
      setter: typedValueSetter({ valueKinds: ['constant', 'template'] }),
      dependsOn: {
        field: 'taskType',
        op: 'in',
        values: ['createRelegate', 'updateRelegate', 'batchRelegateByModule'],
      },
    }),
  ),
  propEntry(
    'expireTime',
    datetimeProp('委托过期时间（createRelegate/updateRelegate/batchRelegateByModule）', {
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
      dependsOn: {
        field: 'taskType',
        op: 'in',
        values: ['createRelegate', 'updateRelegate', 'batchRelegateByModule'],
      },
    }),
  ),
  propEntry(
    'relegateStatus',
    textProp(
      '委托状态（createRelegate/updateRelegate/batchRelegateByModule 可选默认T；changeRelegateValid 必填；T生效/F失效）',
      {
        setter: typedValueSetter({ valueKinds: ['constant', 'template'] }),
        dependsOn: {
          field: 'taskType',
          op: 'in',
          values: [
            'createRelegate',
            'updateRelegate',
            'changeRelegateValid',
            'batchRelegateByModule',
          ],
        },
      },
    ),
  ),

  propEntry(
    'grantDesc',
    textProp('委托描述（createRelegate/updateRelegate/batchRelegateByModule）', {
      dependsOn: {
        field: 'taskType',
        op: 'in',
        values: ['createRelegate', 'updateRelegate', 'batchRelegateByModule'],
      },
    }),
  ),
  propEntry(
    'relegateId',
    textProp('委托ID（updateRelegate/changeRelegateValid/deleteRelegate）', {
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
      dependsOn: {
        field: 'taskType',
        op: 'in',
        values: ['updateRelegate', 'changeRelegateValid', 'deleteRelegate'],
      },
    }),
  ),
  propEntry(
    'flowCode',
    textProp('流程代码过滤（moveTask）', {
      setter: typedValueSetter({ valueKinds: ['constant', 'template'] }),
      dependsOn: { field: 'taskType', value: 'moveTask' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'flowOptId',
    textProp('流程业务主键过滤（moveTask）', {
      setter: typedValueSetter({ valueKinds: ['constant', 'template'] }),
      dependsOn: { field: 'taskType', value: 'moveTask' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'flowInstId',
    textProp('流程实例ID过滤（moveTask）', {
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
      dependsOn: { field: 'taskType', value: 'moveTask' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'flowOptTag',
    textProp('流程业务标签过滤（moveTask）', {
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
      dependsOn: { field: 'taskType', value: 'moveTask' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'relateType',
    enumProp(
      '关联类型（batchRelegateByModule，默认module）',
      [enumOption('module', '指定模块'), enumOption('all', '应用全部模块')],
      {
        default: 'module',
        setter: 'enum',
        dependsOn: { field: 'taskType', value: 'batchRelegateByModule' },
        resetOnHidden: 'default',
      },
    ),
  ),
  propEntry('moduleIds', {
    type: 'array',
    default: [],
    description: '模块ID列表（batchRelegateByModule，relateType=module 时必填，可多选）',
    dependsOn: { field: 'taskType', value: 'batchRelegateByModule' },
    resetOnHidden: 'default',
  }),
  propEntry(
    'queryParams',
    mapTableProp(
      '查询过滤条件（listGrantee/listGrantor/listRelegates 分页 pageNo/pageSize 等）',
      '参数名',
      '参数值',
    ),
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
