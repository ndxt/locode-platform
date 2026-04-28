import React from 'react';
import { type InspectorTabContribution, type InspectorTabRenderContext } from '@shenbi/editor-plugin-api';
import { i18n } from '@shenbi/i18n';
import { Shield } from 'lucide-react';
import { SetterPanel } from '@shenbi/editor-plugin-setter';
import { GatewayDocumentConfigPanel } from './GatewayDocumentConfigPanel';
import { useGatewayInspectorState } from './gateway-inspector-state';

function getPatchHandlers(context: InspectorTabRenderContext) {
  return {
    onPatchProps: context.editing.onPatchProps,
    onPatchColumns: context.editing.onPatchColumns,
    onPatchLogic: context.editing.onPatchLogic,
  };
}

function GatewayInspectorPropsContent({ context }: { context: InspectorTabRenderContext }) {
  const gatewayInspector = useGatewayInspectorState();
  const handlers = getPatchHandlers(context);

  if (gatewayInspector.onDocumentMetaChange) {
    return (
      <GatewayDocumentConfigPanel
        fileId={gatewayInspector.fileId}
        meta={gatewayInspector.documentMeta}
        onChange={gatewayInspector.onDocumentMetaChange}
      />
    );
  }

  return (
    <SetterPanel
      activeTab="props"
      {...(context.document?.schema ? { schema: context.document.schema } : {})}
      {...(context.selection.selectedNode ? { selectedNode: context.selection.selectedNode } : {})}
      {...(context.selection.contract ? { contract: context.selection.contract } : {})}
      {...(handlers.onPatchProps ? { onPatchProps: handlers.onPatchProps } : {})}
      {...(handlers.onPatchColumns ? { onPatchColumns: handlers.onPatchColumns } : {})}
      {...(handlers.onPatchLogic ? { onPatchLogic: handlers.onPatchLogic } : {})}
      {...(context.environment?.pluginContext ? { pluginContext: context.environment.pluginContext } : {})}
    />
  );
}

export function createGatewayInspectorPropsTab(): InspectorTabContribution {
  return {
    id: 'props',
    label: i18n.t('pluginSetter:panel.props'),
    fileTypes: ['api'],
    order: 10,
    render: (context) => <GatewayInspectorPropsContent context={context} />,
  };
}

function GatewayInspectorLogicContent({ context }: { context: InspectorTabRenderContext }) {
  const handlers = getPatchHandlers(context);
  return (
    <SetterPanel
      activeTab="logic"
      {...(context.selection.selectedNode ? { selectedNode: context.selection.selectedNode } : {})}
      {...(handlers.onPatchLogic ? { onPatchLogic: handlers.onPatchLogic } : {})}
    />
  );
}

export function createGatewayInspectorLogicTab(): InspectorTabContribution {
  return {
    id: 'logic',
    label: i18n.t('pluginSetter:panel.logic'),
    icon: Shield,
    fileTypes: ['api'],
    order: 30,
    render: (context) => <GatewayInspectorLogicContent context={context} />,
  };
}
