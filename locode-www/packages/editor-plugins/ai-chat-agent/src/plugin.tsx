import React from 'react';
import { Sparkles } from 'lucide-react';
import {
  defineEditorPlugin,
  type EditorPluginManifest,
  type PluginContext,
} from '@shenbi/editor-plugin-api';
import type { AgentChatClient } from './agent/agent-loop';
import { AgentPanel, type AgentPanelProps } from './ui/AgentPanel';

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

function AgentPanelHost({
  context,
  client,
}: {
  context: PluginContext;
  client?: AgentChatClient;
}) {
  return <AgentPanel pluginContext={context} {...(client ? { client } : {})} />;
}

export function createAIChatAgentPlugin(
  options: CreateAIChatAgentPluginOptions = {},
): EditorPluginManifest {
  const panel = {
    id: options.panelId ?? 'ai-chat-agent',
    label: options.panelLabel ?? 'AI Agent',
    order: options.order ?? 110,
    titleBarButton: {
      icon: Sparkles,
      title: options.panelLabel ?? 'AI Agent',
      activeColorClassName: 'bg-bg-activity-bar text-cyan-400',
      inactiveColorClassName: 'text-cyan-400 hover:bg-bg-activity-bar hover:text-cyan-300',
    },
    ...(options.defaultOpen !== undefined ? { defaultOpen: options.defaultOpen } : {}),
    defaultWidth: options.defaultWidth ?? 300,
    render: (context: PluginContext) => (
      <AgentPanelHost context={context} {...(options.client ? { client: options.client } : {})} />
    ),
  };

  return defineEditorPlugin({
    id: options.id ?? 'shenbi.plugin.ai-chat-agent',
    name: options.name ?? 'AI Chat Agent Plugin',
    contributes: {
      auxiliaryPanels: [panel],
    },
  });
}
