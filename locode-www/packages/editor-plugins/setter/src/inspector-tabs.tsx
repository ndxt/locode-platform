import React from 'react';
import {
  mergeContributions,
  type InspectorTabContribution,
  type InspectorTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { i18n } from '@shenbi/i18n';
import { SetterPanel } from './SetterPanel';

export type BuiltinInspectorTabId = 'props' | 'style' | 'events' | 'logic' | 'actions';
export type { InspectorTabContribution, InspectorTabRenderContext } from '@shenbi/editor-plugin-api';

function getPatchHandlers(context: InspectorTabRenderContext) {
  return {
    onPatchProps: context.editing.onPatchProps,
    onPatchChildren: context.editing.onPatchChildren,
    onPatchColumns: context.editing.onPatchColumns,
    onPatchStyle: context.editing.onPatchStyle,
    onPatchEvents: context.editing.onPatchEvents,
    onPatchLogic: context.editing.onPatchLogic,
  };
}

export function createBuiltinInspectorTabs(): InspectorTabContribution[] {
  const t = (key: string) => i18n.t(key, { ns: 'pluginSetter' });
  return [
    {
      id: 'props',
      label: t('panel.props'),
      order: 10,
      render: (context) => {
        const handlers = getPatchHandlers(context);
        return (
          <SetterPanel
            activeTab="props"
            {...(context.document?.schema ? { schema: context.document.schema } : {})}
            {...(context.selection.selectedNode ? { selectedNode: context.selection.selectedNode } : {})}
            {...(context.selection.contract ? { contract: context.selection.contract } : {})}
            {...(handlers.onPatchProps ? { onPatchProps: handlers.onPatchProps } : {})}
            {...(handlers.onPatchChildren ? { onPatchChildren: handlers.onPatchChildren } : {})}
            {...(handlers.onPatchColumns ? { onPatchColumns: handlers.onPatchColumns } : {})}
            {...(handlers.onPatchLogic ? { onPatchLogic: handlers.onPatchLogic } : {})}
            {...(context.environment?.pluginContext ? { pluginContext: context.environment.pluginContext } : {})}
          />
        );
      },
    },
    {
      id: 'style',
      label: t('panel.style'),
      order: 20,
      render: (context) => {
        const handlers = getPatchHandlers(context);
        return (
          <SetterPanel
            activeTab="style"
            {...(context.document?.schema ? { schema: context.document.schema } : {})}
            {...(context.selection.selectedNode ? { selectedNode: context.selection.selectedNode } : {})}
            {...(handlers.onPatchStyle ? { onPatchStyle: handlers.onPatchStyle } : {})}
          />
        );
      },
    },
    {
      id: 'events',
      label: t('panel.events'),
      order: 30,
      render: (context) => {
        const handlers = getPatchHandlers(context);
        return (
          <SetterPanel
            activeTab="events"
            {...(context.document?.schema ? { schema: context.document.schema } : {})}
            {...(context.document?.onPatchSchema ? { onPatchSchema: context.document.onPatchSchema } : {})}
            {...(context.selection.selectedNode ? { selectedNode: context.selection.selectedNode } : {})}
            {...(context.selection.contract ? { contract: context.selection.contract } : {})}
            {...(handlers.onPatchEvents ? { onPatchEvents: handlers.onPatchEvents } : {})}
          />
        );
      },
    },
    {
      id: 'logic',
      label: t('panel.logic'),
      order: 40,
      render: (context) => {
        const handlers = getPatchHandlers(context);
        return (
          <SetterPanel
            activeTab="logic"
            {...(context.selection.selectedNode ? { selectedNode: context.selection.selectedNode } : {})}
            {...(handlers.onPatchLogic ? { onPatchLogic: handlers.onPatchLogic } : {})}
          />
        );
      },
    },
  ];
}

export function resolveInspectorTabs(
  extensions?: InspectorTabContribution[],
): InspectorTabContribution[] {
  return mergeContributions(createBuiltinInspectorTabs(), extensions);
}
