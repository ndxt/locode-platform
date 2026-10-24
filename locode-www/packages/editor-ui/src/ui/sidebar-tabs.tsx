import React from 'react';
import { useDiagnosticStore } from '../store/diagnosticStore';
import {
  mergeContributions,
  type SidebarTabContribution,
  type SidebarTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { i18n } from '@shenbi/i18n';
import {
  createFilesSidebarTab,
  type CreateFilesSidebarTabOptions,
} from '@shenbi/editor-plugin-files';
import { ComponentPanel } from '../panels/ComponentPanel';
import { PagePanel } from '../panels/PagePanel';
import { SchemaTree } from '../panels/SchemaTree';
import { ModulePanel } from '../panels/ModulePanel';

export type { SidebarTabContribution, SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
export type { CreateFilesSidebarTabOptions } from '@shenbi/editor-plugin-files';

function getProjectionFileId(context: SidebarTabRenderContext): string | undefined {
  const activeFileId = context.file?.id?.trim();
  if (activeFileId) {
    return activeFileId;
  }
  const schemaId =
    context.document?.schema && 'id' in context.document.schema
      ? String(context.document.schema.id ?? '').trim()
      : '';
  return schemaId || undefined;
}

function getComponentIssueCount(context: SidebarTabRenderContext): number {
  const fileId = getProjectionFileId(context);
  if (!fileId) {
    return 0;
  }
  const projection = useDiagnosticStore.getState().getFileProjection(fileId);
  return Object.values(projection.nodeIssueCount).reduce((sum, count) => sum + count, 0);
}

function getContextIssueCount(context: SidebarTabRenderContext): number {
  const fileId = getProjectionFileId(context);
  if (!fileId) {
    return 0;
  }
  const projection = useDiagnosticStore.getState().getFileProjection(fileId);
  const componentIssues = getComponentIssueCount(context);
  return Math.max(0, projection.fileIssueCount - componentIssues);
}

export function createBuiltinSidebarTabs(): SidebarTabContribution[] {
  return [
    {
      id: 'components',
      get label() {
        return i18n.t('workbench.components', { ns: 'editorUi' });
      },
      order: 10,
      render: ({ commands, environment }) => (
        <ComponentPanel
          {...(environment.contracts ? { contracts: environment.contracts } : {})}
          {...(commands.onInsertComponent ? { onInsert: commands.onInsertComponent } : {})}
          {...(commands.onStartDragComponent ? { onStartDrag: commands.onStartDragComponent } : {})}
          {...(commands.onEndDragComponent ? { onEndDrag: commands.onEndDragComponent } : {})}
        />
      ),
    },
    {
      id: 'outline',
      get label() {
        return i18n.t('workbench.outline', { ns: 'editorUi' });
      },
      order: 20,
      badgeCount: (context) => getComponentIssueCount(context),
      render: (context) => {
        const fileId = getProjectionFileId(context);
        return (
          <SchemaTree
            {...(context.selection.treeNodes ? { nodes: context.selection.treeNodes } : {})}
            {...(context.selection.selectedNodeId
              ? { selectedNodeId: context.selection.selectedNodeId }
              : {})}
            {...(context.selection.onSelectNode
              ? { onSelect: context.selection.onSelectNode }
              : {})}
            {...(context.environment.contracts ? { contracts: context.environment.contracts } : {})}
            {...(fileId ? { fileId } : {})}
            hideModules
          />
        );
      },
    },
    {
      id: 'subviews',
      get label() {
        return i18n.t('workbench.subviews', { ns: 'editorUi', defaultValue: '子视图' });
      },
      order: 25,
      render: (context) => {
        const fileId = getProjectionFileId(context);
        return (
          <ModulePanel
            {...((context.selection.fullTreeNodes ?? context.selection.treeNodes)
              ? { treeNodes: context.selection.fullTreeNodes ?? context.selection.treeNodes }
              : {})}
            {...(context.selection.selectedNodeId
              ? { selectedNodeId: context.selection.selectedNodeId }
              : {})}
            {...(context.selection.onSelectNode
              ? { onSelectNode: context.selection.onSelectNode }
              : {})}
            {...(context.selection.onEnterSubview
              ? { onEnterSubview: context.selection.onEnterSubview }
              : {})}
            {...(context.environment.contracts ? { contracts: context.environment.contracts } : {})}
            {...(fileId ? { fileId } : {})}
          />
        );
      },
    },
    {
      id: 'sidebar-data',
      get label() {
        return i18n.t('workbench.data', { ns: 'editorUi' });
      },
      order: 30,
      allowOverflow: true,
      badgeCount: (context) => getContextIssueCount(context),
      render: (context) => {
        const fileId = getProjectionFileId(context);
        return (
          <PagePanel
            schema={context.document?.schema}
            onPatchSchema={context.document?.onPatchSchema}
            {...(fileId ? { fileId } : {})}
            pluginContext={context.environment?.pluginContext}
            {...(context.commands.pagePanelOpenMethodRequest
              ? { openMethodRequest: context.commands.pagePanelOpenMethodRequest }
              : {})}
          />
        );
      },
    },
  ];
}

export function resolveSidebarTabs(
  extensions?: SidebarTabContribution[],
): SidebarTabContribution[] {
  return mergeContributions([], extensions);
}
export { createFilesSidebarTab };
