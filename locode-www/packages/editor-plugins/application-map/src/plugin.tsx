import React from 'react';
import { Map } from 'lucide-react';
import { defineEditorPlugin, type EditorPluginManifest } from '@shenbi/editor-plugin-api';
import { ApplicationMapInspector } from './ApplicationMapInspector';
import { ApplicationMapSidePanel } from './ApplicationMapSidePanel';
import { ApplicationMapWorkspace } from './ApplicationMapWorkspace';
import {
  APPLICATION_MAP_INSPECTOR_ID,
  APPLICATION_MAP_PANEL_ID,
  APPLICATION_MAP_WORKBENCH_VIEW_ID,
} from './constants';
import {
  getApplicationMapEditorSnapshot,
  publishApplicationMapPlanSession,
  subscribeApplicationMapEditorAvailability,
} from './store';
import './styles.css';

export interface CreateApplicationMapPluginOptions {
  applicationName?: string | undefined;
  activityOrder?: number | undefined;
  /** Keep the data/Agent bridge without contributing the map workbench. */
  showWorkbench?: boolean | undefined;
}

export function createApplicationMapPlugin(
  options: CreateApplicationMapPluginOptions = {},
): EditorPluginManifest {
  const plugin = defineEditorPlugin({
    id: 'shenbi.plugin.application-map',
    name: 'Application Map',
    version: '0.1.0',
    contributes: {
      activityBarItems: [
        {
          id: 'sitemap',
          modeId: 'ide',
          label: '网站地图',
          icon: Map,
          order: options.activityOrder ?? 20,
          section: 'main',
          closeAuxiliaryOnSelect: false,
          relatedViewIds: [APPLICATION_MAP_WORKBENCH_VIEW_ID],
          target: {
            type: 'workbenchMode',
            modeId: 'ide',
            panelId: APPLICATION_MAP_PANEL_ID,
            viewId: APPLICATION_MAP_WORKBENCH_VIEW_ID,
            label: '网站地图',
          },
        },
      ],
      primaryPanels: [
        {
          id: APPLICATION_MAP_PANEL_ID,
          modeId: 'ide',
          label: '网站地图',
          icon: Map,
          order: options.activityOrder ?? 2,
          render: () => <ApplicationMapSidePanel />,
        },
      ],
      workbenchViews: [
        {
          id: APPLICATION_MAP_WORKBENCH_VIEW_ID,
          modeId: 'ide',
          label: '应用网站地图',
          icon: Map,
          order: options.activityOrder ?? 2,
          render: (context, tab) => (
            <ApplicationMapWorkspace
              pluginContext={context}
              tab={tab}
              applicationName={options.applicationName}
            />
          ),
        },
      ],
      inspectorTabs: [
        {
          id: APPLICATION_MAP_INSPECTOR_ID,
          modeId: 'ide',
          label: '地图属性',
          icon: Map,
          order: 5,
          subscribe: subscribeApplicationMapEditorAvailability,
          shouldRender: () => Boolean(getApplicationMapEditorSnapshot().controller),
          render: () => <ApplicationMapInspector />,
        },
      ],
      commands: [
        {
          id: 'applicationMap.scan',
          title: '扫描现有应用并合并网站地图',
          category: '应用网站地图',
          execute: () => getApplicationMapEditorSnapshot().controller?.scan(),
        },
        {
          id: 'applicationMap.save',
          title: '保存应用网站地图',
          category: '应用网站地图',
          execute: () => getApplicationMapEditorSnapshot().controller?.save(),
        },
        {
          id: 'applicationMap.confirmBaseline',
          title: '确认应用网站地图基线',
          category: '应用网站地图',
          execute: () => getApplicationMapEditorSnapshot().controller?.confirmBaseline(),
        },
        {
          id: 'applicationMap.planSessionUpdated',
          title: '更新应用网站地图规划会话',
          category: '应用网站地图',
          when: 'false',
          execute: (_context, payload) => {
            if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return undefined;
            const session = payload as import('@shenbi/application-map').ApplicationMapPlanSession;
            if (typeof session.applicationId !== 'string' || typeof session.planId !== 'string') {
              return { accepted: false, reason: 'invalid-plan-session' };
            }
            publishApplicationMapPlanSession(session);
            return { accepted: true };
          },
        },
      ],
    },
  });
  if (options.showWorkbench !== false) return plugin;
  return {
    ...plugin,
    contributes: {
      ...plugin.contributes,
      // Override the builtin placeholder as well as removing the workbench.
      activityBarItems: [
        { id: 'sitemap', label: '网站地图', icon: Map, hidden: true, target: { type: 'action' } },
      ],
      primaryPanels: [],
      workbenchViews: [],
      inspectorTabs: [],
      commands:
        plugin.contributes?.commands?.filter(
          (command) => command.id === 'applicationMap.planSessionUpdated',
        ) ?? [],
    },
  };
}
