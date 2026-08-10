import React from 'react';
import { Bot } from 'lucide-react';
import type { VirtualFileSystemAdapter } from '@shenbi/editor-core';
import type { AgentEngineId } from '@shenbi/agent-runtime';
import { defineEditorPlugin, type EditorPluginManifest } from '@shenbi/editor-plugin-api';
import { LocodeAgentPanel } from './LocodeAgentPanel.js';
import { publishLocodeAgentCompose } from './composeBridge.js';
import type { LocodeWorkspaceChange } from './locodeWorkspaceAdapter.js';

export interface LocodeAgentContext {
  applicationId?: string | undefined;
  applicationName?: string | undefined;
  topUnit?: string | undefined;
  userCode?: string | undefined;
  userName?: string | undefined;
}

export interface LocodeAgentActiveFile {
  fileId?: string | undefined;
  fileName?: string | undefined;
  filePath?: string | undefined;
  fileType?: string | undefined;
  isDirty?: boolean | undefined;
}

export interface CreateLocodeAgentPluginOptions {
  vfs: VirtualFileSystemAdapter;
  getProjectId: () => string | undefined;
  getProjectName?: (() => string | undefined) | undefined;
  getLocodeContext?: (() => LocodeAgentContext | undefined) | undefined;
  getActiveFile?: (() => LocodeAgentActiveFile | undefined) | undefined;
  isWorkspaceReady?: (() => boolean) | undefined;
  refreshWorkspace?: (() => void) | undefined;
  subscribeWorkspaceChanges?:
    | ((listener: (change?: LocodeWorkspaceChange) => void | Promise<void>) => () => void)
    | undefined;
  enabledAgentEngines?: AgentEngineId[] | undefined;
  defaultAgentEngineId?: AgentEngineId | undefined;
}

export function createLocodeAgentPlugin(
  options: CreateLocodeAgentPluginOptions,
): EditorPluginManifest {
  return defineEditorPlugin({
    id: 'local.claude-code-agent.locode',
    name: 'Locode AI Agents',
    contributes: {
      auxiliaryPanels: [
        {
          id: 'locode-ai-agents',
          label: 'AI Agents',
          order: 10,
          defaultOpen: true,
          defaultWidth: 420,
          titleBarButton: {
            icon: Bot,
            title: 'AI Agents',
          },
          render: (pluginContext) => (
            <LocodeAgentPanel options={options} pluginContext={pluginContext} />
          ),
        },
      ],
      commands: [
        {
          id: 'locode.aiAgents.focus',
          title: 'Focus AI Agents',
          category: 'AI Agents',
          description: 'Open the AI Agents assistant panel.',
          execute: () => undefined,
        },
        {
          id: 'locode.aiAgents.compose',
          title: 'Compose In AI Agents',
          category: 'AI Agents',
          description: 'Prefill the AI Agents composer without sending the message.',
          execute: (_context, payload) => {
            const record =
              payload && typeof payload === 'object' && !Array.isArray(payload)
                ? (payload as Record<string, unknown>)
                : {};
            const prompt = typeof record.prompt === 'string' ? record.prompt : '';
            if (!prompt.trim()) return { accepted: false, reason: 'empty-prompt' };
            return publishLocodeAgentCompose({
              prompt,
              ...(typeof record.applicationId === 'string'
                ? { applicationId: record.applicationId }
                : {}),
              ...(typeof record.applicationMapRevision === 'number'
                ? { applicationMapRevision: record.applicationMapRevision }
                : {}),
              ...(Array.isArray(record.selectedNodeIds)
                ? {
                    selectedNodeIds: record.selectedNodeIds.filter(
                      (item): item is string => typeof item === 'string',
                    ),
                  }
                : {}),
            });
          },
        },
      ],
    },
  });
}
