import { i18n } from '@shenbi/i18n/core';
import React from 'react';
import { Bot } from 'lucide-react';
import type { VirtualFileSystemAdapter } from '@shenbi/editor-core';
import type { AgentEngineId } from '@shenbi/agent-runtime';
import { defineEditorPlugin, type EditorPluginManifest } from '@shenbi/editor-plugin-api';
import type { PersonalModelIntegration } from './personalModels.js';
import { LocodeAgentPanel } from './LocodeAgentPanel.js';
import { publishLocodeAgentCompose } from './composeBridge.js';
import type { LocodeWorkspaceChange } from './locodeWorkspaceAdapter.js';
import { dispatchLocodeAgentDebugCommand } from './agentDebugCommands.js';

export interface LocodeAgentContext {
  applicationId?: string | undefined;
  moduleId?: string | undefined;
  applicationName?: string | undefined;
  topUnit?: string | undefined;
  userCode?: string | undefined;
  userName?: string | undefined;
}

export interface LocodeAgentActiveFile {
  fileId?: string | undefined;
  fileName?: string | undefined;
  filePath?: string | undefined;
  docType?: string | undefined;
  isDirty?: boolean | undefined;
}

export interface CreateLocodeAgentPluginOptions {
  vfs: VirtualFileSystemAdapter;
  getProjectId: () => string | undefined;
  getProjectName?: (() => string | undefined) | undefined;
  getLocodeContext?: (() => LocodeAgentContext | undefined) | undefined;
  getActiveFile?: (() => LocodeAgentActiveFile | undefined) | undefined;
  /** Current unsaved host buffers, including inactive tabs; VFS state alone is insufficient. */
  getDirtyFileIds?: (() => readonly string[]) | undefined;
  isWorkspaceReady?: (() => boolean) | undefined;
  refreshWorkspace?: (() => void) | undefined;
  subscribeWorkspaceChanges?:
    | ((listener: (change?: LocodeWorkspaceChange) => void | Promise<void>) => () => void)
    | undefined;
  enabledAgentEngines?: AgentEngineId[] | undefined;
  defaultAgentEngineId?: AgentEngineId | undefined;
  personalModels?: PersonalModelIntegration | undefined;
  headerTrailingActionSlot?: React.ReactNode | undefined;
}

