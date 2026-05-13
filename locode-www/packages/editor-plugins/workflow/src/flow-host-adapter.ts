import type { CanvasRendererRenderContext, PluginContext } from '@shenbi/editor-plugin-api';
import { getPluginFeedbackAccess, getPluginStorageAccess } from '@shenbi/editor-plugin-api';
import type {
  FlowDocumentSchema,
  FlowInstanceGraphResult,
  FlowInstanceNodeProgressPayload,
  FlowInstanceNodeProgressResult,
  FlowOrganize,
  FlowRole,
  FlowStage,
  FlowVariable,
} from './types';

export const FLOW_HOST_COMMAND_IDS = {
  getModuleContext: 'locode.flow.getModuleContext',
  listInsideUnitExpressions: 'locode.flow.listInsideUnitExpressions',
  listRoleTypes: 'locode.flow.listRoleTypes',
  listRolesByType: 'locode.flow.listRolesByType',
  listSystemRoles: 'locode.flow.listSystemRoles',
  listVariables: 'locode.flow.listVariables',
  createVariable: 'locode.flow.createVariable',
  updateVariable: 'locode.flow.updateVariable',
  deleteVariable: 'locode.flow.deleteVariable',
  listStages: 'locode.flow.listStages',
  createStage: 'locode.flow.createStage',
  updateStage: 'locode.flow.updateStage',
  deleteStage: 'locode.flow.deleteStage',
  listRoles: 'locode.flow.listRoles',
  createRole: 'locode.flow.createRole',
  updateRole: 'locode.flow.updateRole',
  deleteRole: 'locode.flow.deleteRole',
  listOrganizes: 'locode.flow.listOrganizes',
  createOrganize: 'locode.flow.createOrganize',
  updateOrganize: 'locode.flow.updateOrganize',
  deleteOrganize: 'locode.flow.deleteOrganize',
  getInstanceGraph: 'locode.flow.getInstanceGraph',
  getNodeProgress: 'locode.flow.getNodeProgress',
} as const;

export interface FlowHostContext {
  applicationId?: string;
  moduleId?: string;
  disabledReason?: string;
}

export interface FlowHostDeletePayload {
  code: string;
}

export interface FlowHostRoleTypePayload {
  roleType: string;
}

export type FlowHostCommandMap = {
  [FLOW_HOST_COMMAND_IDS.getModuleContext]: {
    payload: undefined;
    result: FlowHostContext;
  };
  [FLOW_HOST_COMMAND_IDS.listInsideUnitExpressions]: {
    payload: undefined;
    result: Record<string, string>;
  };
  [FLOW_HOST_COMMAND_IDS.listRoleTypes]: {
    payload: undefined;
    result: Record<string, string>;
  };
  [FLOW_HOST_COMMAND_IDS.listRolesByType]: {
    payload: FlowHostRoleTypePayload;
    result: Record<string, string>;
  };
  [FLOW_HOST_COMMAND_IDS.listSystemRoles]: {
    payload: undefined;
    result: Record<string, string>;
  };
  [FLOW_HOST_COMMAND_IDS.listVariables]: {
    payload: undefined;
    result: FlowVariable[];
  };
  [FLOW_HOST_COMMAND_IDS.createVariable]: {
    payload: Omit<FlowVariable, 'moduleId'>;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.updateVariable]: {
    payload: Omit<FlowVariable, 'moduleId'>;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.deleteVariable]: {
    payload: FlowHostDeletePayload;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.listStages]: {
    payload: undefined;
    result: FlowStage[];
  };
  [FLOW_HOST_COMMAND_IDS.createStage]: {
    payload: Omit<FlowStage, 'moduleId'>;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.updateStage]: {
    payload: Omit<FlowStage, 'moduleId'>;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.deleteStage]: {
    payload: FlowHostDeletePayload;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.listRoles]: {
    payload: undefined;
    result: FlowRole[];
  };
  [FLOW_HOST_COMMAND_IDS.createRole]: {
    payload: Omit<FlowRole, 'moduleId'>;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.updateRole]: {
    payload: Omit<FlowRole, 'moduleId'>;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.deleteRole]: {
    payload: FlowHostDeletePayload;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.listOrganizes]: {
    payload: undefined;
    result: FlowOrganize[];
  };
  [FLOW_HOST_COMMAND_IDS.createOrganize]: {
    payload: Omit<FlowOrganize, 'moduleId'>;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.updateOrganize]: {
    payload: Omit<FlowOrganize, 'moduleId'>;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.deleteOrganize]: {
    payload: FlowHostDeletePayload;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.getInstanceGraph]: {
    payload: { flowInstId: string; flowCode?: string | undefined };
    result: FlowInstanceGraphResult;
  };
  [FLOW_HOST_COMMAND_IDS.getNodeProgress]: {
    payload: FlowInstanceNodeProgressPayload;
    result: FlowInstanceNodeProgressResult;
  };
};

export type FlowHostCommandId = keyof FlowHostCommandMap;

export async function executeFlowHostCommand<TCommandId extends FlowHostCommandId>(
  pluginContext: PluginContext | undefined,
  commandId: TCommandId,
  payload: FlowHostCommandMap[TCommandId]['payload'],
): Promise<FlowHostCommandMap[TCommandId]['result']> {
  const execute = pluginContext?.commands?.execute;
  if (!execute) {
    throw new Error('当前宿主未提供流程管理命令能力');
  }
  return await execute(commandId, payload) as FlowHostCommandMap[TCommandId]['result'];
}

export interface FlowHostAdapter {
  fileId: string;
  fileName: string;
  loadDocument: () => Promise<Record<string, unknown> | undefined>;
  saveDocument: (document: FlowDocumentSchema) => Promise<void>;
  notifyError: (message: string) => void;
}

function stripFlowFileExtension(fileName: string): string {
  return fileName.replace(/\.flow(\.json)?$/i, '').trim() || fileName;
}

export function createFlowHostAdapter(
  context: CanvasRendererRenderContext,
): FlowHostAdapter | undefined {
  const pluginContext = context.environment.pluginContext;
  const filesystem = pluginContext
    ? getPluginStorageAccess(pluginContext).filesystem
    : undefined;
  const fileId = context.file.id;
  if (!filesystem || !fileId) {
    return undefined;
  }

  const notifications = pluginContext
    ? getPluginFeedbackAccess(pluginContext).notifications
    : undefined;
  const fileName = context.file.name
    ? stripFlowFileExtension(context.file.name)
    : 'Workflow';

  return {
    fileId,
    fileName,
    loadDocument: async () => {
      return await filesystem.readFile(fileId);
    },
    saveDocument: async (document) => {
      await filesystem.writeFile(fileId, document as unknown as Record<string, unknown>);
    },
    notifyError: (message: string) => {
      notifications?.error?.(message);
    },
  };
}
