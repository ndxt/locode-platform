import { i18n } from './i18n';
import { defineEditorPlugin, type EditorPluginManifest } from '@shenbi/editor-plugin-api';
import type { McpBrowserWorkspaceChange, McpActivityController } from './controller';
import { McpActivityConflictDiffView } from './McpActivityConflictDiffView';

export const MCP_ACTIVITY_INGEST_WORKSPACE_CHANGE_COMMAND = 'mcpActivity.ingestWorkspaceChange';
export const MCP_ACTIVITY_RECORD_LOCAL_COMMAND = 'mcpActivity.recordLocalActivity';

export interface CreateMcpActivityPluginOptions {
  controller: McpActivityController;
}

function parseBrowserWorkspaceChange(payload: unknown): McpBrowserWorkspaceChange | undefined {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return undefined;
  const value = payload as Record<string, unknown>;
  if (value.operation !== 'write' && value.operation !== 'move' && value.operation !== 'mkdir') {
    return undefined;
  }
  if (typeof value.path !== 'string' || !value.path.trim()) return undefined;
  return {
    operation: value.operation,
    path: value.path.trim(),
    ...(typeof value.previousPath === 'string' && value.previousPath.trim()
      ? { previousPath: value.previousPath.trim() }
      : {}),
    ...(typeof value.fileId === 'string' && value.fileId.trim()
      ? { fileId: value.fileId.trim() }
      : {}),
  };
}

function parseLocalActivity(
  payload: unknown,
): Parameters<McpActivityController['recordLocalActivity']>[0] | undefined {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return undefined;
  const value = payload as Record<string, unknown>;
  if (typeof value.operationId !== 'string' || !value.operationId.trim()) return undefined;
  if (typeof value.toolName !== 'string' || !value.toolName.trim()) return undefined;
  const phase = value.phase;
  if (phase !== undefined && phase !== 'started' && phase !== 'succeeded' && phase !== 'failed') {
    return undefined;
  }
  const failure = typeof value.failure === 'string' ? value.failure.trim() : undefined;
  return {
    operationId: value.operationId.trim(),
    toolName: value.toolName.trim(),
    targets: [],
    ...(phase ? { phase } : {}),
    ...(failure ? { failure } : {}),
  };
}

export function createMcpActivityPlugin(
  options: CreateMcpActivityPluginOptions,
): EditorPluginManifest {
  return defineEditorPlugin({
    id: 'shenbi.plugin.mcp-activity',
    get name() {
      return i18n.t('pluginName', { ns: 'pluginMcpActivity' });
    },
    version: '0.1.0',
    activate: (context) => {
      const executor = context.commands?.execute;
      options.controller.setCommandExecutor(executor);
      return () => options.controller.setCommandExecutor(undefined);
    },
    contributes: {
      workbenchViews: [
        {
          id: 'mcp-activity.conflict-diff',
          get label() {
            return i18n.t('diff.title', { ns: 'pluginMcpActivity' });
          },
          order: 12,
          render: (_context, tab) => <McpActivityConflictDiffView params={tab.params} />,
        },
      ],
      commands: [
        {
          id: MCP_ACTIVITY_INGEST_WORKSPACE_CHANGE_COMMAND,
          get title() {
            return i18n.t('commands.ingest', { ns: 'pluginMcpActivity' });
          },
          get category() {
            return i18n.t('pluginName', { ns: 'pluginMcpActivity' });
          },
          when: 'false',
          execute: async (_context, payload) => {
            const change = parseBrowserWorkspaceChange(payload);
            if (!change) return { handled: false };
            return { handled: await options.controller.ingestBrowserWorkspaceChange(change) };
          },
        },
        {
          id: MCP_ACTIVITY_RECORD_LOCAL_COMMAND,
          get title() {
            return i18n.t('commands.record', { ns: 'pluginMcpActivity' });
          },
          get category() {
            return i18n.t('pluginName', { ns: 'pluginMcpActivity' });
          },
          when: 'false',
          execute: async (_context, payload) => {
            const activity = parseLocalActivity(payload);
            if (!activity) return { handled: false };
            options.controller.recordLocalActivity(activity);
            return { handled: true };
          },
        },
      ],
    },
  });
}
