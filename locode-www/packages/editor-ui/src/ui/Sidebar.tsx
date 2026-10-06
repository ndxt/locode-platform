import { i18n } from '@shenbi/i18n/core';
import React, { useEffect, useMemo, useState } from 'react';
import type { ComponentContract } from '@shenbi/schema';
import type {
  CanvasRendererSidebarPointerDragRequest,
  PagePanelOpenMethodRequest,
  PluginContext,
  SchemaTreeNode,
} from '@shenbi/editor-plugin-api';
import {
  resolveSidebarTabs,
  type SidebarTabContribution,
  type SidebarTabRenderContext,
} from './sidebar-tabs';
import { useDiagnosticStore } from '../store/diagnosticStore';
import { PanelSidecarProvider, type PanelSidecarResizeState } from './PanelSidecar';
import type { ComponentQuickInsertPresetRequest } from '../component-presets/quick-insert-presets';
export type {
  CreateFilesSidebarTabOptions,
  SidebarTabContribution,
  SidebarTabRenderContext,
} from './sidebar-tabs';
export { createFilesSidebarTab } from './sidebar-tabs';

export interface SidebarProps {
  contracts?: ComponentContract[];
  treeNodes?: SchemaTreeNode[];
  /** Unscoped full tree (for the subview panel). */
  fullTreeNodes?: SchemaTreeNode[];
  selectedNodeId?: string;
  onSelectNode?: (nodeId: string) => void;
  onEnterSubview?: (treeId: string) => void;
  onInsertComponent?: (componentType: string) => string | undefined;
  onInsertComponentPreset?: (request: ComponentQuickInsertPresetRequest) => string | undefined;
  onStartDragComponent?: (
    componentType: string,
    request?: CanvasRendererSidebarPointerDragRequest,
  ) => void;
  onEndDragComponent?: () => void;
  pagePanelOpenMethodRequest?: PagePanelOpenMethodRequest | undefined;
  activeTabId?: string;
  onChangeActiveTab?: (tabId: string) => void;
  tabs?: SidebarTabContribution[];
  pluginContext?: PluginContext;
  activeFile?: { id: string; name: string; type: string } | undefined;
  sidecarResize?: PanelSidecarResizeState | undefined;
}

