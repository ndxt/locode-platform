import { i18n } from './i18n';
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
    get name() {
      return options.name ?? i18n.t('pluginName', { ns: 'pluginAiUsage' });
    },
    contributes: {
      workbenchViews: [
        {
          id: AI_USAGE_STATS_VIEW_ID,
          useViewLabelForTab: true,
          get label() {
            return i18n.t('title', { ns: 'pluginAiUsage' });
          },
          icon: BarChart3,
          order: 10,
          render: () => <AiUsageStatsView store={store} />,
        },
      ],
    },
  });
}
