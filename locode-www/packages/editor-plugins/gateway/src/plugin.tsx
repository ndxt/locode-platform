// ---------------------------------------------------------------------------
// Gateway Plugin Manifest
// ---------------------------------------------------------------------------

import React from 'react';
import {
  defineEditorPlugin,
  type EditorPluginManifest,
} from '@shenbi/editor-plugin-api';
import { GatewayNodePanel } from './components/GatewayNodePanel';
import { GatewayEditor } from './components/GatewayEditor';
import { createGatewayInspectorPropsTab } from './components/GatewayInspectorPropsTab';
import { GatewayOutlinePanel } from './components/GatewayOutlinePanel';
import { GatewayContextPanel } from './components/GatewayContextPanel';
import { createGatewayHostAdapter } from './gateway-host-adapter';
import { gatewayDiagnosticProvider } from './gateway-diagnostics';
import { useDiagnosticStore } from '@shenbi/editor-ui';

function isGatewayContextBadgeDiagnostic(diagnostic: {
  level: string;
  code: string;
  anchors?: { nodeId?: string | undefined } | undefined;
}) {
  return diagnostic.level === 'error' && (
    !diagnostic.anchors?.nodeId
    || diagnostic.code.startsWith('GW_CONTEXT_')
    || diagnostic.code.startsWith('GW_COMMAND_ENUM_')
  );
}

function getGatewayOutlineBadgeCount(fileId?: string): number {
  if (!fileId) {
    return 0;
  }
  const diagnostics = useDiagnosticStore.getState().getFileDiagnostics(fileId);
  return diagnostics.filter((diagnostic) => diagnostic.level === 'error' && diagnostic.anchors?.nodeId).length;
}

function getGatewayContextBadgeCount(fileId?: string): number {
  if (!fileId) {
    return 0;
  }
  const diagnostics = useDiagnosticStore.getState().getFileDiagnostics(fileId);
  return diagnostics.filter((diagnostic) => isGatewayContextBadgeDiagnostic(diagnostic)).length;
}

export function createGatewayPlugin(): EditorPluginManifest {
  return defineEditorPlugin({
    id: 'shenbi.plugin.gateway',
    name: 'API 工作流编辑器',
    contributes: {
      fileContextPanels: [
        {
          id: 'components',
          label: '组件',
          fileTypes: ['api'],
          defaultActive: true,
          order: 10,
          render: () => <GatewayNodePanel />,
        },
        {
          id: 'outline',
          label: '大纲',
          fileTypes: ['api'],
          order: 20,
          badgeCount: (context) => getGatewayOutlineBadgeCount(context.file?.id),
          render: () => <GatewayOutlinePanel />,
        },
        {
          id: 'context',
          label: '上下文',
          fileTypes: ['api'],
          order: 30,
          badgeCount: (context) => getGatewayContextBadgeCount(context.file?.id),
          render: () => <GatewayContextPanel />,
        },
      ],
      inspectorTabs: [
        createGatewayInspectorPropsTab(),
      ],
      canvasRenderers: [
        {
          id: 'gateway-canvas',
          fileTypes: ['api'],
          order: 10,
          render: (context) => {
            const hostAdapter = createGatewayHostAdapter(context);
            const interaction = context.canvasHost.interaction;
            return (
              <GatewayEditor
                {...(context.content ? { documentSchema: context.content as unknown as import('./types').GatewayDocumentSchema } : {})}
                {...(context.environment?.pluginContext ? { pluginContext: context.environment.pluginContext } : {})}
                {...(hostAdapter ? { hostAdapter } : {})}
                {...(interaction.activeTool ? { activeCanvasTool: interaction.activeTool as import('@shenbi/editor-ui').CanvasToolMode } : {})}
                {...(interaction.setActiveTool ? { setActiveCanvasTool: interaction.setActiveTool as (mode: import('@shenbi/editor-ui').CanvasToolMode) => void } : {})}
                {...(interaction.onRuntimeReady ? { onCanvasRuntimeReady: interaction.onRuntimeReady } : {})}
                {...(context.document ? { documentContext: context.document } : {})}
              />
            );
          },
        },
      ],
      diagnosticProviders: [
        gatewayDiagnosticProvider,
      ],
    },
  });
}
