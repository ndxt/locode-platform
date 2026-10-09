import React from 'react';
import {
  type InspectorTabContribution,
  type InspectorTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { i18n } from '@shenbi/i18n';
import { Shield, SlidersHorizontal } from 'lucide-react';
import { SetterPanel } from '@shenbi/editor-plugin-setter';
import type { SchemaNode } from '@shenbi/schema';
import { GatewayConfigPanel } from './GatewayConfigPanel';
import { GatewayDocumentConfigPanel } from './GatewayDocumentConfigPanel';
import { useGatewayInspectorState } from './gateway-inspector-state';
import { NODE_CONTRACTS, type GatewayNodeKind } from '../types';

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

  if (gatewayInspector.selectedNode && gatewayInspector.onUpdateNodeConfig) {
    return (
      <GatewayConfigPanel
        fileId={gatewayInspector.fileId}
        moduleId={gatewayInspector.documentMeta?.moduleId}
        selectedNode={gatewayInspector.selectedNode}
        onUpdateConfig={gatewayInspector.onUpdateNodeConfig}
        variant="inspector"
        {...(gatewayInspector.variableOptions
          ? { variableOptions: gatewayInspector.variableOptions }
          : {})}
        {...(context.environment?.pluginContext
          ? { pluginContext: context.environment.pluginContext }
          : {})}
      />
    );
  }

  if (gatewayInspector.onDocumentMetaChange) {
    return (
      <GatewayDocumentConfigPanel
        fileId={gatewayInspector.fileId}
        pluginContext={context.environment?.pluginContext}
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
      {...(context.environment?.pluginContext
        ? { pluginContext: context.environment.pluginContext }
        : {})}
    />
  );
}

export function createGatewayInspectorPropsTab(): InspectorTabContribution {
  return {
    id: 'gateway-props',
    get label() {
      return i18n.t('pluginSetter:panel.props');
    },
    icon: SlidersHorizontal,
    fileTypes: ['api'],
    order: 10,
    render: (context) => <GatewayInspectorPropsContent context={context} />,
  };
}

function GatewayInspectorLogicContent() {
  const gatewayInspector = useGatewayInspectorState();
  const selectedNode = gatewayInspector.selectedNode;
  const kind = selectedNode?.data.kind as GatewayNodeKind | undefined;
  const contract = kind ? NODE_CONTRACTS[kind] : undefined;
  const setterNode = React.useMemo<SchemaNode | undefined>(() => {
    if (!selectedNode || !contract) {
      return undefined;
    }
    return {
      id: selectedNode.id,
      component: contract.componentType,
      props: {
        ...selectedNode.data.config,
        name: selectedNode.data.label,
      } as SchemaNode['props'] & Record<string, unknown>,
    };
  }, [contract, selectedNode]);
  const handlePatchProps = React.useCallback(
    (patch: Record<string, unknown>) => {
      if (!selectedNode || !gatewayInspector.onUpdateNodeConfig) {
        return;
      }
      const nextLabel =
        typeof patch.name === 'string' && patch.name.trim() ? patch.name.trim() : undefined;
      const nextConfig = { ...patch };
      delete nextConfig.name;
      gatewayInspector.onUpdateNodeConfig(
        selectedNode.id,
        nextConfig,
        nextLabel ? { label: nextLabel } : undefined,
      );
    },
    [gatewayInspector, selectedNode],
  );

  return (
    <SetterPanel
      activeTab="logic"
      logicPanelMode="props-json-only"
      {...(setterNode ? { selectedNode: setterNode } : {})}
      {...(gatewayInspector.onUpdateNodeConfig ? { onPatchProps: handlePatchProps } : {})}
    />
  );
}

export function createGatewayInspectorLogicTab(): InspectorTabContribution {
  return {
    id: 'gateway-logic',
    get label() {
      return i18n.t('pluginSetter:panel.logic');
    },
    icon: Shield,
    fileTypes: ['api'],
    order: 30,
    render: () => <GatewayInspectorLogicContent />,
  };
}
