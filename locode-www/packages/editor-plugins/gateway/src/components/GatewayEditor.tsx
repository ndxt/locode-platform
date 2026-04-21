import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { useExecutionStore, useRuntimeLogStore } from '@shenbi/editor-ui';
import { createGatewayRuntime, type GatewayRequest } from '@shenbi/engine';

import type {
  CanvasRendererHostRuntime,
  CanvasRendererDocumentContext,
  PluginContext,
} from '@shenbi/editor-plugin-api';
import type { CanvasToolMode } from '@shenbi/editor-ui';
import { GatewayTestPanel } from './GatewayTestPanel';
import { GatewayCanvas } from './GatewayCanvas';
import type {
  GatewayDocumentSchema,
} from '../types';
import {
  createDefaultGatewayDocument,
  gatewayDocumentToGraph,
  isGatewayDocumentSchema,
} from '../gateway-document';
import {
  applyGatewayMetaToDocument,
  getGatewayDebugHttpMethod,
  getGatewayRouteUrl,
  isHttpGatewayTaskType,
} from '../backend-flow';
import type { GatewayHostAdapter } from '../gateway-host-adapter';
import { useGatewayHistory } from '../hooks/useGatewayHistory';

function getDocumentSignature(document: GatewayDocumentSchema): string {
  return JSON.stringify(document);
}

function stripGatewayViewport(document: GatewayDocumentSchema): GatewayDocumentSchema {
  return {
    id: document.id,
    name: document.name,
    type: document.type,
    nodes: document.nodes,
    edges: document.edges,
    ...(document.params ? { params: document.params } : {}),
    ...(document.contextSchema ? { contextSchema: document.contextSchema } : {}),
    ...(document.meta ? { meta: document.meta } : {}),
  };
}

export interface GatewayEditorProps {
  /** Document schema from .api.json (if existing file) */
  documentSchema?: GatewayDocumentSchema;
  pluginContext?: PluginContext | undefined;
  /** Called when the gateway changes (for dirty tracking) */
  onDirty?: () => void;
  /** Called with updated document schema for persistence */
  onSave?: (schema: GatewayDocumentSchema) => void;
  hostAdapter?: GatewayHostAdapter;
  activeCanvasTool?: CanvasToolMode | undefined;
  setActiveCanvasTool?: ((mode: CanvasToolMode) => void) | undefined;
  onCanvasRuntimeReady?: ((runtime: CanvasRendererHostRuntime | null) => void) | undefined;
  /** Document lifecycle context from the host (save/undo/dirty) */
  documentContext?: CanvasRendererDocumentContext | undefined;
}