export function createLocodeAgentPlugin(
  options: CreateLocodeAgentPluginOptions,
): EditorPluginManifest {
  return defineEditorPlugin({
    id: 'local.claude-code-agent.locode',
    get name() {
      return i18n.t('bridge.pluginName', { ns: 'agentChat' });
    },
    contributes: {
      auxiliaryPanels: [
        {
          id: 'locode-ai-agents',
          get label() {
            return i18n.t('bridge.title', { ns: 'agentChat' });
          },
          order: 10,
          defaultOpen: true,
          defaultWidth: 420,
          floatable: true,
          titleBarButton: {
            icon: Bot,
            get title() {
              return i18n.t('bridge.title', { ns: 'agentChat' });
            },
          },
          render: (pluginContext, panelContext) => (
            <LocodeAgentPanel
              options={options}
              pluginContext={pluginContext}
              headerActionsContainer={panelContext?.headerActionsContainer}
            />
          ),
        },
      ],
      commands: [
        {
          id: 'locode.aiAgents.focus',
          get title() {
            return i18n.t('bridge.commands.focus', { ns: 'agentChat' });
          },
          get category() {
            return i18n.t('bridge.title', { ns: 'agentChat' });
          },
          get description() {
            return i18n.t('bridge.commands.focusDescription', { ns: 'agentChat' });
          },
          execute: () => undefined,
        },
        {
          id: 'locode.aiAgents.compose',
          get title() {
            return i18n.t('bridge.commands.compose', { ns: 'agentChat' });
          },
          get category() {
            return i18n.t('bridge.title', { ns: 'agentChat' });
          },
          get description() {
            return i18n.t('bridge.commands.composeDescription', { ns: 'agentChat' });
          },
          execute: (_context, payload) => {
            const record =
              payload && typeof payload === 'object' && !Array.isArray(payload)
                ? (payload as Record<string, unknown>)
                : {};
            const prompt = typeof record.prompt === 'string' ? record.prompt : '';
            const workspacePaths = Array.isArray(record.workspacePaths)
              ? record.workspacePaths.filter(
                  (path): path is string => typeof path === 'string' && !!path.trim(),
                )
              : [];
            if (!prompt.trim() && !workspacePaths.length)
              return { accepted: false, reason: 'empty-prompt' };
            const host = options.getLocodeContext?.();
            return publishLocodeAgentCompose(
              {
                ...(prompt ? { prompt } : {}),
                ...(workspacePaths.length ? { workspacePaths } : {}),
                ...(record.append === true ? { append: true } : {}),
                applicationId:
                  typeof record.applicationId === 'string'
                    ? record.applicationId
                    : (host?.applicationId ?? options.getProjectId()),
                ...(typeof record.taskId === 'string' ? { taskId: record.taskId } : {}),
                ...(record.mode === 'page' || record.mode === 'api' || record.mode === 'all'
                  ? { mode: record.mode }
                  : {}),
                ...(record.context &&
                typeof record.context === 'object' &&
                !Array.isArray(record.context)
                  ? { context: record.context as Record<string, unknown> }
                  : {}),
                autoSubmit: false,
              },
              host?.userCode,
            );
          },
        },
        {
          id: 'locode.aiAgents.debug.open',
          get title() {
            return i18n.t('bridge.commands.debugOpen', { ns: 'agentChat' });
          },
          get category() {
            return i18n.t('bridge.title', { ns: 'agentChat' });
          },
          get description() {
            return i18n.t('bridge.commands.debugOpenDescription', { ns: 'agentChat' });
          },
          execute: () => dispatchLocodeAgentDebugCommand('open'),
        },
        {
          id: 'locode.aiAgents.debug.toggleCapture',
          get title() {
            return i18n.t('bridge.commands.capture', { ns: 'agentChat' });
          },
          get category() {
            return i18n.t('bridge.title', { ns: 'agentChat' });
          },
          get description() {
            return i18n.t('bridge.commands.captureDescription', { ns: 'agentChat' });
          },
          execute: () => dispatchLocodeAgentDebugCommand('toggle-capture'),
        },
        {
          id: 'locode.aiAgents.debug.toggleDetailed',
          get title() {
            return i18n.t('bridge.commands.detailed', { ns: 'agentChat' });
          },
          get category() {
            return i18n.t('bridge.title', { ns: 'agentChat' });
          },
          get description() {
            return i18n.t('bridge.commands.detailedDescription', { ns: 'agentChat' });
          },
          execute: () => dispatchLocodeAgentDebugCommand('toggle-detailed'),
        },
        {
          id: 'locode.aiAgents.debug.export',
          get title() {
            return i18n.t('bridge.commands.export', { ns: 'agentChat' });
          },
          get category() {
            return i18n.t('bridge.title', { ns: 'agentChat' });
          },
          get description() {
            return i18n.t('bridge.commands.exportDescription', { ns: 'agentChat' });
          },
          execute: () => dispatchLocodeAgentDebugCommand('export'),
        },
        {
          id: 'locode.aiAgents.debug.clear',
          get title() {
            return i18n.t('bridge.commands.clear', { ns: 'agentChat' });
          },
          get category() {
            return i18n.t('bridge.title', { ns: 'agentChat' });
          },
          get description() {
            return i18n.t('bridge.commands.clearDescription', { ns: 'agentChat' });
          },
          execute: () => dispatchLocodeAgentDebugCommand('clear'),
        },
        {
          id: 'locode.aiAgents.debug.toggleConsole',
          get title() {
            return i18n.t('bridge.commands.console', { ns: 'agentChat' });
          },
          get category() {
            return i18n.t('bridge.title', { ns: 'agentChat' });
          },
          get description() {
            return i18n.t('bridge.commands.consoleDescription', { ns: 'agentChat' });
          },
          execute: () => dispatchLocodeAgentDebugCommand('toggle-console'),
        },
      ],
    },
  });
}
