import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {
  booleanProp,
  enumOption,
  enumProp,
  expressionStringProp,
  mapTableProp,
  objectListProp,
  propEntry,
  textProp,
} from '../props';

export const taskListProps: ContractProps = [
  propEntry(
    'taskType',
    enumProp(
      'static | grantor | dynamic | staticGrantor | all | nodeOperators | unit',
      [
        enumOption('static', 'static'),
        enumOption('grantor', 'grantor'),
        enumOption('dynamic', 'dynamic'),
        enumOption('staticGrantor', 'staticGrantor'),
        enumOption('all', 'all'),
        enumOption('nodeOperators', 'nodeOperators'),
        enumOption('unit', 'unit'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry('queryParams', mapTableProp('查询过滤条件', '参数名', '参数值')),
  propEntry(
    'paramList',
    objectListProp(
      '额外过滤参数列表',
      [
        { key: 'fieldName', label: '字段名', prop: textProp('字段名', { default: '' }) },
        {
          key: 'fieldValue',
          label: '字段值',
          prop: expressionStringProp('字段值'),
        },
      ],
      { fieldName: '', fieldValue: '' },
    ),
  ),
  propEntry('sortField', textProp('排序字段', { default: 'createTime' })),
  propEntry(
    'sortOrder',
    enumProp('排序方向', [enumOption('asc', 'asc'), enumOption('desc', 'desc')], {
      default: 'desc',
      setter: 'enum',
    }),
  ),
  propEntry('isReturnPageInfo', booleanProp('是否返回分页信息', { default: false })),
];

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
