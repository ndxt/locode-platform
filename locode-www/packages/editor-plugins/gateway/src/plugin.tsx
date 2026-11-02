import { gatewayText } from './i18n';
import type { GatewayHistoryStore } from './hooks/useGatewayHistory';
// ---------------------------------------------------------------------------
// Gateway Plugin Manifest
// ---------------------------------------------------------------------------

import React from 'react';
import { defineEditorPlugin, type EditorPluginManifest } from '@shenbi/editor-plugin-api';
import { GatewayNodePanel } from './components/GatewayNodePanel';
import { GatewayEditor } from './components/GatewayEditor';
import {
  createGatewayInspectorLogicTab,
  createGatewayInspectorPropsTab,
} from './components/GatewayInspectorPropsTab';
import { GatewayOutlinePanel } from './components/GatewayOutlinePanel';
import { GatewayContextPanel } from './components/GatewayContextPanel';
import { createGatewayHostAdapter } from './gateway-host-adapter';
import { resolveGatewayNodeSchemas } from './gateway-node-schemas';
import { isGatewayDocumentSchema } from './gateway-document';
import {
  applyGatewayMetaToDocument,
  getGatewayDebugHttpMethod,
  getGatewayRouteUrl,
} from './backend-flow';
import { inferGatewayInputSchema, inferGatewayOutputSchema } from './gateway-context';
import { useDiagnosticStore } from '@shenbi/editor-ui';

const RESOLVE_GATEWAY_SCHEMA_COMMAND_ID = 'locode.schema.resolveGatewaySchema';

function getGatewayOutlineBadgeCount(fileId?: string): number {
  if (!fileId) {
    return 0;
  }
  return useDiagnosticStore
    .getState()
    .getFileDiagnostics(fileId)
    .filter((issue) => issue.target.nodeId).length;
}

function getGatewayContextBadgeCount(fileId?: string): number {
  if (!fileId) {
    return 0;
  }
  return useDiagnosticStore
    .getState()
    .getFileDiagnostics(fileId)
    .filter((issue) => !issue.target.nodeId).length;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function createGatewayPlugin(historyStore?: GatewayHistoryStore): EditorPluginManifest {
  return defineEditorPlugin({
    id: 'shenbi.plugin.gateway',
    get name() {
      return gatewayText('plugin.name');
    },
    contributes: {
      fileContextPanels: [
        {
          id: 'components',
          get label() {
            return gatewayText('plugin.components');
          },
          docTypes: ['api'],
          defaultActive: true,
          order: 10,
          render: () => <GatewayNodePanel />,
        },
        {
          id: 'outline',
          get label() {
            return gatewayText('plugin.outline');
          },
          docTypes: ['api'],
          order: 20,
          badgeCount: (context) => getGatewayOutlineBadgeCount(context.file?.id),
          render: () => <GatewayOutlinePanel />,
        },
        {
          id: 'context',
          get label() {
            return gatewayText('plugin.context');
          },
          docTypes: ['api'],
          order: 30,
          badgeCount: (context) => getGatewayContextBadgeCount(context.file?.id),
          render: () => <GatewayContextPanel />,
        },
      ],
      inspectorTabs: [createGatewayInspectorPropsTab(), createGatewayInspectorLogicTab()],
      canvasRenderers: [
        {
          id: 'gateway-canvas',
          docTypes: ['api'],
          order: 10,
          render: (context) => {
            const hostAdapter = createGatewayHostAdapter(context);
            const interaction = context.canvasHost.interaction;
            return (
              <GatewayEditor
                key={`${historyStore?.identity ?? 'standalone'}:${context.file?.id ?? 'new'}`}
                historyStore={historyStore}
                isDirty={context.file.isDirty}
                {...(context.content
                  ? {
                      documentSchema:
                        context.content as unknown as import('./types').GatewayDocumentSchema,
                    }
                  : {})}
                {...(context.environment?.pluginContext
                  ? { pluginContext: context.environment.pluginContext }
                  : {})}
                {...(hostAdapter ? { hostAdapter } : {})}
                {...(interaction.activeTool
                  ? {
                      activeCanvasTool:
                        interaction.activeTool as import('@shenbi/editor-ui').CanvasToolMode,
                    }
                  : {})}
                {...(interaction.setActiveTool
                  ? {
                      setActiveCanvasTool: interaction.setActiveTool as (
                        mode: import('@shenbi/editor-ui').CanvasToolMode,
                      ) => void,
                    }
                  : {})}
                {...(interaction.onRuntimeReady
                  ? { onCanvasRuntimeReady: interaction.onRuntimeReady }
                  : {})}
                {...(context.document ? { documentContext: context.document } : {})}
              />
            );
          },
        },
      ],
      commands: [
        {
          id: RESOLVE_GATEWAY_SCHEMA_COMMAND_ID,
          get title() {
            return gatewayText('plugin.resolveSchema');
          },
          get category() {
            return gatewayText('plugin.schemaCategory');
          },
          get description() {
            return gatewayText('plugin.resolveSchemaDescription');
          },
          execute: async (context, payload) => {
            const payloadRecord = isRecord(payload) ? payload : {};
            const fileId = typeof payloadRecord.fileId === 'string' ? payloadRecord.fileId : '';
            const content = isGatewayDocumentSchema(payloadRecord.content)
              ? payloadRecord.content
              : fileId
                ? await context.filesystem?.readFile(fileId).catch(() => undefined)
                : undefined;
            if (!isGatewayDocumentSchema(content)) {
              return undefined;
            }
            const document = applyGatewayMetaToDocument(content);
            const nodeSchemas = await resolveGatewayNodeSchemas(context, document);
            return {
              fileId: fileId || document.id,
              fileName:
                typeof payloadRecord.fileName === 'string' ? payloadRecord.fileName : document.name,
              httpMethod: getGatewayDebugHttpMethod(document),
              taskType: document.meta?.taskType,
              requestBodyType: document.meta?.requestBodyType,
              routeUrl: getGatewayRouteUrl(document),
              inputSchema: inferGatewayInputSchema(document),
              outputSchema: inferGatewayOutputSchema(document, { nodeSchemas }),
            };
          },
        },
      ],
    },
  });
}
