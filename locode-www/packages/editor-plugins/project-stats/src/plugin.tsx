import React from 'react';
import { LayoutDashboard } from 'lucide-react';
import { defineEditorPlugin, type EditorPluginManifest } from '@shenbi/editor-plugin-api';
import {
  PROJECT_STATS_ACTIVITY_ITEM_ID,
  PROJECT_STATS_OVERVIEW_VIEW_ID,
  PROJECT_STATS_PRIMARY_PANEL_ID,
} from './constants';
import { createProjectStatsStore } from './stats-store';
import { ProjectStatsPanel } from './ProjectStatsPanel';
import { StatsOverview } from './StatsOverview';
import './styles.css';

export interface CreateProjectStatsPluginOptions {
  /** 左侧导航排序，默认 5（排在网站地图 20 之前，即导航最上方）。 */
  activityOrder?: number;
}

export function createProjectStatsPlugin(
  options: CreateProjectStatsPluginOptions = {},
): EditorPluginManifest {
  const store = createProjectStatsStore();
  return defineEditorPlugin({
    id: 'shenbi.plugin.project-stats',
    name: 'Project Stats',
    version: '0.1.0',
    contributes: {
      activityBarItems: [
        {
          id: PROJECT_STATS_ACTIVITY_ITEM_ID,
          label: '项目统计',
          icon: LayoutDashboard,
          order: options.activityOrder ?? 5,
          section: 'main',
          // 打开项目时左侧默认选中本项（order 小于 files 的 30，两者并存取先者）。
          active: true,
          target: { type: 'panel', panelId: PROJECT_STATS_PRIMARY_PANEL_ID },
          relatedViewIds: [PROJECT_STATS_OVERVIEW_VIEW_ID],
        },
      ],
      primaryPanels: [
        {
          id: PROJECT_STATS_PRIMARY_PANEL_ID,
          modeId: 'ide',
          label: '项目统计',
          order: 5,
          render: (context) => <ProjectStatsPanel context={context} store={store} />,
        },
      ],
      workbenchViews: [
        {
          id: PROJECT_STATS_OVERVIEW_VIEW_ID,
          modeId: 'ide',
          label: '项目统计',
          icon: LayoutDashboard,
          order: 1,
          render: (context) => <StatsOverview context={context} store={store} />,
        },
      ],
    },
  });
}
