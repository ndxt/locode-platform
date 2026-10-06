import { workflowText } from './i18n';
import { getFlowInspectorState, getPublishedFlowDocument } from './flow-store';
import type { CanvasRendererRenderContext, PluginContext } from '@shenbi/editor-plugin-api';
import { getPluginFeedbackAccess, getPluginStorageAccess } from '@shenbi/editor-plugin-api';
import type { FlowHostAdapter, FlowHostCommandId, FlowHostCommandMap } from './types';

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
  listInstances: 'locode.flow.listInstances',
  createInstance: 'locode.flow.createInstance',
  deleteInstance: 'locode.flow.deleteInstance',
  deleteInstances: 'locode.flow.deleteInstances',
  suspendInstance: 'locode.flow.suspendInstance',
  activateInstance: 'locode.flow.activateInstance',
  stopInstance: 'locode.flow.stopInstance',
  restartInstance: 'locode.flow.restartInstance',
  updateInstance: 'locode.flow.updateInstance',
  listInstanceRoles: 'locode.flow.listInstanceRoles',
  createInstanceRole: 'locode.flow.createInstanceRole',
  deleteInstanceRole: 'locode.flow.deleteInstanceRole',
  listInstanceVariables: 'locode.flow.listInstanceVariables',
  saveInstanceVariable: 'locode.flow.saveInstanceVariable',
  deleteInstanceVariable: 'locode.flow.deleteInstanceVariable',
  listUsers: 'locode.flow.listUsers',
  listUnits: 'locode.flow.listUnits',
  getInstanceGraph: 'locode.flow.getInstanceGraph',
  listInstanceNodes: 'locode.flow.listInstanceNodes',
  getNodeProgress: 'locode.flow.getNodeProgress',
  listInstanceNodeOperators: 'locode.flow.listInstanceNodeOperators',
  updateInstanceNodeState: 'locode.flow.updateInstanceNodeState',
  listDeadLetters: 'locode.flow.listDeadLetters',
  resetNodeTimer: 'locode.flow.resetNodeTimer',
  rollbackInstanceNode: 'locode.flow.rollbackInstanceNode',
  resetInstanceNode: 'locode.flow.resetInstanceNode',
  submitInstanceNode: 'locode.flow.submitInstanceNode',
  moveInstanceNodeTasks: 'locode.flow.moveInstanceNodeTasks',
  listFlowLogs: 'locode.flow.listFlowLogs',
  listFlowWarnings: 'locode.flow.listFlowWarnings',
  listFlowUserLogs: 'locode.flow.listFlowUserLogs',
  listFlowNodeLogs: 'locode.flow.listFlowNodeLogs',
} as const;

export async function executeFlowHostCommand<TCommandId extends FlowHostCommandId>(
  pluginContext: PluginContext | undefined,
  commandId: TCommandId,
  payload: FlowHostCommandMap[TCommandId]['payload'],
  moduleId = getPublishedFlowDocument(getFlowInspectorState().fileId)?.attrs?.moduleId,
): Promise<FlowHostCommandMap[TCommandId]['result']> {
  const execute = pluginContext?.commands?.execute;
  if (!execute) {
    throw new Error(
      workflowText(
        'flowhostadapter.executeFlowHostCommand.theCurrentHostDoesNotProvideWorkflowManagement',
      ),
    );
  }
  return (await execute(commandId, {
    ...(payload && typeof payload === 'object' ? payload : {}),
    moduleId,
  })) as FlowHostCommandMap[TCommandId]['result'];
}

export function stripFlowFileExtension(fileName: string): string {
  return fileName.replace(/\.flow(\.json)?$/i, '').trim() || fileName;
}

export function createFlowHostAdapter(
  context: CanvasRendererRenderContext,
): FlowHostAdapter | undefined {
  const pluginContext = context.environment.pluginContext;
  const filesystem = pluginContext ? getPluginStorageAccess(pluginContext).filesystem : undefined;
  const fileId = context.file.id;
  if (!filesystem || !fileId) {
    return undefined;
  }

  const notifications = pluginContext
    ? getPluginFeedbackAccess(pluginContext).notifications
    : undefined;
  const fileName = context.file.name ? stripFlowFileExtension(context.file.name) : 'Workflow';

  return {
    fileId,
    fileName,
    loadDocument: async () => {
      const document = await filesystem.readFile(fileId);
      return typeof document === 'string' ? undefined : document;
    },
    saveDocument: async (document) => {
      await filesystem.writeFile(fileId, document as unknown as Record<string, unknown>);
    },
    notifyError: (message: string) => {
      notifications?.error?.(message);
    },
  };
}
