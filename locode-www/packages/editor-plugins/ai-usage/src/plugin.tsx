import React from 'react';
import { BarChart3, Table2 } from 'lucide-react';
import { defineEditorPlugin, type EditorPluginManifest } from '@shenbi/editor-plugin-api';
import { AiUsageDetailsView, AiUsageSidebarPanel, AiUsageStatsView } from './AiUsagePanel';
import {
  AI_USAGE_DETAILS_VIEW_ID,
  AI_USAGE_STATS_VIEW_ID,
  createAiUsageStore,
} from './ai-usage-store';
import type { CreateAiUsagePluginOptions } from './types';
import './styles/ai-usage.css';

export function createAiUsagePlugin(options: CreateAiUsagePluginOptions): EditorPluginManifest {
  const panelId = options.panelId ?? 'ai-usage';
  const panelLabel = options.panelLabel ?? 'AI 使用统计';
  const store = createAiUsageStore(options.dataSource);

  return defineEditorPlugin({
    id: options.id ?? 'shenbi.plugin.ai-usage',
    name: options.name ?? 'AI Usage',
    contributes: {
      activityBarItems: [
        {
          id: options.activityItemId ?? 'ai-usage',
          order: options.activityOrder ?? 120,
          label: options.activityLabel ?? panelLabel,
          icon: BarChart3,
          section: 'main',
          target: { type: 'panel', panelId },
          relatedViewIds: [AI_USAGE_STATS_VIEW_ID, AI_USAGE_DETAILS_VIEW_ID],
        },
      ],
      primaryPanels: [
        {
          id: panelId,
          label: panelLabel,
          order: options.panelOrder ?? 60,
          render: (context) => <AiUsageSidebarPanel context={context} store={store} />,
        },
      ],
      workbenchViews: [
        {
          id: AI_USAGE_STATS_VIEW_ID,
          label: '请求统计',
          icon: BarChart3,
          order: 10,
          render: (context) => (
            <AiUsageStatsView context={context} panelId={panelId} store={store} />
          ),
        },
        {
          id: AI_USAGE_DETAILS_VIEW_ID,
          label: '请求明细',
          icon: Table2,
          order: 20,
          render: (context) => (
            <AiUsageDetailsView context={context} panelId={panelId} store={store} />
          ),
        },
      ],
    },
  });
}
