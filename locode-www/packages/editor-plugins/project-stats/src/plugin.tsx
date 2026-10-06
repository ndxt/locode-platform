import { i18n } from './i18n';
import React from 'react';
import { LayoutDashboard } from 'lucide-react';
import { defineEditorPlugin, type EditorPluginManifest } from '@shenbi/editor-plugin-api';
import { PROJECT_STATS_OVERVIEW_VIEW_ID } from './constants';
import { createProjectStatsStore } from './stats-store';
import { StatsOverview } from './StatsOverview';
import './styles.css';

export function createProjectStatsPlugin(): EditorPluginManifest {
  const store = createProjectStatsStore();
  return defineEditorPlugin({
    id: 'shenbi.plugin.project-stats',
    get name() {
      return i18n.t('pluginName', { ns: 'pluginProjectStats' });
    },
    version: '0.1.0',
    contributes: {
      workbenchViews: [
        {
          id: PROJECT_STATS_OVERVIEW_VIEW_ID,
          useViewLabelForTab: true,
          modeId: 'ide',
          get label() {
            return i18n.t('title', { ns: 'pluginProjectStats' });
          },
          icon: LayoutDashboard,
          order: 1,
          render: (context) => <StatsOverview context={context} store={store} />,
        },
      ],
    },
  });
}
