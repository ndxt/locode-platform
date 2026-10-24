import { workflowText } from './i18n';
import {
  defineEditorPlugin,
  type EditorPluginManifest,
  type InspectorTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { useDiagnosticStore } from '@shenbi/editor-ui';
import { Activity, FileText, Network, Shield, SlidersHorizontal } from 'lucide-react';
import { WorkflowCanvasRenderer } from './flow/WorkflowCanvasRenderer';
import { InstanceListView } from './instance/InstanceListView';
import { InstanceGraphView } from './instance/InstanceGraphView';
import { FlowPropsPanel } from './components/FlowPropsPanel';
import { InstanceProgressPanel } from './instance/InstanceProgressPanel';
import { FlowLogsPanel } from './components/FlowLogsPanel';
import { FlowLogicPanel } from './components/FlowLogicPanel';
import { FlowParamsPanel } from './components/FlowParamsPanel';
import { FlowNodePanel } from './flow/FlowNodePanel';
import { FlowCatalogsPanel } from './components/FlowCatalogsPanel';
import { getFlowInspectorState, subscribeFlowStore } from './flow-store';
import './styles/flow.css';

function isFlowInspectorTabVisible(
  context: InspectorTabRenderContext,
  options?: { instanceOnly?: boolean },
): boolean {
  if (
    context.file?.type &&
    context.file.type !== 'flow' &&
    context.file.type !== 'workflow.instance'
  ) {
    return false;
  }
  if (options?.instanceOnly) {
    return getFlowInspectorState().mode === 'instance';
  }
  if (context.file?.type === 'flow') {
    return true;
  }
  return getFlowInspectorState().mode === 'instance';
}
function getFlowOutlineBadgeCount(fileId?: string): number {
  if (!fileId) {
    return 0;
  }
  const diagnostics = useDiagnosticStore.getState().getFileDiagnostics(fileId);
  return diagnostics.filter(
    (diagnostic) => diagnostic.level === 'error' && diagnostic.target.nodeId,
  ).length;
}

export function createFlowManagementPlugin(): EditorPluginManifest {
  return defineEditorPlugin({
    id: 'shenbi.plugin.workflow',
    get name() {
      return workflowText('plugin.createFlowManagementPlugin.name.workflowManagement');
    },
    contributes: {
      workbenchViews: [
        {
          id: 'workflow.instances',
          order: 10,
          get label() {
            return workflowText(
              'plugin.createFlowManagementPlugin.contributes.workbenchViews.label.workflowInstanceList',
            );
          },
          icon: Network,
          render: (context, tab) => <InstanceListView pluginContext={context} tab={tab} />,
        },
        {
          id: 'workflow.instance',
          order: 11,
          get label() {
            return workflowText(
              'plugin.createFlowManagementPlugin.contributes.workbenchViews.label.workflowInstances',
            );
          },
          icon: Network,
          showWorkbenchToolbar: true,
          render: (context, tab) => <InstanceGraphView pluginContext={context} tab={tab} />,
        },
      ],
      fileContextPanels: [
        {
          id: 'flow.components',
          get label() {
            return workflowText(
              'plugin.createFlowManagementPlugin.contributes.fileContextPanels.label.components',
            );
          },
          fileTypes: ['flow'],
          defaultActive: true,
          order: 10,
          render: (context) => <FlowNodePanel context={context} />,
        },
        {
          id: 'flow.outline',
          get label() {
            return workflowText(
              'plugin.createFlowManagementPlugin.contributes.fileContextPanels.label.outline',
            );
          },
          fileTypes: ['flow', 'workflow.instance'],
          defaultActive: true,
          order: 20,
          badgeCount: (context) => getFlowOutlineBadgeCount(context.file?.id),
          render: (context) => <FlowCatalogsPanel context={context} />,
        },
        {
          id: 'flow.context',
          get label() {
            return workflowText(
              'plugin.createFlowManagementPlugin.contributes.fileContextPanels.label.context',
            );
          },
          fileTypes: ['flow', 'workflow.instance'],
          defaultActive: true,
          order: 30,
          render: (context) => <FlowParamsPanel context={context} />,
        },
      ],
      inspectorTabs: [
        {
          id: 'flow.props',
          get label() {
            return workflowText(
              'plugin.createFlowManagementPlugin.contributes.inspectorTabs.label.properties',
            );
          },
          icon: SlidersHorizontal,
          order: 10,
          shouldRender: isFlowInspectorTabVisible,
          subscribe: subscribeFlowStore,
          render: (context) => <FlowPropsPanel context={context} />,
        },
        {
          id: 'instance.progress',
          get label() {
            return workflowText(
              'plugin.createFlowManagementPlugin.contributes.inspectorTabs.label.progress',
            );
          },
          icon: Activity,
          order: 20,
          shouldRender: (ctx) => isFlowInspectorTabVisible(ctx, { instanceOnly: true }),
          subscribe: subscribeFlowStore,
          render: () => <InstanceProgressPanel />,
        },
        {
          id: 'flow.logs',
          get label() {
            return workflowText(
              'plugin.createFlowManagementPlugin.contributes.inspectorTabs.label.logs',
            );
          },
          icon: FileText,
          order: 25,
          shouldRender: (ctx) => isFlowInspectorTabVisible(ctx, { instanceOnly: true }),
          subscribe: subscribeFlowStore,
          render: (context) => <FlowLogsPanel context={context} />,
        },
        {
          id: 'flow.logic',
          get label() {
            return workflowText(
              'plugin.createFlowManagementPlugin.contributes.inspectorTabs.label.advanced',
            );
          },
          icon: Shield,
          order: 30,
          shouldRender: isFlowInspectorTabVisible,
          subscribe: subscribeFlowStore,
          render: () => <FlowLogicPanel />,
        },
      ],
      canvasRenderers: [
        {
          id: 'workflow-flow-canvas',
          fileTypes: ['flow'],
          order: 10,
          render: (context) => <WorkflowCanvasRenderer context={context} />,
        },
      ],
    },
  });
}
