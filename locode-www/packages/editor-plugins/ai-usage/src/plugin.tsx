import React from 'react';
import { BarChart3 } from 'lucide-react';
import { defineEditorPlugin, type EditorPluginManifest } from '@shenbi/editor-plugin-api';
import { AiUsageStatsView } from './AiUsagePanel';
import { AI_USAGE_STATS_VIEW_ID, createAiUsageStore } from './ai-usage-store';
import type { CreateAiUsagePluginOptions } from './types';
import './styles/ai-usage.css';

export function createAiUsagePlugin(options: CreateAiUsagePluginOptions): EditorPluginManifest {
  const store = createAiUsageStore(options.dataSource);

  return defineEditorPlugin({
    id: options.id ?? 'shenbi.plugin.ai-usage',
    name: options.name ?? 'AI Usage',
    contributes: {
      workbenchViews: [
        {
          id: AI_USAGE_STATS_VIEW_ID,
          label: 'AI 使用统计',
          icon: BarChart3,
          order: 10,
          render: () => <AiUsageStatsView store={store} />,
        },
      ],
    },
  });
}
