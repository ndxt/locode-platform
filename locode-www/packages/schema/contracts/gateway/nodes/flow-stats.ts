import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { enumOption, enumProp, mapTableProp, propEntry } from '../props';

export const flowStatsProps: ContractProps = [
  propEntry(
    'statsType',
    enumProp(
      '统计对象：流程实例或流程节点实例（待办）',
      [enumOption('flow', '流程实例'), enumOption('node', '流程节点（待办）')],
      { default: 'flow', setter: 'enum' },
    ),
  ),
  propEntry(
    'queryParams',
    mapTableProp(
      '统计过滤条件；租户 topUnit 由运行上下文强制提供，条件语义与流程查询组件一致',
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
  propEntry('groupBy', {
    type: 'array',
    default: [],
    enum: [
      enumOption('flowCode', '业务/流程'),
      enumOption('flowOptTag', '业务标签'),
      enumOption('applicationId', '应用'),
      enumOption('moduleId', '业务模块'),
      enumOption('unitCode', '部门'),
      enumOption('state', '状态'),
      enumOption('nodeCode', '节点代码', {
        dependsOn: { field: 'statsType', value: 'node' },
      }),
      enumOption('nodeName', '节点名称', {
        dependsOn: { field: 'statsType', value: 'node' },
      }),
      enumOption('createYear', '创建年份'),
      enumOption('createMonth', '创建年月'),
      enumOption('createDay', '创建日期'),
    ],
    description: '分组字段；可多选。留空时返回满足条件的总数，统计值字段为 total',
    setter: { type: 'enumList' },
  }),
];

export const flowStatsContract: GatewayNodeContract = {
  componentType: 'Gateway.FlowStats',
  nodeType: 'flow-stats',
  displayNameKey: '流程统计',
  category: 'gateway-workflow',
  icon: 'BarChart2',
  color: '#8b5cf6',
  description: '按业务、时间、节点、状态、应用和部门统计当前租户的流程或节点数量',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: flowStatsProps,
  ports: {
    inputs: [{ id: 'params', label: '统计条件', dataType: 'object' }],
    outputs: [{ id: 'stats', label: '统计结果', dataType: 'array' }],
  },
};
