import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  booleanProp,
  enumOption,
  enumProp,
  mapTableProp,
  numberProp,
  propEntry,
  textProp,
  typedValueSetter,
} from '../props';

export const taskListProps: ContractProps = [
  propEntry(
    'taskType',
    enumProp(
      'static | grantor | dynamic | staticGrantor | all | complete | nodeOperators | unit',
      [
        enumOption('static', '静态待办'),
        enumOption('dynamic', '动态待办'),
        enumOption('grantor', '委托待办'),
        enumOption('staticGrantor', '静态+委托待办'),
        enumOption('all', '用户所有待办'),
        enumOption('complete', '用户已办列表'),
        enumOption('nodeOperators', '节点任务列表'),
        enumOption('unit', '机构待办列表'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'queryParams',
    mapTableProp(
      '查询过滤条件（static/grantor/dynamic/staticGrantor/all 必须包含 userCode；unit 需 unitCode 或 userCode 至少其一）',
      '参数名',
      '参数值',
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
  propEntry(
    'pageNo',
    numberProp('页码，默认1', {
      default: 1,
      setter: typedValueSetter({ valueKinds: ['constant', 'template', 'variable'] }),
    }),
  ),
  propEntry(
    'pageSize',
    numberProp('每页数量，默认20', {
      default: 20,
      setter: typedValueSetter({ valueKinds: ['constant', 'template', 'variable'] }),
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
