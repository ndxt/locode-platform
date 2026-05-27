import type { PluginContext } from '@shenbi/editor-plugin-api';
import { executeFlowHostCommand, FLOW_HOST_COMMAND_IDS } from '../flow-host-adapter';
import type { FlowContextSnapshot, FlowHostContext } from '../types';

const contextSnapshotCache = new Map<string, FlowContextSnapshot>();
const contextSnapshotInflight = new Map<string, Promise<FlowContextSnapshot>>();
const contextSnapshotListeners = new Set<
  (moduleId: string, snapshot: FlowContextSnapshot) => void
>();
const moduleContextInflight = new WeakMap<
  NonNullable<PluginContext['commands']>['execute'],
  Promise<FlowHostContext>
>();

function cloneContextSnapshot(snapshot: FlowContextSnapshot): FlowContextSnapshot {
  return {
    variables: snapshot.variables.map((item) => ({ ...item })),
    stages: snapshot.stages.map((item) => ({ ...item })),
    roles: snapshot.roles.map((item) => ({ ...item })),
    organizes: snapshot.organizes.map((item) => ({ ...item })),
  };
}

export function invalidateFlowContextSnapshot(moduleId?: string | undefined): void {
  if (moduleId) {
    contextSnapshotCache.delete(moduleId);
    contextSnapshotInflight.delete(moduleId);
    return;
  }
  contextSnapshotCache.clear();
  contextSnapshotInflight.clear();
}

export function setFlowContextSnapshot(moduleId: string | undefined, snapshot: FlowContextSnapshot): void {
  const normalizedModuleId = moduleId?.trim();
  if (!normalizedModuleId) {
    return;
  }
  const nextSnapshot = cloneContextSnapshot(snapshot);
  contextSnapshotInflight.delete(normalizedModuleId);
  contextSnapshotCache.set(normalizedModuleId, nextSnapshot);
  for (const listener of contextSnapshotListeners) {
    listener(normalizedModuleId, cloneContextSnapshot(nextSnapshot));
  }
}

export function subscribeFlowContextSnapshot(
  listener: (moduleId: string, snapshot: FlowContextSnapshot) => void,
): () => void {
  contextSnapshotListeners.add(listener);
  return () => {
    contextSnapshotListeners.delete(listener);
  };
}

export async function loadFlowModuleContext(
  pluginContext: PluginContext | undefined,
  options?: { force?: boolean | undefined },
): Promise<FlowHostContext | undefined> {
  const execute = pluginContext?.commands?.execute;
  if (!execute) {
    return undefined;
  }
  if (!options?.force) {
    const inflight = moduleContextInflight.get(execute);
    if (inflight) {
      return { ...(await inflight) };
    }
  }

  const request = executeFlowHostCommand(
    pluginContext,
    FLOW_HOST_COMMAND_IDS.getModuleContext,
    undefined,
  );
  moduleContextInflight.set(execute, request);
  try {
    const context = await request;
    return { ...context };
  } finally {
    moduleContextInflight.delete(execute);
  }
}

export async function loadFlowContextSnapshot(
  pluginContext: PluginContext | undefined,
  options?: { force?: boolean | undefined },
): Promise<FlowContextSnapshot | undefined> {
  if (!pluginContext?.commands?.execute) {
    return undefined;
  }

  const moduleContext = await loadFlowModuleContext(pluginContext, options);
  if (!moduleContext) {
    return undefined;
  }
  const moduleId = moduleContext.moduleId?.trim();
  if (!moduleId) {
    return undefined;
  }

  if (!options?.force) {
    const cached = contextSnapshotCache.get(moduleId);
    if (cached) {
      return cloneContextSnapshot(cached);
    }
    const inflight = contextSnapshotInflight.get(moduleId);
    if (inflight) {
      return cloneContextSnapshot(await inflight);
    }
  }

  const request = Promise.all([
    executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listVariables, undefined),
    executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listStages, undefined),
    executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listRoles, undefined),
    executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listOrganizes, undefined),
  ]).then(([variables, stages, roles, organizes]) => ({
    variables: variables.map((item) => ({ ...item })),
    stages: stages.map((item) => ({ ...item })),
    roles: roles.map((item) => ({ ...item })),
    organizes: organizes.map((item) => ({ ...item })),
  }));

  contextSnapshotInflight.set(moduleId, request);
  try {
    const snapshot = await request;
    contextSnapshotCache.set(moduleId, cloneContextSnapshot(snapshot));
    return cloneContextSnapshot(snapshot);
  } finally {
    contextSnapshotInflight.delete(moduleId);
  }
}
