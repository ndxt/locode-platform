import { COMPONENT_CONTRACT_V1_VERSION } from '../../types/contract';
import { type GatewayNodeContract, getFocusedProps } from './shared';

export const createFlowContract: GatewayNodeContract = {
  componentType: 'Gateway.CreateFlow',
  nodeType: 'create-flow',
  displayNameKey: '创建流程',
  category: 'gateway-workflow',
  icon: 'Plus',
  color: '#3b82f6',
  description: '创建新流程实例',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'flowId', label: '流程 ID', dataType: 'string' }],
  },
};

export const submitFlowContract: GatewayNodeContract = {
  componentType: 'Gateway.SubmitFlow',
  nodeType: 'submit-flow',
  displayNameKey: '提交流程',
  category: 'gateway-workflow',
  icon: 'Check',
  color: '#22c55e',
  description: '提交流程实例',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'flowId', label: '流程 ID', dataType: 'string' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};

export const taskListContract: GatewayNodeContract = {
  componentType: 'Gateway.TaskList',
  nodeType: 'task-list',
  displayNameKey: '任务列表',
  category: 'gateway-workflow',
  icon: 'List',
  color: '#3b82f6',
  description: '获取任务列表',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'tasks', label: '任务列表', dataType: 'array' }],
  },
};

export const taskManagerContract: GatewayNodeContract = {
  componentType: 'Gateway.TaskManager',
  nodeType: 'task-manager',
  displayNameKey: '任务管理',
  category: 'gateway-workflow',
  icon: 'Settings',
  color: '#64748b',
  description: '管理任务',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'task', label: '任务', dataType: 'object' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};

export const flowRuntimeContract: GatewayNodeContract = {
  componentType: 'Gateway.FlowRuntime',
  nodeType: 'flow-runtime',
  displayNameKey: '流程运行时',
  category: 'gateway-workflow',
  icon: 'Play',
  color: '#10b981',
  description: '流程运行时操作',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'flowId', label: '流程 ID', dataType: 'string' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};

export const flowStatusContract: GatewayNodeContract = {
  componentType: 'Gateway.FlowStatus',
  nodeType: 'flow-status',
  displayNameKey: '流程状态',
  category: 'gateway-workflow',
  icon: 'Activity',
  color: '#f59e0b',
  description: '获取流程状态',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'flowId', label: '流程 ID', dataType: 'string' }],
    outputs: [{ id: 'status', label: '状态', dataType: 'object' }],
  },
};

export const flowDispatchContract: GatewayNodeContract = {
  componentType: 'Gateway.FlowDispatch',
  nodeType: 'flow-dispatch',
  displayNameKey: '流程分发',
  category: 'gateway-workflow',
  icon: 'Share2',
  color: '#8b5cf6',
  description: '流程分发',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'flowId', label: '流程 ID', dataType: 'string' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};

// ---------------------------------------------------------------------------
// System Contracts
// ---------------------------------------------------------------------------
