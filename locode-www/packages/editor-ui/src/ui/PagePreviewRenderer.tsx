import { i18n, useCurrentLocale } from '@shenbi/i18n';
// ---------------------------------------------------------------------------
// PagePreviewRenderer — live preview of a page with full runtime support
// ---------------------------------------------------------------------------

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Square } from 'lucide-react';
import type { ActionChain, PageSchema } from '@shenbi/schema';
import {
  antdResolver,
  compileSchema,
  Container,
  ShenbiPage,
  type NestedModuleInvoker,
  type RuntimeActionDebugEvent,
  usePageRuntime,
} from '@shenbi/engine';
import { usePageDebugStore } from '../store/pageDebugStore';

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export interface PagePreviewRendererProps {
  schema: PageSchema;
  fileId: string;
  fileName?: string;
  gatewayLoader?: ((fileId: string) => Promise<Record<string, unknown>>) | undefined;
  onExit: () => void;
}

export function PagePreviewRenderer({
  schema,
  fileId,
  fileName,
  gatewayLoader,
  onExit,
}: PagePreviewRendererProps) {
  useCurrentLocale();
  const [pageRoot, setPageRoot] = useState<HTMLElement | null>(null);
  const nestedModuleRegistryRef = useRef(new Map<string, NestedModuleInvoker>());
  const recordActionEvent = usePageDebugStore((state) => state.recordActionEvent);
  const createActionDebugController = usePageDebugStore(
    (state) => state.createActionDebugController,
  );
  const bindRuntime = usePageDebugStore((state) => state.bindRuntime);
  const unbindRuntime = usePageDebugStore((state) => state.unbindRuntime);
  const updateRuntimeSnapshot = usePageDebugStore((state) => state.updateRuntimeSnapshot);

  // Build resolver once — antdResolver({}) gives a no-op resolver that
  // still registers Container. Real antd components will only render if
  // antd is provided by the host application.
  const resolver = useMemo(() => {
    const r = antdResolver({} as any);
    r.register('Container', Container);
    return r;
  }, []);

  const getPopupContainer = useCallback(() => pageRoot ?? document.body, [pageRoot]);

  const handleRuntimeActionDebugEvent = useCallback(
    (event: RuntimeActionDebugEvent) => {
      recordActionEvent(fileId, event);
    },
    [fileId, recordActionEvent],
  );

  const actionDebugController = useMemo(
    () => createActionDebugController(fileId),
    [createActionDebugController, fileId],
  );

  const runtimeOptions = useMemo(
    () => ({
      getPopupContainer,
      onActionDebugEvent: handleRuntimeActionDebugEvent,
      actionDebugController,
      nestedModuleRegistry: nestedModuleRegistryRef.current,
      ...(gatewayLoader ? { gatewayLoader } : {}),
    }),
    [actionDebugController, getPopupContainer, gatewayLoader, handleRuntimeActionDebugEvent],
  );

  const runtime = usePageRuntime(schema, runtimeOptions);
  const runtimeRef = useRef(runtime);
  runtimeRef.current = runtime;
  const schemaRef = useRef(schema);
  schemaRef.current = schema;

  const readRuntimeSnapshot = useCallback(
    () => ({
      state: runtimeRef.current.state,
      computed: runtimeRef.current.computed,
      dataSources: runtimeRef.current.dataSources,
    }),
    [],
  );
  const executeRuntimeActions = useCallback(
    (actions: ActionChain, eventData?: any, extraContext?: Record<string, any>) =>
      runtimeRef.current.executeActions(actions, eventData, extraContext),
    [],
  );
  const getRuntimeMethodNames = useCallback(() => Object.keys(schemaRef.current.methods ?? {}), []);

  useEffect(() => {
    bindRuntime(fileId, {
      dispatch: runtimeRef.current.dispatch,
      readSnapshot: readRuntimeSnapshot,
      executeActions: executeRuntimeActions,
      getMethodNames: getRuntimeMethodNames,
    });
    return () => {
      unbindRuntime(fileId);
    };
  }, [
    bindRuntime,
    fileId,
    unbindRuntime,
    readRuntimeSnapshot,
    executeRuntimeActions,
    getRuntimeMethodNames,
  ]);

  useEffect(() => {
    updateRuntimeSnapshot(fileId, {
      state: runtime.state,
      computed: runtime.computed,
      dataSources: runtime.dataSources,
    });
  }, [fileId, runtime.computed, runtime.dataSources, runtime.state, updateRuntimeSnapshot]);

  const compiledBody = useMemo(
    () => compileSchema(schema.body, resolver),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [schema, resolver],
  );

  return (
    <div className="flex-1 flex flex-col overflow-hidden relative">
      {/* Preview toolbar */}
      <div className="h-8 bg-bg-sidebar border-b border-border-ide flex items-center justify-between px-3 shrink-0">
        <span className="text-[11px] text-text-secondary select-none">
          {i18n.t('shellChrome.previewChrome.title', { ns: 'editorUi' })}
          {fileName || schema.name || i18n.t('tabs.untitled', { ns: 'editorUi' })}
        </span>
        <button
          type="button"
          className="flex items-center gap-1.5 px-2 py-1 rounded text-[11px] text-red-400 hover:bg-bg-activity-bar transition-colors"
          onClick={onExit}
        >
          <Square size={10} fill="currentColor" />
          {i18n.t('shellChrome.previewChrome.stop', { ns: 'editorUi' })}
        </button>
      </div>

      {/* Page render area */}
      <div className="flex-1 overflow-auto bg-white">
        <ShenbiPage
          schema={schema}
          resolver={resolver}
          runtime={runtime}
          compiledBody={compiledBody}
          onRootReady={setPageRoot}
          nestedModuleRegistry={nestedModuleRegistryRef.current}
        />
      </div>
    </div>
  );
}
