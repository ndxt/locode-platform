import { defineEditorPlugin, type EditorPluginManifest } from '@shenbi/editor-plugin-api';
import type { McpBrowserWorkspaceChange, McpActivityController } from './controller';
import { McpActivityConflictDiffView, McpActivityIcon, McpActivityPanel } from './McpActivityPanel';

export const MCP_ACTIVITY_PANEL_ID = 'mcp-activity';
export const MCP_ACTIVITY_INGEST_WORKSPACE_CHANGE_COMMAND = 'mcpActivity.ingestWorkspaceChange';
export const MCP_ACTIVITY_RECORD_LOCAL_COMMAND = 'mcpActivity.recordLocalActivity';

export interface CreateMcpActivityPluginOptions {
  controller: McpActivityController;
  /** The command bridge and file conflict comparison remain available. */
  showActivityPanel?: boolean | undefined;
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
  const ActivityIcon = (props: { size?: number }) => (
    <McpActivityIcon controller={options.controller} {...props} />
  );
  return defineEditorPlugin({
    id: 'shenbi.plugin.mcp-activity',
    name: 'MCP Activity',
    version: '0.1.0',
    activate: (context) => {
      const executor = context.commands?.execute;
      options.controller.setCommandExecutor(executor);
      return () => options.controller.setCommandExecutor(undefined);
    },
    contributes: {
      activityBarItems:
        options.showActivityPanel === false
          ? []
          : [
              {
                id: MCP_ACTIVITY_PANEL_ID,
                label: 'MCP 活动',
                icon: ActivityIcon,
                order: 110,
                section: 'main',
                target: { type: 'panel', panelId: MCP_ACTIVITY_PANEL_ID },
              },
            ],
      primaryPanels:
        options.showActivityPanel === false
          ? []
          : [
              {
                id: MCP_ACTIVITY_PANEL_ID,
                label: 'MCP 活动',
                order: 12,
                render: () => <McpActivityPanel controller={options.controller} />,
              },
            ],
      workbenchViews: [
        {
          id: 'mcp-activity.conflict-diff',
          label: 'MCP 远端变更比较',
          order: 12,
          render: (_context, tab) => <McpActivityConflictDiffView params={tab.params} />,
        },
      ],
      commands: [
        {
          id: MCP_ACTIVITY_INGEST_WORKSPACE_CHANGE_COMMAND,
          title: 'Ingest Browser Agent Workspace Change',
          category: 'MCP Activity',
          when: 'false',
          execute: async (_context, payload) => {
            const change = parseBrowserWorkspaceChange(payload);
            if (!change) return { handled: false };
            return { handled: await options.controller.ingestBrowserWorkspaceChange(change) };
          },
        },
        {
          id: MCP_ACTIVITY_RECORD_LOCAL_COMMAND,
          title: 'Record Browser Agent Activity',
          category: 'MCP Activity',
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
