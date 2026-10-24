import React from 'react';
import {
  mergeContributions,
  type InspectorTabContribution,
  type InspectorTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { i18n } from '@shenbi/i18n';
import { MousePointerClick, Palette, Shield, SlidersHorizontal } from 'lucide-react';
import { SetterPanel } from './SetterPanel';

export type BuiltinInspectorTabId = 'props' | 'style' | 'events' | 'logic' | 'actions';
export type {
  InspectorTabContribution,
  InspectorTabRenderContext,
} from '@shenbi/editor-plugin-api';

function getPatchHandlers(context: InspectorTabRenderContext) {
  return {
    onPatchProps: context.editing.onPatchProps,
    onPatchChildren: context.editing.onPatchChildren,
    onPatchColumns: context.editing.onPatchColumns,
    onPatchStyle: context.editing.onPatchStyle,
    onPatchEvents: context.editing.onPatchEvents,
    onPatchEventMeta: context.editing.onPatchEventMeta,
    onPatchLogic: context.editing.onPatchLogic,
  };
}

export function createBuiltinInspectorTabs(): InspectorTabContribution[] {
  const t = (key: string) => i18n.t(key, { ns: 'pluginSetter' });
  return [
    {
      id: 'props',
      get label() {
        return t('panel.props');
      },
      icon: SlidersHorizontal,
      fileTypes: ['page', 'mobile'],
      order: 10,
      render: (context) => {
        const handlers = getPatchHandlers(context);
        return (
          <SetterPanel
            activeTab="props"
            {...(context.editing.fieldErrors ? { fieldErrors: context.editing.fieldErrors } : {})}
            {...(context.document?.schema ? { schema: context.document.schema } : {})}
            {...(context.document?.onPatchSchema
              ? { onPatchSchema: context.document.onPatchSchema }
              : {})}
            {...(context.selection.selectedNode
              ? { selectedNode: context.selection.selectedNode }
              : {})}
            {...(context.selection.contract ? { contract: context.selection.contract } : {})}
            {...(handlers.onPatchProps ? { onPatchProps: handlers.onPatchProps } : {})}
            {...(handlers.onPatchChildren ? { onPatchChildren: handlers.onPatchChildren } : {})}
            {...(handlers.onPatchColumns ? { onPatchColumns: handlers.onPatchColumns } : {})}
            {...(handlers.onPatchEvents ? { onPatchEvents: handlers.onPatchEvents } : {})}
            {...(handlers.onPatchLogic ? { onPatchLogic: handlers.onPatchLogic } : {})}
            {...(context.selection.onSelectNode
              ? { onSelectNode: context.selection.onSelectNode }
              : {})}
            {...(context.environment?.pluginContext
              ? { pluginContext: context.environment.pluginContext }
              : {})}
          />
        );
      },
    },
    {
      id: 'events',
      get label() {
        return t('panel.events');
      },
      icon: MousePointerClick,
      fileTypes: ['page', 'mobile'],
      order: 20,
      render: (context) => {
        const handlers = getPatchHandlers(context);
        return (
          <SetterPanel
            activeTab="events"
            {...(context.document?.schema ? { schema: context.document.schema } : {})}
            {...(context.document?.onPatchSchema
              ? { onPatchSchema: context.document.onPatchSchema }
              : {})}
            {...(context.selection.selectedNode
              ? { selectedNode: context.selection.selectedNode }
              : {})}
            {...(context.selection.contract ? { contract: context.selection.contract } : {})}
            {...(context.selection.selectedNodeTreeId
              ? { selectedNodeTreeId: context.selection.selectedNodeTreeId }
              : {})}
            {...(handlers.onPatchProps ? { onPatchProps: handlers.onPatchProps } : {})}
            {...(handlers.onPatchEvents ? { onPatchEvents: handlers.onPatchEvents } : {})}
            {...(handlers.onPatchEventMeta ? { onPatchEventMeta: handlers.onPatchEventMeta } : {})}
            {...(context.environment?.pluginContext
              ? { pluginContext: context.environment.pluginContext }
              : {})}
            {...(context.commands?.onEventAssistNavigate
              ? { onEventAssistNavigate: context.commands.onEventAssistNavigate }
              : {})}
            {...(context.commands?.eventAssistOpenRequest
              ? { eventAssistOpenRequest: context.commands.eventAssistOpenRequest }
              : {})}
          />
        );
      },
    },
    {
      id: 'logic',
      get label() {
        return t('panel.logic');
      },
      icon: Shield,
      fileTypes: ['page', 'mobile'],
      order: 30,
      render: (context) => {
        const handlers = getPatchHandlers(context);
        return (
          <SetterPanel
            activeTab="logic"
            {...(context.selection.selectedNode
              ? { selectedNode: context.selection.selectedNode }
              : {})}
            {...(handlers.onPatchLogic ? { onPatchLogic: handlers.onPatchLogic } : {})}
          />
        );
      },
    },
    {
      id: 'style',
      get label() {
        return t('panel.style');
      },
      icon: Palette,
      fileTypes: ['page', 'mobile'],
      order: 40,
      render: (context) => {
        const handlers = getPatchHandlers(context);
        return (
          <SetterPanel
            activeTab="style"
            {...(context.document?.schema ? { schema: context.document.schema } : {})}
            {...(context.selection.selectedNode
              ? { selectedNode: context.selection.selectedNode }
              : {})}
            {...(handlers.onPatchStyle ? { onPatchStyle: handlers.onPatchStyle } : {})}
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
