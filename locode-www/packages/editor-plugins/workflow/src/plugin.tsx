import React from 'react';
import { defineEditorPlugin, type EditorPluginManifest } from '@shenbi/editor-plugin-api';
import type { CanvasToolMode } from '@shenbi/editor-ui';
import { useDiagnosticStore } from '@shenbi/editor-ui';
import { Network } from 'lucide-react';
import { FlowEditor } from './flow/FlowEditor';
import { FlowInstanceListView } from './instance/FlowInstanceListView';
import { FlowInstanceGraphView } from './instance/FlowInstanceGraphView';
import {
  createFlowInspectorProgressTab,
  createFlowInspectorLogicTab,
  createFlowInspectorPropsTab,
} from './flow/FlowInspectorPropsTab';
import { FlowManagementPanel } from './flow/FlowManagementPanel';
import { FlowNodePanel } from './flow/FlowNodePanel';
import { FlowOutlinePanel } from './flow/FlowOutlinePanel';
import { FlowContextPanel } from './flow/FlowContextPanel';
import { flowDiagnosticProvider } from './flow/flow-diagnostics';
import { isFlowDocumentSchema } from './flow-document';
import type { FlowDocumentSchema, FlowEditorMode } from './types';
import './styles/flow.css';

function getFlowOutlineBadgeCount(fileId?: string): number {
  if (!fileId) {
    return 0;
  }
  const diagnostics = useDiagnosticStore.getState().getFileDiagnostics(fileId);
  return diagnostics.filter(
    (diagnostic) => diagnostic.level === 'error' && diagnostic.anchors?.nodeId,
  ).length;
}

export function createFlowManagementPlugin(): EditorPluginManifest {
  return defineEditorPlugin({
    id: 'shenbi.plugin.workflow',
    name: '流程管理',
    contributes: {
      activityBarItems: [
        {
          id: 'workflow',
          label: '流程管理',
          icon: Network,
          order: 6,
          section: 'main',
          target: { type: 'panel', panelId: 'workflow' },
        },
      ],
      primaryPanels: [
        {
          id: 'workflow',
          label: '流程管理',
          order: 6,
          render: (context) => <FlowManagementPanel context={context} />,
        },
      ],
      workbenchViews: [
        {
          id: 'workflow.instances',
          order: 10,
          label: '流程实例列表',
          icon: Network,
          render: (context, tab) => <FlowInstanceListView pluginContext={context} tab={tab} />,
        },
        {
          id: 'workflow.instance',
          order: 11,
          label: '流程实例',
          icon: Network,
          render: (context, tab) => <FlowInstanceGraphView pluginContext={context} tab={tab} />,
        },
      ],
      fileContextPanels: [
        {
          id: 'flow.components',
          label: '组件',
          fileTypes: ['flow'],
          defaultActive: true,
          order: 10,
          render: (context) => <FlowNodePanel context={context} />,
        },
        {
          id: 'flow.outline',
          label: '大纲',
          fileTypes: ['flow'],
          order: 20,
          badgeCount: (context) => getFlowOutlineBadgeCount(context.file?.id),
          render: (context) => <FlowOutlinePanel context={context} />,
        },
        {
          id: 'flow.context',
          label: '上下文',
          fileTypes: ['flow'],
          order: 30,
          render: (context) => <FlowContextPanel context={context} />,
        },
      ],
      inspectorTabs: [
        createFlowInspectorPropsTab(),
        createFlowInspectorProgressTab(),
        createFlowInspectorLogicTab(),
      ],
      diagnosticProviders: [flowDiagnosticProvider],
      canvasRenderers: [
        {
          id: 'workflow-flow-canvas',
          fileTypes: ['flow'],
          order: 10,
          matches: (context) => !context.content || isFlowDocumentSchema(context.content),
          render: (context) => {
            const interaction = context.canvasHost.interaction;
            const content = isFlowDocumentSchema(context.content) ? context.content : undefined;
            return (
              <FlowEditor
                documentSchema={content as FlowDocumentSchema | undefined}
                fileId={context.file.id}
                fileName={context.file.name}
                pluginContext={context.environment.pluginContext}
                renderContext={context}
                readOnly={context.surface.readOnly}
                activeCanvasTool={interaction.activeTool as CanvasToolMode | undefined}
                setActiveCanvasTool={
                  interaction.setActiveTool as ((mode: CanvasToolMode) => void) | undefined
                }
                onCanvasRuntimeReady={interaction.onRuntimeReady}
                documentContext={context.document}
              />
            );
          },
        },
      ],
    },
  });
}
