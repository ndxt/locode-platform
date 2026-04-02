import React, { useEffect, useMemo, useState } from 'react';
import type { ComponentContract } from '@shenbi/schema';
import type { PluginContext, SchemaTreeNode } from '@shenbi/editor-plugin-api';
import {
  resolveSidebarTabs,
  type SidebarTabContribution,
  type SidebarTabRenderContext,
} from './sidebar-tabs';
export type {
  CreateFilesSidebarTabOptions,
  SidebarTabContribution,
  SidebarTabRenderContext,
} from './sidebar-tabs';
export { createFilesSidebarTab } from './sidebar-tabs';

export interface SidebarProps {
  contracts?: ComponentContract[];
  treeNodes?: SchemaTreeNode[];
  selectedNodeId?: string;
  onSelectNode?: (nodeId: string) => void;
  onInsertComponent?: (componentType: string) => void;
  onStartDragComponent?: (componentType: string) => void;
  onEndDragComponent?: () => void;
  activeTabId?: string;
  onChangeActiveTab?: (tabId: string) => void;
  tabs?: SidebarTabContribution[];
  pluginContext?: PluginContext;
  activeFile?: { id: string; name: string; type: string } | undefined;
}

export function Sidebar({
  contracts,
  treeNodes,
  selectedNodeId,
  onSelectNode,
  onInsertComponent,
  onStartDragComponent,
  onEndDragComponent,
  activeTabId,
  onChangeActiveTab,
  tabs,
  pluginContext,
  activeFile,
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

  const renderContext = useMemo<SidebarTabRenderContext>(() => ({
    ...(activeFile ? { file: { id: activeFile.id, name: activeFile.name, type: activeFile.type } } : {}),
    document: {
      ...(liveSchema ? { schema: liveSchema } : {}),
      onPatchSchema: (patch) => {
        if (!liveSchema || !pluginContext?.document?.replaceSchema) return;
        pluginContext.document.replaceSchema({ ...liveSchema, ...patch });
      },
    },
    selection: {
      ...(treeNodes ? { treeNodes } : {}),
      ...(selectedNodeId ? { selectedNodeId } : {}),
      ...(onSelectNode ? { onSelectNode } : {}),
    },
    commands: {
      ...(onInsertComponent ? { onInsertComponent } : {}),
      ...(onStartDragComponent ? { onStartDragComponent } : {}),
      ...(onEndDragComponent ? { onEndDragComponent } : {}),
    },
    environment: {
      ...(contracts ? { contracts } : {}),
      ...(pluginContext ? { pluginContext } : {}),
    },
  }), [
    activeFile,
    contracts,
    liveSchema,
    onEndDragComponent,
    onInsertComponent,
    onSelectNode,
    onStartDragComponent,
    pluginContext,
    selectedNodeId,
    treeNodes,
  ]);
  const resolvedTabs = useMemo(() => resolveSidebarTabs(tabs), [tabs]);
  const activeTab = activeTabId ?? innerActiveTab;
  const setActiveTab = (nextTabId: string) => {
    if (activeTabId === undefined) {
      setInnerActiveTab(nextTabId);
    }
    onChangeActiveTab?.(nextTabId);
  };

  useEffect(() => {
    if (resolvedTabs.length === 0) {
      return;
    }
    const hasActiveTab = resolvedTabs.some((tab) => tab.id === activeTab);
    const fallbackTabId = resolvedTabs[0]?.id;
    if (!hasActiveTab && fallbackTabId) {
      setActiveTab(fallbackTabId);
    }
  }, [activeTab, resolvedTabs, activeTabId]);

  const activeTabDefinition = resolvedTabs.find((tab) => tab.id === activeTab) ?? resolvedTabs[0] ?? undefined;

  return (
    <div className="w-full h-full bg-bg-sidebar border-r border-border-ide flex flex-col shrink-0 overflow-hidden">
      <div className="h-9 flex items-center border-b border-border-ide shrink-0 bg-bg-panel px-1">
        {resolvedTabs.map((tab) => (
          <TabItem
            key={tab.id}
            label={tab.label}
            active={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
          />
        ))}
      </div>
      
      <div className="flex-1 overflow-hidden">
        {activeTabDefinition ? (
          <div style={{ height: '100%' }}>
            {activeTabDefinition.render(renderContext)}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function TabItem({ label, active, onClick }: { label: string, active: boolean, onClick: () => void }) {
  return (
    <div 
      onClick={onClick}
      className={`
        flex-1 h-full flex items-center justify-center text-[10px] font-bold uppercase tracking-wider cursor-pointer border-b-2 transition-colors mx-0.5
        ${active ? 'border-primary text-text-primary bg-bg-sidebar' : 'border-transparent text-text-secondary hover:text-text-primary hover:bg-bg-activity-bar'}
      `}
    >
      {label}
    </div>
  );
}
