import React from 'react';
import { Waypoints } from 'lucide-react';
import { defineEditorPlugin, type EditorPluginManifest } from '@shenbi/editor-plugin-api';
import { OntologySidePanel } from './components/OntologySidePanel';
import { OntologyStudioApp } from './components/OntologyStudioApp';
import './styles.css';

export const ONTOLOGY_STUDIO_PANEL_ID = 'ontology-studio-panel';
export const ONTOLOGY_STUDIO_VIEW_ID = 'ontology-studio-mockup';

export interface CreateOntologyStudioPluginOptions {
  activityOrder?: number | undefined;
}

/**
 * Ontology Studio 插件：在 IDE 左侧导航最上方（网站地图 order=20 之上）注册入口。
 * 当前为 M0.1 原型（React + @xyflow/react，与其他插件同技术栈，演示数据）；
 * M6 按 ontology-development-plan.md §7.1 替换为真实实现，入口注册保持不变。
 */
export function createOntologyStudioPlugin(
  options: CreateOntologyStudioPluginOptions = {},
): EditorPluginManifest {
  const order = options.activityOrder ?? 10;
  return defineEditorPlugin({
    id: 'shenbi.plugin.ontology-studio',
    name: 'Ontology Studio',
    version: '0.1.0',
    contributes: {
      activityBarItems: [
        {
          id: 'ontology-studio',
          modeId: 'ide',
          label: '本体设计',
          icon: Waypoints,
          order,
          section: 'main',
          closeAuxiliaryOnSelect: false,
          relatedViewIds: [ONTOLOGY_STUDIO_VIEW_ID],
          target: {
            type: 'workbenchMode',
            modeId: 'ide',
            panelId: ONTOLOGY_STUDIO_PANEL_ID,
            viewId: ONTOLOGY_STUDIO_VIEW_ID,
            label: '本体设计',
          },
        },
      ],
      primaryPanels: [
        {
          id: ONTOLOGY_STUDIO_PANEL_ID,
          modeId: 'ide',
          label: '本体设计',
          icon: Waypoints,
          order,
          render: () => <OntologySidePanel />,
        },
      ],
      workbenchViews: [
        {
          id: ONTOLOGY_STUDIO_VIEW_ID,
          modeId: 'ide',
          label: '本体设计 · 效果图原型',
          icon: Waypoints,
          order,
          render: () => <OntologyStudioApp />,
        },
      ],
    },
  });
}
