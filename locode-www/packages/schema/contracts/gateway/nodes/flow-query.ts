import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  booleanProp,
  enumOption,
  enumProp,
  mapTableProp,
  numberProp,
  propEntry,
  typedValueSetter,
} from '../props';

export const flowQueryProps: ContractProps = [
  propEntry(
    'queryType',
    enumProp(
      '查询对象：流程实例、流程节点实例（待办）或可启动的正式流程定义',
      [
        enumOption('flow', '流程实例'),
        enumOption('node', '流程节点（待办）'),
        enumOption('definition', '正式流程定义'),
      ],
      { default: 'flow', setter: 'enum' },
    ),
  ),
  propEntry(
    'queryParams',
    mapTableProp(
      '查询条件；租户 topUnit 由运行上下文强制提供。支持时间、应用、业务、节点、状态、部门和用户等条件。definition 使用 flowCode、可选 flowVersion（0/省略为最新版本）、moduleId；应用和模块范围来自当前接口，默认返回 1 条可启动的正式版本摘要。includeDefinition=true 在记录的 definition 中附带同一版本的原生 firstNodeId、nodeList、transList 和归属字段；查询的 flowVersion 只选择读取的定义版本。create-flow 未指定 optParams.flowVersion 时启动最新正式版本，显式正数则启动指定版本；不自动固定查询版本或混用不同版本的节点ID',
      '条件名',
      '条件值',
      {
        setter: {
          valueKinds: ['constant', 'template', 'variable'],
          mapTableLayout: 'table',
        },
      },
    ),
  ),
  propEntry(
    'sortField',
    enumProp(
      '排序字段',
      [
        enumOption('createTime', '创建时间'),
        enumOption('lastUpdateTime', '最后更新时间'),
        enumOption('flowInstId', '流程实例ID'),
        enumOption('flowCode', '流程代码'),
        enumOption('flowOptName', '业务名称'),
        enumOption('applicationId', '应用'),
        enumOption('unitCode', '部门'),
        enumOption('userCode', '用户'),
        enumOption('nodeInstId', '节点实例ID', {
          dependsOn: { field: 'queryType', value: 'node' },
        }),
        enumOption('nodeCode', '节点代码', {
          dependsOn: { field: 'queryType', value: 'node' },
        }),
        enumOption('nodeName', '节点名称', {
          dependsOn: { field: 'queryType', value: 'node' },
        }),
        enumOption('nodeState', '节点状态', {
          dependsOn: { field: 'queryType', value: 'node' },
        }),
        enumOption('instState', '流程状态', {
          dependsOn: { field: 'queryType', value: 'flow' },
        }),
      ],
      { default: 'createTime', setter: 'enum' },
    ),
  ),
  propEntry(
    'sortOrder',
    enumProp('排序方向', [enumOption('asc', '升序'), enumOption('desc', '降序')], {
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
      "flow/node/definition：false 时节点数据集根为 JSONArray，内部脚本可对 bizModel.getDataSet('node_query') 使用 Array.isArray、length、索引和 map；true 时内部数据集为 Java PageQueryResult，脚本先取 var q = bizModel.getDataSet('node_query')，列表用 q.getObjList()，分页用 q.getPageDesc().getTotalRows()、q.getPageDesc().getPageNo() 和 q.getPageDesc().getPageSize()。内部不要读取 q.objList/q.pageDesc；只有 HTTP 序列化后的 JSON 才使用 {objList,pageDesc} 字段（node_query 替换为实际节点 ID）",
      { default: false },
    ),
  ),
];

export const flowQueryContract: GatewayNodeContract = {
  componentType: 'Gateway.FlowQuery',
  nodeType: 'flow-query',
  displayNameKey: '流程查询',
  category: 'gateway-workflow',
  icon: 'Search',
  color: '#3b82f6',
  description: '按时间、应用、业务、节点和状态等条件查询当前租户的流程实例或节点',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: flowQueryProps,
  ports: {
    inputs: [
      {
        id: 'input',
        label: '执行输入',
        dataType: 'any',
        description: '确定执行先后；queryType 和 queryParams 从 config 读取',
      },
    ],
    outputs: [
      {
        id: 'records',
        label: '查询结果（数组或分页对象）',
        dataType: 'any',
        description:
          'records 是连线端口名，不是数据集包装字段；false 时为根数组，true 时内部 Java PageQueryResult 用 getObjList()/getPageDesc()，HTTP JSON 才为 {objList,pageDesc}；不使用节点 ID.records，不把 JavaBean 当普通 JSON 对象或用 JSON.parse 整体转换',
      },
    ],
  },
};
