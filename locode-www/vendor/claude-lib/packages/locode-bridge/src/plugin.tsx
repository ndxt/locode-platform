import React from 'react';
import { Bot } from 'lucide-react';
import type { VirtualFileSystemAdapter } from '@shenbi/editor-core';
import type { AgentEngineId } from '@shenbi/agent-runtime';
import { defineEditorPlugin, type EditorPluginManifest } from '@shenbi/editor-plugin-api';
import { LocodeAgentPanel } from './LocodeAgentPanel.js';
import { publishLocodeAgentCompose } from './composeBridge.js';
import type { LocodeWorkspaceChange } from './locodeWorkspaceAdapter.js';
import { dispatchLocodeAgentDebugCommand } from './agentDebugCommands.js';
import {
  commitActiveApplicationMapPlan,
  controlActiveApplicationMapPlan,
  prepareActiveApplicationMapPlanCommit,
} from './applicationMapPlanBridge.js';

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
          floatable: true,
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
              ...(typeof record.taskId === 'string' ? { taskId: record.taskId } : {}),
              ...(record.taskKind === 'application-map-plan' ||
              record.taskKind === 'application-map-realize'
                ? { taskKind: record.taskKind }
                : {}),
              ...(record.mode === 'document' ||
              record.mode === 'continue' ||
              record.mode === 'page' ||
              record.mode === 'api' ||
              record.mode === 'all'
                ? { mode: record.mode }
                : {}),
              ...(typeof record.proposalRevision === 'number'
                ? { proposalRevision: record.proposalRevision }
                : {}),
              ...(Array.isArray(record.selectedFeatureIds)
                ? {
                    selectedFeatureIds: record.selectedFeatureIds.filter(
                      (item): item is string => typeof item === 'string',
                    ),
                  }
                : {}),
              ...(Array.isArray(record.selectedMenuItemIds)
                ? {
                    selectedMenuItemIds: record.selectedMenuItemIds.filter(
                      (item): item is string => typeof item === 'string',
                    ),
                  }
                : {}),
              ...(Array.isArray(record.implementationResourceIds)
                ? {
                    implementationResourceIds: record.implementationResourceIds.filter(
                      (item): item is string => typeof item === 'string',
                    ),
                  }
                : {}),
              ...(typeof record.requirementsSummary === 'string'
                ? { requirementsSummary: record.requirementsSummary }
                : {}),
              ...(record.context &&
              typeof record.context === 'object' &&
              !Array.isArray(record.context)
                ? { context: record.context as Record<string, unknown> }
                : {}),
              autoSubmit: false,
            });
          },
        },
        {
          id: 'locode.applicationMapPlan.control',
          title: 'Control Application Map Plan',
          category: 'AI Agents',
          execute: (_context, payload) => {
            const action =
              payload && typeof payload === 'object' && !Array.isArray(payload)
                ? (payload as Record<string, unknown>).action
                : undefined;
            if (action !== 'pause' && action !== 'resume' && action !== 'discard') {
              throw new Error('action must be pause, resume, or discard');
            }
            return controlActiveApplicationMapPlan(action);
          },
        },
        {
          id: 'locode.applicationMapPlan.prepareCommit',
          title: 'Prepare Staged Application Map Plan Commit',
          category: 'AI Agents',
          execute: () => prepareActiveApplicationMapPlanCommit(),
        },
        {
          id: 'locode.applicationMapPlan.commit',
          title: 'Commit Staged Application Map Plan',
          category: 'AI Agents',
          execute: (_context, payload) => {
            const stageId =
              payload && typeof payload === 'object' && !Array.isArray(payload)
                ? (payload as Record<string, unknown>).stageId
                : undefined;
            return commitActiveApplicationMapPlan(
              typeof stageId === 'string' ? stageId : undefined,
            );
          },
        },
        {
          id: 'locode.aiAgents.debug.open',
          title: '打开 Agent 调试',
          category: 'AI Agents',
          description: '打开当前项目的 Agent Trace 调试视图。',
          execute: () => dispatchLocodeAgentDebugCommand('open'),
        },
        {
          id: 'locode.aiAgents.debug.toggleCapture',
          title: '切换 Trace 捕获',
          category: 'AI Agents',
          description: '在关闭与元数据捕获之间切换。',
          execute: () => dispatchLocodeAgentDebugCommand('toggle-capture'),
        },
        {
          id: 'locode.aiAgents.debug.toggleDetailed',
          title: '切换 Trace 详细模式',
          category: 'AI Agents',
          description: '详细模式会保留成功请求的脱敏输入输出。',
          execute: () => dispatchLocodeAgentDebugCommand('toggle-detailed'),
        },
        {
          id: 'locode.aiAgents.debug.export',
          title: '导出 Agent Trace',
          category: 'AI Agents',
          description: '导出当前 Trace 的本地调试包。',
          execute: () => dispatchLocodeAgentDebugCommand('export'),
        },
        {
          id: 'locode.aiAgents.debug.clear',
          title: '清理本地 Agent Trace',
          category: 'AI Agents',
          description: '清理当前项目保存的 Agent Trace。',
          execute: () => dispatchLocodeAgentDebugCommand('clear'),
        },
        {
          id: 'locode.aiAgents.debug.toggleConsole',
          title: '切换 Agent Trace Console 镜像',
          category: 'AI Agents',
          description: '将结构化 Trace 同步输出到浏览器 Console。',
          execute: () => dispatchLocodeAgentDebugCommand('toggle-console'),
        },
      ],
    },
  });
}
