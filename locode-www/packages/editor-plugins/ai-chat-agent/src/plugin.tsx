import React from 'react';
import { Activity, Sparkles } from 'lucide-react';
import {
  defineEditorPlugin,
  type EditorPluginManifest,
  type PluginContext,
  type SidebarTabRenderContext,
  type WorkbenchViewRenderContext,
} from '@shenbi/editor-plugin-api';
import type { AgentChatClient } from './agent/agent-loop';
import { AgentPanel, type AgentPanelProps } from './ui/AgentPanel';
import { AgentTracePanel } from './ui/AgentTracePanel';
import { AgentTraceSidebarPanel } from './ui/AgentTraceSidebarPanel';
import { resolveAgentTraceSessionLabel } from './trace/workspace-state';

export interface CreateAIChatAgentPluginOptions extends AgentPanelProps {
  id?: string;
  name?: string;
  panelId?: string;
  panelLabel?: string;
  order?: number;
  defaultOpen?: boolean;
  defaultWidth?: number;
  client?: AgentChatClient;
}

interface OpenSessionAnalysisPayload {
  sessionId?: string;
  label?: string;
}

function AgentPanelHost({ context, client }: { context: PluginContext; client?: AgentChatClient }) {
  return <AgentPanel pluginContext={context} {...(client ? { client } : {})} />;
}

function readSessionIdFromWorkbenchTab(tab: WorkbenchViewRenderContext): string | undefined {
  return typeof tab.params?.['sessionId'] === 'string' ? tab.params['sessionId'] : tab.instanceId;
}

function resolveSessionTabLabel(payload: OpenSessionAnalysisPayload): string {
  if (typeof payload.label === 'string' && payload.label.trim().length > 0) {
    return payload.label.trim();
  }
  if (typeof payload.sessionId === 'string' && payload.sessionId.trim().length > 0) {
    return resolveAgentTraceSessionLabel(payload.sessionId.trim());
  }
  return 'Agent Trace';
}

export function createAIChatAgentPlugin(
  options: CreateAIChatAgentPluginOptions = {},
): EditorPluginManifest {
  const agentPanelId = options.panelId ?? 'ai-chat-agent';
  const tracePanelId = `${agentPanelId}-trace`;
  const traceWorkbenchViewId = `${tracePanelId}-analysis`;
  const openSessionCommandId = 'agentTrace.openSessionAnalysis';
  const panel = {
    id: agentPanelId,
    label: options.panelLabel ?? 'AI Agent',
    order: options.order ?? 110,
    titleBarButton: {
      icon: Sparkles,
      title: options.panelLabel ?? 'AI Agent',
      activeStyle: {
        color: '#06b6d4',
      },
      inactiveStyle: {
        color: '#60a5fa',
      },
    },
    ...(options.defaultOpen !== undefined ? { defaultOpen: options.defaultOpen } : {}),
    defaultWidth: options.defaultWidth ?? 300,
    render: (context: PluginContext) => (
      <AgentPanelHost context={context} {...(options.client ? { client: options.client } : {})} />
    ),
  };

  const traceActivityItem = {
    id: `${tracePanelId}-activity`,
    label: 'Agent Trace',
    icon: Activity,
    order: 41,
    section: 'main' as const,
    target: {
      type: 'panel' as const,
      panelId: tracePanelId,
    },
  };

  const tracePrimaryPanel = {
    id: tracePanelId,
    label: 'Agent Trace',
    order: (options.order ?? 110) + 1,
    render: (context: SidebarTabRenderContext) => (
      <AgentTraceSidebarPanel
        pluginContext={context.environment.pluginContext}
        openSessionCommandId={openSessionCommandId}
      />
    ),
  };

  const traceWorkbenchView = {
    id: traceWorkbenchViewId,
    label: 'Agent Trace',
    order: (options.order ?? 110) + 2,
    render: (_context: PluginContext, tab: WorkbenchViewRenderContext) => (
      <AgentTracePanel
        fileId={tab.fileId}
        fileName={tab.fileName}
        sessionId={readSessionIdFromWorkbenchTab(tab)}
      />
    ),
  };

  const openSessionAnalysisCommand = {
    id: openSessionCommandId,
    title: 'Open Agent Trace Session Analysis',
    execute: async (context: PluginContext, payload?: unknown) => {
      const request = payload as OpenSessionAnalysisPayload | undefined;
      const sessionId = typeof request?.sessionId === 'string' ? request.sessionId.trim() : '';
      if (!sessionId) {
        throw new Error(
          'agentTrace.openSessionAnalysis expects payload: { sessionId: string, label?: string }',
        );
      }
      await context.commands?.execute('workbench.openView', {
        viewId: traceWorkbenchViewId,
        label: resolveSessionTabLabel({
          sessionId,
          ...(typeof request?.label === 'string' ? { label: request.label } : {}),
        }),
        instanceId: sessionId,
        params: {
          sessionId,
        },
      });
    },
  };

  return defineEditorPlugin({
    id: options.id ?? 'shenbi.plugin.ai-chat-agent',
    name: options.name ?? 'AI Chat Agent Plugin',
    contributes: {
      activityBarItems: [traceActivityItem],
      primaryPanels: [tracePrimaryPanel],
      workbenchViews: [traceWorkbenchView],
      auxiliaryPanels: [panel],
      commands: [openSessionAnalysisCommand],
    },
  });
}
