import { useCurrentLocale } from '@shenbi/i18n';
import { gatewayText } from '../i18n';
import { getDebugFileGeneration, isDebugGenerationCurrent } from '@shenbi/editor-ui';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { useExecutionStore, useRuntimeLogStore, type GatewayDebugTarget } from '@shenbi/editor-ui';
import { createGatewayRuntime, type GatewayRequest } from '@shenbi/engine';

import type {
  CanvasRendererHostRuntime,
  CanvasRendererDocumentContext,
  PluginContext,
} from '@shenbi/editor-plugin-api';
import type { CanvasToolMode } from '@shenbi/editor-ui';
import { GatewayTestPanel } from './GatewayTestPanel';
import { GatewayCanvas } from './GatewayCanvas';
import type { GatewayDocumentSchema } from '../types';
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
import { inferGatewayInputSchema } from '../gateway-context';
import type { GatewayHostAdapter } from '../gateway-host-adapter';
import { useGatewayHistory, type GatewayHistoryStore } from '../hooks/useGatewayHistory';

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
    ...(document.extProps ? { extProps: document.extProps } : {}),
    ...(document.contextSchema ? { contextSchema: document.contextSchema } : {}),
    ...(document.meta ? { meta: document.meta } : {}),
    ...(document.tests ? { tests: document.tests } : {}),
  };
}

function parseJsonObject(source: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(source || '{}') as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function stringifyRecordValues(record: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => [
      key,
      typeof value === 'string' ? value : value == null ? '' : String(value),
    ]),
  );
}

function parseJsonStringRecord(source: string): Record<string, string> {
  return stringifyRecordValues(parseJsonObject(source));
}

function parseJsonValue(source: string): unknown {
  try {
    return JSON.parse(source || '{}') as unknown;
  } catch {
    return {};
  }
}

export interface GatewayEditorProps {
  historyStore?: GatewayHistoryStore | undefined;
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
  historyStore,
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
  useCurrentLocale();
  const fallbackDocument = useMemo(
    () =>
      applyGatewayMetaToDocument(
        createDefaultGatewayDocument(
          hostAdapter?.fileId ?? documentSchema?.id ?? 'gateway',
          hostAdapter?.fileName ?? documentSchema?.name ?? 'API Workflow',
        ),
      ),
    [documentSchema?.id, documentSchema?.name, hostAdapter?.fileId, hostAdapter?.fileName],
  );

  // History integration
  const history = useGatewayHistory(
    stripGatewayViewport(applyGatewayMetaToDocument(documentSchema ?? fallbackDocument)),
    {
      cacheKey: hostAdapter?.fileId ?? documentSchema?.id,
      store: historyStore,
    },
  );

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
  const recordGatewayExecutionResult = useRuntimeLogStore(
    (state) => state.recordGatewayExecutionResult,
  );

  const prevOpenTestPanelIdRef = useRef(executionStore.openTestPanelId);
  const prevDirectExecuteIdRef = useRef(executionStore.directExecuteId);
  const lastDebugTargetSignatureRef = useRef('');
  const lastResponseSchemaApplyIdRef = useRef(0);
  const activeLogFileId = hostAdapter?.fileId ?? documentSchema?.id ?? fallbackDocument.id;
  const debugTarget = useMemo<GatewayDebugTarget>(() => {
    const currentDocument = applyGatewayMetaToDocument(history.document);
    const taskType = currentDocument.meta?.taskType;
    const httpMethod = getGatewayDebugHttpMethod(currentDocument);
    const method = httpMethod || 'GET';
    const path = getGatewayRouteUrl(currentDocument);
    const requestBodyType = currentDocument.meta?.requestBodyType ?? 'obj';
    const canHttpDebug = isHttpGatewayTaskType(taskType);
    const isFileBodyDebug = (taskType === 'P' || taskType === 'U') && requestBodyType === 'file';
    return {
      fileId: activeLogFileId,
      fileName: hostAdapter?.fileName ?? documentSchema?.name ?? currentDocument.name,
      taskType,
      ...(canHttpDebug ? { method } : {}),
      path,
      requestBodyType,
      paramsSchema: inferGatewayInputSchema(currentDocument),
      canRun: canHttpDebug && !isFileBodyDebug,
      get unsupportedReason() {
        return !canHttpDebug
          ? gatewayText('debug.unsupportedType', { type: taskType ?? 'unknown' })
          : isFileBodyDebug
            ? gatewayText('debug.uploadUnsupported')
            : undefined;
      },
    };
  }, [activeLogFileId, documentSchema?.name, history.document, hostAdapter?.fileName]);

  useEffect(() => {
    const signature = JSON.stringify(debugTarget);
    if (signature === lastDebugTargetSignatureRef.current) {
      return;
    }
    lastDebugTargetSignatureRef.current = signature;
    executionStore.setDebugTarget(debugTarget);
  }, [debugTarget, executionStore]);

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

      executionStore.startExecution(debugTarget);

