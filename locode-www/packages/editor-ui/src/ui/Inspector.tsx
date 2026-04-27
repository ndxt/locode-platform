import React, { useEffect, useMemo, useState } from 'react';
import type { ComponentContract, PageSchema, SchemaNode } from '@shenbi/schema';
import type { FileContributionContext, PluginContext } from '@shenbi/editor-plugin-api';
import {
  resolveInspectorTabs,
  type InspectorTabContribution,
  type InspectorTabRenderContext,
} from './inspector-tabs';
export type { InspectorTabContribution, InspectorTabRenderContext } from './inspector-tabs';

type InspectorTab = string;

export interface InspectorProps {
  activeFile?: FileContributionContext;
  selectedNode?: SchemaNode;
  contract?: ComponentContract;
  onPatchProps?: (patch: Record<string, unknown>) => void;
  onPatchChildren?: (children: unknown) => void;
  onPatchColumns?: (columns: unknown[]) => void;
  onPatchStyle?: (patch: Record<string, unknown>) => void;
  onPatchEvents?: (patch: Record<string, unknown>) => void;
  onPatchLogic?: (patch: Record<string, unknown>) => void;
  tabs?: InspectorTabContribution[];
  pluginContext?: PluginContext;
}

export function Inspector({
  activeFile,
  selectedNode,
  contract,
  onPatchProps,
  onPatchChildren,
  onPatchColumns,
  onPatchStyle,
  onPatchEvents,
  onPatchLogic,
  tabs,
  pluginContext,
}: InspectorProps) {
  const [activeTab, setActiveTab] = useState<InspectorTab>('props');
  const handlePatchSchema = useMemo(() => {
    return (patch: Partial<PageSchema>) => {
      const document = pluginContext?.document;
      if (!document?.replaceSchema) {
        return;
      }
      const current = document.getSchema?.();
      if (!current) {
        return;
      }
      document.replaceSchema({
        ...current,
        ...patch,
      });
    };
  }, [pluginContext?.document]);

  // Subscribe to live schema from pluginContext.document
  const [liveSchema, setLiveSchema] = useState<PageSchema | undefined>(() =>
    pluginContext?.document?.getSchema?.(),
  );
  useEffect(() => {
    if (!pluginContext?.document) return undefined;
    setLiveSchema(pluginContext.document.getSchema?.());
    const unsub = pluginContext.document.subscribe?.((schema) => setLiveSchema(schema));
    return unsub;
  }, [pluginContext?.document]);

  const renderContext = useMemo<InspectorTabRenderContext>(
    () => ({
      ...(activeFile ? { file: activeFile } : {}),
      document: {
        ...(liveSchema ? { schema: liveSchema } : {}),
        ...(pluginContext?.document?.replaceSchema ? { onPatchSchema: handlePatchSchema } : {}),
      },
      selection: {
        ...(selectedNode ? { selectedNode } : {}),
        ...(contract ? { contract } : {}),
      },
      editing: {
        ...(onPatchProps ? { onPatchProps } : {}),
        ...(onPatchChildren ? { onPatchChildren } : {}),
        ...(onPatchColumns ? { onPatchColumns } : {}),
        ...(onPatchStyle ? { onPatchStyle } : {}),
        ...(onPatchEvents ? { onPatchEvents } : {}),
        ...(onPatchLogic ? { onPatchLogic } : {}),
      },
      ...(pluginContext ? { environment: { pluginContext } } : {}),
    }),
    [
      activeFile,
      contract,
      handlePatchSchema,
      liveSchema,
      onPatchChildren,
      onPatchColumns,
      onPatchEvents,
      onPatchLogic,
      onPatchProps,
      onPatchStyle,
      pluginContext,
      selectedNode,
    ],
  );
  const resolvedTabs = useMemo(() => resolveInspectorTabs(tabs), [tabs]);
  const [tabAvailabilityVersion, setTabAvailabilityVersion] = useState(0);

  useEffect(() => {
    const unsubscribers = resolvedTabs
      .map((tab) => tab.subscribe?.(() => setTabAvailabilityVersion((value) => value + 1)))
      .filter((unsubscribe): unsubscribe is () => void => typeof unsubscribe === 'function');
    setTabAvailabilityVersion((value) => value + 1);
    if (unsubscribers.length === 0) {
      return undefined;
    }
    return () => {
      for (const unsubscribe of unsubscribers) {
        unsubscribe();
      }
    };
  }, [resolvedTabs]);

  const availableTabs = useMemo(() => {
    const tabById = new Map<string, InspectorTabContribution>();
    for (const tab of resolvedTabs) {
      if (tab.shouldRender && !tab.shouldRender(renderContext)) {
        continue;
      }
      tabById.set(tab.id, tab);
    }
    return [...tabById.values()].sort((left, right) => (left.order ?? 0) - (right.order ?? 0));
  }, [renderContext, resolvedTabs, tabAvailabilityVersion]);

  useEffect(() => {
    if (availableTabs.length === 0) {
      return;
    }
    const hasActiveTab = availableTabs.some((tab) => tab.id === activeTab);
    const fallbackTabId = availableTabs[0]?.id;
    if (!hasActiveTab && fallbackTabId) {
      setActiveTab(fallbackTabId);
    }
  }, [activeTab, availableTabs]);

  const activeTabDefinition =
    availableTabs.find((tab) => tab.id === activeTab) ?? availableTabs[0] ?? undefined;

  return (
    <div className="w-full h-full bg-bg-panel border-l border-border-ide flex flex-col shrink-0 overflow-hidden">
      <div className="h-8 border-b border-border-ide flex shrink-0 bg-bg-activity-bar px-1">
        {availableTabs.map((tab) => (
          <TabItem
            key={tab.id}
            label={tab.label}
            isActive={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
          />
        ))}
      </div>

      <div className="flex-1 w-full flex flex-col min-h-0 overflow-hidden">
        {activeTabDefinition ? (
          <div className="flex-1 overflow-y-auto w-full">
            {activeTabDefinition.render(renderContext)}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function TabItem({
  label,
  isActive,
  onClick,
}: {
  label: string;
  isActive: boolean;
  onClick: () => void;
}) {
  return (
    <div
      onClick={onClick}
      className={`
      flex-1 flex items-center justify-center text-[10px] font-bold uppercase tracking-wider cursor-pointer border-b-2 transition-colors mx-0.5
      ${isActive ? 'border-primary text-text-primary bg-bg-panel' : 'border-transparent text-text-secondary hover:text-text-primary hover:bg-bg-panel/50'}
    `}
    >
      {label}
    </div>
  );
}
