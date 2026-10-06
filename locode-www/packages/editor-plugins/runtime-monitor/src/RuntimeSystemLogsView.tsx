import { useCallback } from 'react';
import { getPluginBackendAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import {
  AdminSystemLogView,
  getAdminPageModule,
  type AdminHostAction,
} from '@shenbi/editor-plugin-admin';
import { invokeRuntimeSystemLogAction } from './runtime-logs-api';

export function RuntimeSystemLogsView({ context }: { context: PluginContext }) {
  const pageModule = getAdminPageModule('admin.system.log');
  const backend = getPluginBackendAccess(context);
  const invoke = useCallback(
    (action: AdminHostAction, params?: Record<string, unknown>) =>
      invokeRuntimeSystemLogAction(context, action, params),
    [context],
  );
  if (!pageModule) return null;
  return (
    <AdminSystemLogView
      key={`${backend.topUnit ?? ''}:${backend.applicationId ?? ''}`}
      viewId="admin.system.log"
      pageModule={pageModule}
      pluginContext={context}
      readOnly
      invokeHostAction={invoke}
    />
  );
}