export function GatewayEditor({
  documentSchema,
  pluginContext,
  onDirty,
  onSave,
  hostAdapter,
  activeCanvasTool,
  setActiveCanvasTool,
  onCanvasRuntimeReady,
  documentContext,
}: GatewayEditorProps) {
  const fallbackDocument = useMemo(() => (
    applyGatewayMetaToDocument(createDefaultGatewayDocument(
      hostAdapter?.fileId ?? documentSchema?.id ?? 'gateway',
      hostAdapter?.fileName ?? documentSchema?.name ?? 'API Workflow',
    ))
  ), [documentSchema?.id, documentSchema?.name, hostAdapter?.fileId, hostAdapter?.fileName]);

  // History integration
  const history = useGatewayHistory(stripGatewayViewport(
    applyGatewayMetaToDocument(documentSchema ?? fallbackDocument),
  ), {
    cacheKey: hostAdapter?.fileId ?? documentSchema?.id,
  });

  const initialGraph = useMemo(
    () => gatewayDocumentToGraph(history.document),
    // Only recompute when history.document identity changes (undo/redo/reset)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [history.document],
  );
  const [nodes, setNodes] = useState(initialGraph.nodes);
  const [edges, setEdges] = useState(initialGraph.edges);
  const historyCommitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastLocalDocumentRef = useRef<GatewayDocumentSchema | null>(null);
  
  const [testPanelOpen, setTestPanelOpen] = useState(false);
  const executionStore = useExecutionStore();
  const recordGatewayExecutionResult = useRuntimeLogStore((state) => state.recordGatewayExecutionResult);
  
  const prevOpenTestPanelIdRef = useRef(executionStore.openTestPanelId);
  const prevDirectExecuteIdRef = useRef(executionStore.directExecuteId);
  const activeLogFileId = hostAdapter?.fileId ?? documentSchema?.id ?? fallbackDocument.id;

  // Handle opening the initial test modal
  useEffect(() => {
    if (executionStore.openTestPanelId > prevOpenTestPanelIdRef.current) {
      prevOpenTestPanelIdRef.current = executionStore.openTestPanelId;
      setTestPanelOpen(true);
    }
  }, [executionStore.openTestPanelId]);

  // Handle direct background execution (from the debugger panel)
  useEffect(() => {
    if (executionStore.directExecuteId > prevDirectExecuteIdRef.current) {
      prevDirectExecuteIdRef.current = executionStore.directExecuteId;
      
      executionStore.startExecution();

      void (async () => {
        try {
          const currentDocument = applyGatewayMetaToDocument(history.document);
          const taskType = currentDocument.meta?.taskType;
          if (!isHttpGatewayTaskType(taskType)) {
            throw new Error(`当前接口类型 ${taskType ?? 'unknown'} 不支持 HTTP 调试`);
          }
          const method = getGatewayDebugHttpMethod(currentDocument) || 'GET';
          const path = getGatewayRouteUrl(currentDocument);
          
          let query = {};
          let body: any = null;
          try { query = JSON.parse(executionStore.lastRequestParams.query || '{}'); } catch {}
          try { body = JSON.parse(executionStore.lastRequestParams.body || '{}'); } catch {}
          
          const req = {
            method,
            path,
            query,
            params: {},
            body,
            headers: {}
          };
          const res = hostAdapter?.executeDocument
            ? await hostAdapter.executeDocument(
                req as Record<string, unknown>,
                {
                  mode: 'debug',
                  method,
                  query: query as Record<string, unknown>,
                  headers: {},
                  ...(executionStore.runTargetNodeId
                    ? { runTargetNodeId: executionStore.runTargetNodeId }
                    : {}),
                },
              )
            : (() => {
                const runtime = createGatewayRuntime(currentDocument as any);
                return runtime.execute(req as any, executionStore.runTargetNodeId || undefined);
              })();
          executionStore.setExecutionResult(res as any);
          recordGatewayExecutionResult(activeLogFileId, res as any, {
            gatewayFileId: activeLogFileId,
            method,
            path,
            query: query as Record<string, unknown>,
            data: body,
            headers: {},
          });
        } catch(err) {
          const errorResult = {
            status: 500,
            data: { error: String(err) },
            logs: [],
            duration: 0
          };
          executionStore.setExecutionResult(errorResult as any);
          recordGatewayExecutionResult(activeLogFileId, errorResult as any, {
            gatewayFileId: activeLogFileId,
          });
        }
      })();
    }
  }, [activeLogFileId, executionStore.directExecuteId, executionStore, history.document, hostAdapter, recordGatewayExecutionResult]);
  // Track the current file to detect real tab switches vs schema echo.
  const currentFileIdRef = useRef(hostAdapter?.fileId ?? documentSchema?.id);

  const getCurrentDocument = useCallback(
    () => stripGatewayViewport(lastLocalDocumentRef.current ?? history.document),
    [history.document],
  );

  // Sync graph state when history.document changes (undo/redo/reset)
  const prevDocumentRef = useRef(history.document);
  useEffect(() => {
    if (history.document !== prevDocumentRef.current) {
      prevDocumentRef.current = history.document;
      if (lastLocalDocumentRef.current === history.document) {
        lastLocalDocumentRef.current = null;
        return;
      }
      const graph = gatewayDocumentToGraph(history.document);
      setNodes(graph.nodes);
      setEdges(graph.edges);
    }
  }, [history.document]);

  // Reset when file changes, and also accept same-file external updates
  // (e.g. toolbar import) while still ignoring local schema echoes.
  const incomingFileId = hostAdapter?.fileId ?? documentSchema?.id;
  useEffect(() => {
    const nextDocument = stripGatewayViewport(
      documentSchema && isGatewayDocumentSchema(documentSchema)
        ? applyGatewayMetaToDocument(documentSchema)
        : fallbackDocument,
    );

    if (incomingFileId === currentFileIdRef.current) {
      const incomingSignature = getDocumentSignature(nextDocument);
      const currentSignature = getDocumentSignature(history.document);
      const lastLocalSignature = lastLocalDocumentRef.current
        ? getDocumentSignature(lastLocalDocumentRef.current)
        : undefined;

      if (incomingSignature === currentSignature || incomingSignature === lastLocalSignature) {
        return;
      }

      if (historyCommitTimerRef.current) {
        clearTimeout(historyCommitTimerRef.current);
        historyCommitTimerRef.current = null;
      }
      lastLocalDocumentRef.current = null;
      history.reset(nextDocument);
      return;
    }

    currentFileIdRef.current = incomingFileId;
    lastLocalDocumentRef.current = null;
    history.reset(nextDocument);
  }, [incomingFileId, documentSchema, fallbackDocument, history.reset]);

  // Cleanup save timer
  useEffect(() => {
    return () => {
      if (historyCommitTimerRef.current) {
        clearTimeout(historyCommitTimerRef.current);
        historyCommitTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (historyCommitTimerRef.current) {
      clearTimeout(historyCommitTimerRef.current);
      historyCommitTimerRef.current = null;
    }
  }, [hostAdapter?.fileId]);

  // --- Keyboard shortcuts (Ctrl+Z/Y/S) ---
  useEffect(() => {
    if (documentContext) {
      return undefined;
    }

    const flushPendingHistory = () => {
      if (!history.isLocked) {
        return;
      }
      if (historyCommitTimerRef.current) {
        clearTimeout(historyCommitTimerRef.current);
        historyCommitTimerRef.current = null;
      }
      history.commit();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const isCtrlOrMeta = event.ctrlKey || event.metaKey;
      if (!isCtrlOrMeta) return;

      if (event.key === 'z' && !event.shiftKey) {
        event.preventDefault();
        flushPendingHistory();
        history.undo();
      } else if (event.key === 'z' && event.shiftKey) {
        event.preventDefault();
        flushPendingHistory();
        history.redo();
      } else if (event.key === 'y') {
        event.preventDefault();
        flushPendingHistory();
        history.redo();
      } else if (event.key === 's') {
        event.preventDefault();
        flushPendingHistory();
        const doc = getCurrentDocument();
        onSave?.(doc);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [documentContext, getCurrentDocument, history, onSave]);

  // --- Document lifecycle: wire to host context ---

  // Report dirty state to host
  useEffect(() => {
    documentContext?.markDirty(history.isDirty);
  }, [documentContext, history.isDirty]);

  // Report undo/redo state to host
  useEffect(() => {
    documentContext?.reportUndoRedoState({
      canUndo: history.canUndo,
      canRedo: history.canRedo,
    });
  }, [documentContext, history.canUndo, history.canRedo]);

  // Register save callback
  useEffect(() => {
    if (!documentContext) return undefined;
    return documentContext.onSaveRequest(() => {
      if (history.isLocked) {
        if (historyCommitTimerRef.current) {
          clearTimeout(historyCommitTimerRef.current);
          historyCommitTimerRef.current = null;
        }
        history.commit();
      }
      const doc = getCurrentDocument();
      documentContext.replaceDocument?.(doc as unknown as Record<string, unknown>);
      history.markSaved();
      onSave?.(doc);
    });
  }, [documentContext, getCurrentDocument, history, onSave]);

  // Register undo callback
  useEffect(() => {
    if (!documentContext) return undefined;
    return documentContext.onUndoRequest(() => {
      if (history.isLocked) {
        if (historyCommitTimerRef.current) {
          clearTimeout(historyCommitTimerRef.current);
          historyCommitTimerRef.current = null;
        }
        history.commit();
      }
      history.undo();
    });
  }, [documentContext, history]);

  // Register redo callback
  useEffect(() => {
    if (!documentContext) return undefined;
    return documentContext.onRedoRequest(() => {
      if (history.isLocked) {
        if (historyCommitTimerRef.current) {
          clearTimeout(historyCommitTimerRef.current);
          historyCommitTimerRef.current = null;
        }
        history.commit();
      }
      history.redo();
    });
  }, [documentContext, history]);

  // --- Persistence (dirty state + history push) ---

  const persistDocument = useCallback((nextDocument: GatewayDocumentSchema) => {
    const documentToPersist = stripGatewayViewport(nextDocument);

    if (!history.isLocked) {
      history.lock();
    }

    lastLocalDocumentRef.current = documentToPersist;
    history.pushState(documentToPersist);
    documentContext?.replaceDocument?.(documentToPersist as unknown as Record<string, unknown>);

    // Schedule a fallback commit. For continuous interactions (drag/pan),
    // onInteractionEnd fires first and cancels this timer.
    if (historyCommitTimerRef.current) {
      clearTimeout(historyCommitTimerRef.current);
    }
    historyCommitTimerRef.current = setTimeout(() => {
      history.commit();
      historyCommitTimerRef.current = null;
    }, 180);
  }, [documentContext, history]);

  // Immediately commit pending history and sync to host — called on mouse release
  const flushPendingDocument = useCallback(() => {
    if (!history.isLocked) return;
    if (historyCommitTimerRef.current) {
      clearTimeout(historyCommitTimerRef.current);
      historyCommitTimerRef.current = null;
    }
    history.commit();
    const doc = lastLocalDocumentRef.current ?? history.document;
    documentContext?.replaceDocument?.(doc as unknown as Record<string, unknown>);
  }, [documentContext, history]);

  return (
    <ReactFlowProvider>
      <GatewayCanvas
        {...(hostAdapter ? {
          documentId: hostAdapter.fileId,
          documentName: hostAdapter.fileName,
        } : {
          documentId: documentSchema?.id ?? fallbackDocument.id,
          documentName: documentSchema?.name ?? fallbackDocument.name,
        })}
        {...(pluginContext ? { pluginContext } : {})}
        {...(activeCanvasTool ? { activeCanvasTool } : {})}
        {...(setActiveCanvasTool ? { onActiveCanvasToolChange: setActiveCanvasTool } : {})}
        {...(onCanvasRuntimeReady ? { onCanvasRuntimeReady } : {})}
        nodes={nodes}
        edges={edges}
        onNodesChange={setNodes}
        onEdgesChange={setEdges}
        onDocumentChange={(nextDocument) => {
          const normalizedDocument = stripGatewayViewport(applyGatewayMetaToDocument(nextDocument));
          persistDocument(normalizedDocument);
        }}
        onInteractionEnd={flushPendingDocument}
        {...(onDirty ? { onDirty } : {})}
        documentParams={history.document.params}
        documentContextSchema={history.document.contextSchema}
        documentMeta={history.document.meta}
        onDocumentParamsChange={(nextParams) => {
          const currentDoc = lastLocalDocumentRef.current ?? history.document;
          const nextDocument: GatewayDocumentSchema = applyGatewayMetaToDocument({
            ...currentDoc,
            params: Object.keys(nextParams).length > 0 ? nextParams : undefined,
          });
          persistDocument(nextDocument);
          onDirty?.();
        }}
        onDocumentContextSchemaChange={(nextContextSchema) => {
          const currentDoc = lastLocalDocumentRef.current ?? history.document;
          const nextDocument: GatewayDocumentSchema = applyGatewayMetaToDocument({
            ...currentDoc,
            contextSchema: nextContextSchema,
          });
          persistDocument(nextDocument);
          onDirty?.();
        }}
        onDocumentMetaChange={(nextMeta) => {
          const currentDoc = lastLocalDocumentRef.current ?? history.document;
          const nextDocument = applyGatewayMetaToDocument({
            ...currentDoc,
            meta: nextMeta,
          });
          persistDocument(nextDocument);
          onDirty?.();
        }}
      />
      {testPanelOpen && (
        <GatewayTestPanel
          document={history.document}
          fileId={activeLogFileId}
          {...(hostAdapter ? { hostAdapter } : {})}
          onClose={() => setTestPanelOpen(false)}
        />
      )}
    </ReactFlowProvider>
  );
}