      const debugGeneration = getDebugFileGeneration(activeLogFileId);
      void (async () => {
        try {
          const currentDocument = applyGatewayMetaToDocument(history.document);
          const taskType = currentDocument.meta?.taskType;
          if (!isHttpGatewayTaskType(taskType)) {
            throw new Error(gatewayText('debug.unsupportedType', { type: taskType ?? 'unknown' }));
          }
          const requestBodyType = currentDocument.meta?.requestBodyType ?? 'obj';
          if ((taskType === 'P' || taskType === 'U') && requestBodyType === 'file') {
            throw new Error(gatewayText('debug.uploadUnsupported'));
          }
          const method = getGatewayDebugHttpMethod(currentDocument) || 'GET';
          const path = getGatewayRouteUrl(currentDocument);

          const draft = executionStore.debugDraft;
          const query = parseJsonStringRecord(draft.query);
          const params = parseJsonStringRecord(draft.urlParams);
          const headers = parseJsonStringRecord(draft.headers);
          const cookies = parseJsonStringRecord(draft.cookies);
          const shouldSendBody = method !== 'GET' && method !== 'DELETE';
          const bodyMode = shouldSendBody ? draft.bodyMode : 'json';
          const formData =
            shouldSendBody && bodyMode === 'formData'
              ? parseJsonStringRecord(draft.formData)
              : undefined;
          const body = shouldSendBody
            ? bodyMode === 'formData'
              ? formData
              : parseJsonValue(draft.body)
            : null;

          const req: GatewayRequest = {
            method,
            path,
            query,
            params,
            bodyMode,
            body,
            ...(formData ? { formData } : {}),
            headers,
          };
          const res = hostAdapter?.executeDocument
            ? await hostAdapter.executeDocument(req as unknown as Record<string, unknown>, {
                mode: 'debug',
                method,
                query,
                params,
                headers,
                cookies,
                bodyMode,
                ...(formData ? { formData } : {}),
                ...(executionStore.runTargetNodeId
                  ? { runTargetNodeId: executionStore.runTargetNodeId }
                  : {}),
              })
            : (() => {
                const runtime = createGatewayRuntime(currentDocument as any);
                return runtime.execute(req as any, executionStore.runTargetNodeId || undefined);
              })();
          if (!isDebugGenerationCurrent(activeLogFileId, debugGeneration)) return;
          executionStore.setExecutionResult(res as any, debugTarget);
          recordGatewayExecutionResult(activeLogFileId, res as any, {
            gatewayFileId: activeLogFileId,
            method,
            path,
            query,
            params,
            data: body,
            bodyMode,
            ...(formData ? { formData } : {}),
            headers,
            cookies,
          });
        } catch (err) {
          const errorResult = {
            status: 500,
            data: { error: String(err) },
            logs: [],
            duration: 0,
          };
          if (!isDebugGenerationCurrent(activeLogFileId, debugGeneration)) return;
          executionStore.setExecutionResult(errorResult as any, debugTarget);
          recordGatewayExecutionResult(activeLogFileId, errorResult as any, {
            gatewayFileId: activeLogFileId,
          });
        }
      })();
    }
  }, [
    activeLogFileId,
    debugTarget,
    executionStore.directExecuteId,
    executionStore,
    history.document,
    hostAdapter,
    recordGatewayExecutionResult,
  ]);
  // Track the current file to detect real tab switches vs schema echo.
  const currentFileIdRef = useRef(hostAdapter?.fileId ?? documentSchema?.id);

  const getCurrentDocument = useCallback(
    () => stripGatewayViewport(lastLocalDocumentRef.current ?? history.document),
    [history.document],
  );

  useEffect(() => {
    return documentContext?.registerWorkingDocumentHandlers?.({
      get: getCurrentDocument,
      replace: (content) => {
        if (!isGatewayDocumentSchema(content))
          throw new Error(gatewayText('debug.invalidDocument'));
        if (historyCommitTimerRef.current) {
          clearTimeout(historyCommitTimerRef.current);
          historyCommitTimerRef.current = null;
        }
        if (history.isLocked) history.commit();
        const next = stripGatewayViewport(applyGatewayMetaToDocument(content));
        const graph = gatewayDocumentToGraph(next);
        setNodes(graph.nodes);
        setEdges(graph.edges);
        lastLocalDocumentRef.current = next;
        history.pushState(next);
        documentContext.replaceDocument?.(next);
        documentContext.markDirty(true);
      },
    });
  }, [documentContext, getCurrentDocument, history]);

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
      const previous = history.undo();
      if (previous) {
        lastLocalDocumentRef.current = null;
        documentContext.replaceDocument?.(previous);
      }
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
      const next = history.redo();
      if (next) {
        lastLocalDocumentRef.current = null;
        documentContext.replaceDocument?.(next);
      }
    });
  }, [documentContext, history]);

  // --- Persistence (dirty state + history push) ---

  const persistDocument = useCallback(
    (nextDocument: GatewayDocumentSchema) => {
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
    },
    [documentContext, history],
  );

  useEffect(() => {
    const request = executionStore.responseSchemaApplyRequest;
    if (!request || request.id === lastResponseSchemaApplyIdRef.current) {
      return;
    }
    if (request.fileId && request.fileId !== activeLogFileId) {
      return;
    }

    lastResponseSchemaApplyIdRef.current = request.id;
    const currentDoc = lastLocalDocumentRef.current ?? history.document;
    const nextDocument = applyGatewayMetaToDocument({
      ...currentDoc,
      contextSchema: {
        ...(currentDoc.contextSchema ?? {}),
        response: request.schema,
      },
    });
    persistDocument(nextDocument);
    onDirty?.();
  }, [
    activeLogFileId,
    executionStore.responseSchemaApplyRequest,
    history.document,
    onDirty,
    persistDocument,
  ]);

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
        {...(hostAdapter
          ? {
              documentId: hostAdapter.fileId,
              documentName: hostAdapter.fileName,
            }
          : {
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
          const currentDocument = lastLocalDocumentRef.current ?? history.document;
          const normalizedDocument = stripGatewayViewport(
            applyGatewayMetaToDocument({
              ...nextDocument,
              ...(currentDocument.extProps ? { extProps: currentDocument.extProps } : {}),
            }),
          );
          persistDocument(normalizedDocument);
        }}
        onInteractionEnd={flushPendingDocument}
        {...(onDirty ? { onDirty } : {})}
        documentParams={history.document.params}
        documentContextSchema={history.document.contextSchema}
        documentMeta={history.document.meta}
        documentTests={history.document.tests}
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
