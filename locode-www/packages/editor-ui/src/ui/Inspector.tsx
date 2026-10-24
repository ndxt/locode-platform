import { useDiagnosticStore } from '../store/diagnosticStore';
import { formatValidationIssue } from '../diagnostics/validation-message';
import { useTranslation } from '@shenbi/i18n';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import {
  pointerSegments,
  type ComponentContract,
  type PageSchema,
  type SchemaNode,
} from '@shenbi/schema';
import type {
  EventAssistNavigateTarget,
  EventAssistOpenRequest,
  FileContributionContext,
  PluginContext,
} from '@shenbi/editor-plugin-api';
import {
  getAvailableInspectorTabs,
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
  onPatchEventMeta?: (patch: Record<string, unknown>) => void;
  onPatchLogic?: (patch: Record<string, unknown>) => void;
  selectedNodeTreeId?: string | undefined;
  onSelectNode?: ((nodeId: string) => void) | undefined;
  onEventAssistNavigate?: (target: EventAssistNavigateTarget) => void;
  activeTabRequest?: { tabId: string; requestId: number } | undefined;
  onActiveTabChange?: ((tabId: string) => void) | undefined;
  eventAssistOpenRequest?: EventAssistOpenRequest | undefined;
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
  onPatchEventMeta,
  onPatchLogic,
  selectedNodeTreeId,
  onSelectNode,
  onEventAssistNavigate,
  activeTabRequest,
  onActiveTabChange,
  eventAssistOpenRequest,
  tabs,
  pluginContext,
}: InspectorProps) {
  const { t } = useTranslation('editorUi');
  const [activeTab, setActiveTab] = useState<InspectorTab>(() => {
    return (
      [...(tabs ?? [])].sort((left, right) => (left.order ?? 0) - (right.order ?? 0))[0]?.id ??
      'props'
    );
  });
  const handledActiveTabRequestIdRef = useRef<number | undefined>(undefined);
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

  const [liveSchema, setLiveSchema] = useState<PageSchema | undefined>(() =>
    pluginContext?.document?.getSchema?.(),
  );
  useEffect(() => {
    if (!pluginContext?.document) return undefined;
    setLiveSchema(pluginContext.document.getSchema?.());
    const unsub = pluginContext.document.subscribe?.((schema) => setLiveSchema(schema));
    return unsub;
  }, [pluginContext?.document]);

  const validationFile = useDiagnosticStore((state) =>
    activeFile?.id ? state.files[activeFile.id] : undefined,
  );
  const fieldErrors = useMemo(() => {
    const errors: Record<string, string> = {};
    if (!activeFile?.id || !selectedNode) return errors;
    for (const issue of useDiagnosticStore.getState().getFileDiagnostics(activeFile.id)) {
      if (issue.target.nodeId !== selectedNode.id || !issue.target.path.includes('/props/'))
        continue;
      const field = issue.target.fieldKey ?? pointerSegments(issue.target.path).at(-1);
      if (field) errors[field] ??= formatValidationIssue(issue);
    }
    return errors;
  }, [activeFile?.id, selectedNode, validationFile, t]);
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
        ...(selectedNodeTreeId ? { selectedNodeTreeId } : {}),
        ...(onSelectNode ? { onSelectNode } : {}),
      },
      editing: {
        fieldErrors,
        ...(onPatchProps ? { onPatchProps } : {}),
        ...(onPatchChildren ? { onPatchChildren } : {}),
        ...(onPatchColumns ? { onPatchColumns } : {}),
        ...(onPatchStyle ? { onPatchStyle } : {}),
        ...(onPatchEvents ? { onPatchEvents } : {}),
        ...(onPatchEventMeta ? { onPatchEventMeta } : {}),
        ...(onPatchLogic ? { onPatchLogic } : {}),
      },
      commands: {
        ...(onEventAssistNavigate ? { onEventAssistNavigate } : {}),
        ...(eventAssistOpenRequest ? { eventAssistOpenRequest } : {}),
      },
      ...(pluginContext ? { environment: { pluginContext } } : {}),
    }),
    [
      activeFile,
      fieldErrors,
      contract,
      eventAssistOpenRequest,
      handlePatchSchema,
      liveSchema,
      onEventAssistNavigate,
      onPatchChildren,
      onPatchColumns,
      onPatchEventMeta,
      onPatchEvents,
      onPatchLogic,
      onPatchProps,
      onPatchStyle,
      onSelectNode,
      pluginContext,
      selectedNode,
      selectedNodeTreeId,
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
    return getAvailableInspectorTabs(resolvedTabs, renderContext);
  }, [renderContext, resolvedTabs, tabAvailabilityVersion]);

  useEffect(() => {
    if (!activeTabRequest) {
      return;
    }
    if (handledActiveTabRequestIdRef.current === activeTabRequest.requestId) {
      return;
    }
    if (availableTabs.some((tab) => tab.id === activeTabRequest.tabId)) {
      handledActiveTabRequestIdRef.current = activeTabRequest.requestId;
      setActiveTab(activeTabRequest.tabId);
    }
  }, [activeTabRequest, availableTabs]);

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

  useEffect(() => {
    onActiveTabChange?.(activeTab);
  }, [activeTab, onActiveTabChange]);

  const activeTabDefinition =
    availableTabs.find((tab) => tab.id === activeTab) ?? availableTabs[0] ?? undefined;

  const inspectorFileId = activeFile?.id;
  const [fileIdCopied, setFileIdCopied] = useState(false);
  const handleCopyFileId = useCallback(async () => {
    if (!inspectorFileId || !navigator.clipboard?.writeText) {
      return;
    }
    try {
      await navigator.clipboard.writeText(inspectorFileId);
      setFileIdCopied(true);
      window.setTimeout(() => setFileIdCopied(false), 2000);
    } catch {
      // 复制失败：静默，用户可重试
    }
  }, [inspectorFileId]);

  return (
    <div className="w-full h-full bg-bg-panel border-l border-border-ide flex flex-col shrink-0 overflow-hidden">
      <div className="h-8 border-b border-border-ide flex shrink-0 bg-bg-activity-bar px-1">
        {availableTabs.map((tab) => (
          <TabItem
            key={tab.id}
            label={tab.label}
            icon={tab.icon}
            isActive={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
          />
        ))}
      </div>

      {inspectorFileId ? (
        <div className="inspector__file-id" title={inspectorFileId}>
          <span className="inspector__file-id-label">{t('inspectorChrome.fileId')}</span>
          <span className="inspector__file-id-value">{inspectorFileId}</span>
          <button
            type="button"
            className="inspector__file-id-copy"
            onClick={() => void handleCopyFileId()}
            title={fileIdCopied ? t('inspectorChrome.copied') : t('inspectorChrome.copyFileId')}
            aria-label={
              fileIdCopied ? t('inspectorChrome.copied') : t('inspectorChrome.copyFileId')
            }
          >
            {fileIdCopied ? <Check size={12} /> : <Copy size={12} />}
          </button>
        </div>
      ) : null}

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
  icon: Icon,
  isActive,
  onClick,
}: {
  label: string;
  icon?: InspectorTabContribution['icon'];
  isActive: boolean;
  onClick: () => void;
}) {
  return (
    <div
      onClick={onClick}
      className={`
      flex-1 flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider cursor-pointer border-b-2 transition-colors mx-0.5
      ${isActive ? 'border-primary text-text-primary bg-bg-panel' : 'border-transparent text-text-secondary hover:text-text-primary hover:bg-bg-panel/50'}
    `}
    >
      {Icon ? <Icon size={12} className="shrink-0" /> : null}
      <span>{label}</span>
    </div>
  );
}
