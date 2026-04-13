import React from 'react';
import { Activity, Sparkles } from 'lucide-react';
import {
  defineEditorPlugin,
  type EditorPluginManifest,
  type PluginContext,
} from '@shenbi/editor-plugin-api';
import type { AgentChatClient } from './agent/agent-loop';
import { AgentPanel, type AgentPanelProps } from './ui/AgentPanel';
import { AgentTracePanel } from './ui/AgentTracePanel';
import { AgentTraceSidebarPanel } from './ui/AgentTraceSidebarPanel';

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

function AgentPanelHost({ context, client }: { context: PluginContext; client?: AgentChatClient }) {
  return <AgentPanel pluginContext={context} {...(client ? { client } : {})} />;
}

export function createAIChatAgentPlugin(
  options: CreateAIChatAgentPluginOptions = {},
): EditorPluginManifest {
  const agentPanelId = options.panelId ?? 'ai-chat-agent';
  const tracePanelId = `${agentPanelId}-trace`;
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
      type: 'workbenchView' as const,
      viewId: tracePanelId,
    },
  };

  const traceWorkbenchView = {
    id: tracePanelId,
    label: 'Agent Trace',
    order: (options.order ?? 110) + 1,
    render: () => <AgentTracePanel />,
    sidebar: {
      render: () => <AgentTraceSidebarPanel />,
      autoShow: true,
    },
  };

  return defineEditorPlugin({
    id: options.id ?? 'shenbi.plugin.ai-chat-agent',
    name: options.name ?? 'AI Chat Agent Plugin',
    contributes: {
      activityBarItems: [traceActivityItem],
      workbenchViews: [traceWorkbenchView],
      auxiliaryPanels: [panel],
    },
  });
}