export function Sidebar({
  contracts,
  treeNodes,
  fullTreeNodes,
  selectedNodeId,
  onSelectNode,
  onEnterSubview,
  onInsertComponent,
  onStartDragComponent,
  onEndDragComponent,
  pagePanelOpenMethodRequest,
  activeTabId,
  onChangeActiveTab,
  tabs,
  pluginContext,
  activeFile,
  sidecarResize,
}: SidebarProps) {
  const [innerActiveTab, setInnerActiveTab] = useState<string>('components');

  // Subscribe to live schema from pluginContext.document
  const [liveSchema, setLiveSchema] = useState(() => pluginContext?.document?.getSchema?.());
  useEffect(() => {
    if (!pluginContext?.document) return undefined;
    // Seed with current schema
    setLiveSchema(pluginContext.document.getSchema?.());
    // Subscribe to changes
    const unsub = pluginContext.document.subscribe?.((schema) => setLiveSchema(schema));
    return unsub;
  }, [pluginContext?.document]);

  const diagnosticFileId = React.useMemo(() => {
    const resolvedActiveFileId = activeFile?.id?.trim();
    if (resolvedActiveFileId) {
      return resolvedActiveFileId;
    }
    const resolvedSchemaId =
      liveSchema && typeof liveSchema === 'object' && 'id' in liveSchema
        ? String(liveSchema.id ?? '').trim()
        : '';
    return resolvedSchemaId || undefined;
  }, [activeFile?.id, liveSchema]);

  // Force rerender when diagnostics change so badge counts update across tabs
  useDiagnosticStore((state) =>
    diagnosticFileId ? state.files[diagnosticFileId]?.updatedAt : undefined,
  );

  const renderContext = useMemo<SidebarTabRenderContext>(
    () => ({
      ...(activeFile
        ? { file: { id: activeFile.id, name: activeFile.name, type: activeFile.type } }
        : {}),
      document: {
        ...(liveSchema ? { schema: liveSchema } : {}),
        onPatchSchema: (patch) => {
          if (!liveSchema || !pluginContext?.document?.replaceSchema) return;
          pluginContext.document.replaceSchema({ ...liveSchema, ...patch });
        },
      },
      selection: {
        ...(treeNodes ? { treeNodes } : {}),
        ...(fullTreeNodes ? { fullTreeNodes } : {}),
        ...(selectedNodeId ? { selectedNodeId } : {}),
        ...(onSelectNode ? { onSelectNode } : {}),
        ...(onEnterSubview ? { onEnterSubview } : {}),
      },
      commands: {
        ...(onInsertComponent ? { onInsertComponent } : {}),
        ...(onStartDragComponent ? { onStartDragComponent } : {}),
        ...(onEndDragComponent ? { onEndDragComponent } : {}),
        ...(pagePanelOpenMethodRequest ? { pagePanelOpenMethodRequest } : {}),
      },
      environment: {
        ...(contracts ? { contracts } : {}),
        ...(pluginContext ? { pluginContext } : {}),
      },
    }),
    [
      activeFile,
      contracts,
      fullTreeNodes,
      liveSchema,
      onEndDragComponent,
      onEnterSubview,
      onInsertComponent,
      onSelectNode,
      onStartDragComponent,
      pagePanelOpenMethodRequest,
      pluginContext,
      selectedNodeId,
      treeNodes,
    ],
  );
  const resolvedTabs = useMemo(() => resolveSidebarTabs(tabs), [tabs]);
  const isTabDisabled = (tab: SidebarTabContribution) => {
    return typeof tab.disabled === 'function' ? tab.disabled(renderContext) : Boolean(tab.disabled);
  };
  const getTabDisabledReason = (tab: SidebarTabContribution) => {
    return typeof tab.disabledReason === 'function'
      ? tab.disabledReason(renderContext)
      : tab.disabledReason;
  };
  const activeTab = activeTabId ?? innerActiveTab;
  const setActiveTab = (nextTabId: string) => {
    const nextTab = resolvedTabs.find((tab) => tab.id === nextTabId);
    if (nextTab && isTabDisabled(nextTab)) {
      return;
    }
    if (activeTabId === undefined) {
      setInnerActiveTab(nextTabId);
    }
    onChangeActiveTab?.(nextTabId);
  };

  useEffect(() => {
    if (resolvedTabs.length === 0) {
      return;
    }
    const hasActiveTab = resolvedTabs.some((tab) => tab.id === activeTab && !isTabDisabled(tab));
    const fallbackTabId = resolvedTabs.find((tab) => !isTabDisabled(tab))?.id;
    if (!hasActiveTab && fallbackTabId) {
      setActiveTab(fallbackTabId);
    }
  }, [activeTab, resolvedTabs, activeTabId, renderContext]);

  const activeTabDefinition =
    resolvedTabs.find((tab) => tab.id === activeTab && !isTabDisabled(tab)) ??
    resolvedTabs.find((tab) => !isTabDisabled(tab)) ??
    undefined;
  const allowActiveTabOverflow = Boolean(activeTabDefinition?.allowOverflow);

  return (
    <div
      className={`relative w-full h-full min-h-0 bg-bg-sidebar border-r border-border-ide flex flex-col shrink-0 ${allowActiveTabOverflow ? 'overflow-visible' : 'overflow-hidden'}`}
    >
      <PanelSidecarProvider resize={sidecarResize}>
        <div className="h-9 flex items-center border-b border-border-ide shrink-0 bg-bg-panel px-1">
          {resolvedTabs.map((tab) => (
            <TabItem
              key={tab.id}
              label={tab.label}
              badgeCount={tab.badgeCount?.(renderContext)}
              active={activeTab === tab.id}
              disabled={isTabDisabled(tab)}
              disabledReason={getTabDisabledReason(tab)}
              onClick={() => setActiveTab(tab.id)}
            />
          ))}
        </div>

        <div
          className={`flex-1 min-h-0 ${allowActiveTabOverflow ? 'overflow-visible' : 'overflow-hidden'}`}
        >
          {activeTabDefinition ? (
            <div
              style={{ height: '100%' }}
              className={`min-h-0 ${allowActiveTabOverflow ? 'overflow-visible' : ''}`}
            >
              {activeTabDefinition.render(renderContext)}
            </div>
          ) : null}
        </div>
      </PanelSidecarProvider>
    </div>
  );
}

function TabItem({
  label,
  active,
  badgeCount,
  disabled,
  disabledReason,
  onClick,
}: {
  label: string;
  active: boolean;
  badgeCount?: number | undefined;
  disabled?: boolean | undefined;
  disabledReason?: string | undefined;
  onClick: () => void;
}) {
  return (
    <div
      role="button"
      aria-disabled={disabled}
      title={disabled ? disabledReason : undefined}
      onClick={disabled ? undefined : onClick}
      className={`
        flex-1 h-full flex items-center justify-center text-[10px] font-bold uppercase tracking-wider border-b-2 transition-colors mx-0.5
        ${disabled ? 'cursor-not-allowed border-transparent text-text-secondary/35' : 'cursor-pointer'}
        ${active && !disabled ? 'border-primary text-text-primary bg-bg-sidebar' : disabled ? '' : 'border-transparent text-text-secondary hover:text-text-primary hover:bg-bg-activity-bar'}
      `}
    >
      <div className="flex items-center gap-1.5">
        <span>{label}</span>
        {badgeCount != null && badgeCount > 0 ? (
          <span
            className="inline-flex h-[16px] min-w-[16px] shrink-0 items-center justify-center rounded-full border border-red-500/40 bg-red-500/20 px-1 text-[10px] font-bold leading-none text-red-500"
            title={i18n.t('sidebar.problemCount', { ns: 'editorUi', count: badgeCount })}
          >
            {badgeCount > 99 ? '99+' : badgeCount}
          </span>
        ) : null}
      </div>
    </div>
  );
}
