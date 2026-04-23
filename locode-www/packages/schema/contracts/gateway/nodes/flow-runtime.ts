import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const flowRuntimeProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'setType',
    description: 'byFlow | byNode',
    kind: 'enum',
    values: ['byFlow', 'byNode'],
  },
  {
    key: 'flowInstId',
    description: '流程实例ID（setType=byFlow必填）',
    required: true,
  },
  {
    key: 'nodeInstId',
    description: '节点实例ID（setType=byNode必填）',
    required: true,
  },
  {
    key: 'flowVariable',
    description: '流程变量，value为空则删除对应变量',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: '变量名',
      },
      {
        key: 'value',
        label: 'value',
        description: '变量值或数组',
      },
    ],
  },
  {
    key: 'flowTeam',
    description: '流程角色人员，value为空则删除对应角色',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: '角色代码',
      },
      {
        key: 'value',
        label: 'value',
        description: '人员代码或数组',
      },
    ],
  },
  {
    key: 'flowOrganize',
    description: '流程机构角色，value为空则删除对应机构角色',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: '机构角色',
      },
      {
        key: 'value',
        label: 'value',
        description: '机构代码或数组',
      },
    ],
  },
]);

export const flowRuntimeContract: GatewayNodeContract = {
  componentType: 'Gateway.FlowRuntime',
  nodeType: 'flow-runtime',
  displayNameKey: '流程运行时',
  category: 'gateway-workflow',
  icon: 'Play',
  color: '#10b981',
  description: '流程运行时操作',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: flowRuntimeProps,
  ports: {
    inputs: [{ id: 'flowId', label: '流程 ID', dataType: 'string' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
