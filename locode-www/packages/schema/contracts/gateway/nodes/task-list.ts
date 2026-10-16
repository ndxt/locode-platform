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
  propEntry(
    'isReturnPageInfo',
    booleanProp(
      "常规任务查询：false 时节点数据集根为 JSONArray，内部脚本可对 bizModel.getDataSet('node_tasks') 使用 Array.isArray、length、索引和 map；true 时内部数据集为 Java PageQueryResult，脚本先取 var q = bizModel.getDataSet('node_tasks')，列表用 q.getObjList()，分页用 q.getPageDesc().getTotalRows()、q.getPageDesc().getPageNo() 和 q.getPageDesc().getPageSize()。内部不要读取 q.objList/q.pageDesc；只有 HTTP 序列化后的 JSON 才使用 {objList,pageDesc} 字段（node_tasks 替换为实际节点 ID）。taskType=nodeOperators 始终直接返回数组，isReturnPageInfo 不改变数组根；pageNo/pageSize 不参与分页，但仍须通过公共参数校验（pageNo>=1，1<=pageSize<=1000）；此时直接引用 node_tasks，不读取 node_tasks.objList",
      { default: false },
    ),
  ),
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
    outputs: [
      {
        id: 'tasks',
        label: '任务列表（数组或分页对象）',
        dataType: 'any',
        description:
          'tasks 是连线端口名，不是数据集包装字段；常规查询按 isReturnPageInfo 返回根数组或内部 Java PageQueryResult（getObjList()/getPageDesc()），HTTP JSON 才为 {objList,pageDesc}；nodeOperators 始终返回数组，不使用节点 ID.tasks，不把 JavaBean 当普通 JSON 对象或用 JSON.parse 整体转换',
      },
    ],
  },
};
