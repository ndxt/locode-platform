export function getPluginDocumentAccess(context) {
  return {
    getSchema: () => context.document?.getSchema?.(),
    replaceSchema: (schema) => {
      if (context.document?.replaceSchema) {
        context.document.replaceSchema(schema);
        return true;
      }
      return false;
    },
    patchSelectedNode: context.document?.patchSelectedNode,
    subscribe: (listener) => context.document?.subscribe?.(listener),
  };
}
export function getPluginSelectionAccess(context) {
  return {
    getSelectedNode: () => context.selection?.getSelectedNode?.(),
    getSelectedNodeId: () =>
      context.selection?.getSelectedNodeId?.() ?? context.selection?.getSelectedNode?.()?.id,
    subscribe: (listener) => context.selection?.subscribe?.(listener),
  };
}
export function getPluginCommandAccess(context) {
  return {
    canExecute: () => Boolean(context.commands?.execute),
    execute: (commandId, payload) => context.commands?.execute(commandId, payload),
  };
}
export function getPluginFeedbackAccess(context) {
  return {
    notifications: context.notifications,
    dialogs: context.dialogs,
  };
}
export function getPluginWorkspaceAccess(context) {
  return {
    getWorkspaceId: () => context.workspace?.getWorkspaceId(),
  };
}
export function getPluginStorageAccess(context) {
  return {
    persistence: context.persistence,
    filesystem: context.filesystem,
  };
}
export function getPluginBackendAccess(context) {
  return {
    applicationId: context.backend?.applicationId,
    topUnit: context.backend?.topUnit,
    userCode: context.backend?.userCode,
    canRequest: () => Boolean(context.backend?.request),
    request: (path, options) => context.backend?.request(path, options),
  };
}
