import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CanvasRendererDocumentContext,
  CanvasRendererHostRuntime,
  CanvasRendererRenderContext,
  PluginContext,
} from '@shenbi/editor-plugin-api';
import type { CanvasToolMode } from '@shenbi/editor-ui';
import {
  createDefaultFlowDocument,
  flowDocumentToGraph,
  flowGraphToDocument,
  isFlowDocumentSchema,
  normalizeFlowDocument,
} from '../flow-document';
import {
  clearFlowInspectorState,
  publishFlowDocument,
  publishFlowSelection,
  setFlowInspectorState,
  useFlowFocusRequest,
  type FlowSelection,
} from '../flow-store';
import { executeFlowHostCommand, FLOW_HOST_COMMAND_IDS, createFlowHostAdapter, type FlowHostAdapter } from '../flow-host-adapter';
import {
  buildFlowInstanceGraphView,
  buildFlowInstanceNodeProgressResult,
  filterNodeProgressRecords,
} from '../flow-instance-runtime';
import { useFlowHistory } from '../hooks/useFlowHistory';
import type {
  FlowCanvasEdge,
  FlowCanvasNode,
  FlowDocumentSchema,
  FlowEditorMode,
  FlowInstanceNodeRecord,
} from '../types';
import { FlowCanvas } from './FlowCanvas';
import { FlowNodeProgressModal } from './FlowNodeProgressModal';
import '../styles/flow.css';

function getDocumentSignature(document: FlowDocumentSchema): string {
  return JSON.stringify(document);
}

function stripVolatileFlowFields(document: FlowDocumentSchema): FlowDocumentSchema {
  return {
    id: document.id,
    name: document.name,
    type: document.type,
    attrs: document.attrs,
    nodes: document.nodes,
    edges: document.edges,
    variables: document.variables ?? [],
    stages: document.stages ?? [],
    roles: document.roles ?? [],
    organizes: document.organizes ?? [],
    ...(document.viewport ? { viewport: document.viewport } : {}),
  };
}

export interface FlowEditorProps {
  documentSchema?: FlowDocumentSchema | undefined;
  fileId?: string | undefined;
  fileName?: string | undefined;
  pluginContext?: PluginContext | undefined;
  renderContext?: CanvasRendererRenderContext | undefined;
  readOnly?: boolean | undefined;
  mode?: FlowEditorMode | undefined;
  flowCode?: string | undefined;
  flowInstId?: string | undefined;
  activeCanvasTool?: CanvasToolMode | undefined;
  setActiveCanvasTool?: ((mode: CanvasToolMode) => void) | undefined;
  onCanvasRuntimeReady?: ((runtime: CanvasRendererHostRuntime | null) => void) | undefined;
  documentContext?: CanvasRendererDocumentContext | undefined;
}

export function FlowEditor({
  documentSchema,
  fileId,
  fileName,
  pluginContext,
  renderContext,
  readOnly,
  mode = 'definition',
  flowCode,
  flowInstId,
  activeCanvasTool,
  setActiveCanvasTool,
  onCanvasRuntimeReady,
  documentContext,
}: FlowEditorProps) {
  const isInstanceMode = mode !== 'definition';
  const effectiveReadOnly = readOnly || isInstanceMode;
  const fallbackDocument = useMemo(
    () =>
      createDefaultFlowDocument(
        fileId ?? documentSchema?.id ?? 'flow',
        fileName ?? documentSchema?.name ?? '工作流程',
      ),
    [documentSchema?.id, documentSchema?.name, fileId, fileName],
  );
  const initialDocument = useMemo(
    () =>
      stripVolatileFlowFields(
        normalizeFlowDocument(
          documentSchema ?? fallbackDocument,
          fileId ?? fallbackDocument.id,
          fileName ?? fallbackDocument.name,
        ),
      ),
    [documentSchema, fallbackDocument, fileId, fileName],
  );
  const history = useFlowHistory(initialDocument, {
    cacheKey: fileId ?? documentSchema?.id,
  });
  const flowAdapter = renderContext ? createFlowHostAdapter(renderContext) : undefined;
  const initialGraph = useMemo(() => flowDocumentToGraph(history.document), [history.document]);
  const [nodes, setNodes] = useState(initialGraph.nodes);
  const [edges, setEdges] = useState(initialGraph.edges);
  const [selectedElement, setSelectedElement] = useState<FlowSelection>({ kind: 'document' });
  const [instanceDocument, setInstanceDocument] = useState<FlowDocumentSchema | null>(null);
  const [instanceProgressRecords, setInstanceProgressRecords] = useState<
    Map<string, FlowInstanceNodeRecord[]>
  >(() => new Map());
  const [instanceLoadError, setInstanceLoadError] = useState<string | undefined>();
  const [progressModal, setProgressModal] = useState<{
    node: FlowCanvasNode;
    records: FlowInstanceNodeRecord[];
    loading: boolean;
    error?: string | undefined;
  } | null>(null);
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const historyDocumentRef = useRef(history.document);
  const lastLocalDocumentRef = useRef<FlowDocumentSchema | null>(null);
  const currentFileIdRef = useRef(fileId ?? documentSchema?.id);
  const wasInstanceModeRef = useRef(isInstanceMode);
  const pluginContextRef = useRef(pluginContext);
  const documentContextRef = useRef(documentContext);
  const instanceLoadSignatureRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    pluginContextRef.current = pluginContext;
  }, [pluginContext]);

  useEffect(() => {
    documentContextRef.current = documentContext;
  }, [documentContext]);

  useEffect(() => {
    historyDocumentRef.current = history.document;
  }, [history.document]);

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  useEffect(() => {
    edgesRef.current = edges;
  }, [edges]);

  useEffect(() => {
    if (isInstanceMode) {
      return;
    }
    const graph = flowDocumentToGraph(history.document);
    setNodes(graph.nodes);
    setEdges(graph.edges);
    publishFlowDocument(fileId ?? history.document.id, history.document);
  }, [fileId, history.document, isInstanceMode]);

  useEffect(() => {
    if (wasInstanceModeRef.current && !isInstanceMode) {
      setInstanceDocument(null);
      setInstanceProgressRecords((current) => (current.size === 0 ? current : new Map()));
      setInstanceLoadError(undefined);
      setProgressModal(null);
    }
    wasInstanceModeRef.current = isInstanceMode;
  }, [isInstanceMode]);

  useEffect(() => {
    if (!isInstanceMode) {
      return undefined;
    }
    let cancelled = false;
    const loadInstanceGraph = async () => {
      if (!flowInstId?.trim()) {
        setInstanceLoadError('请通过 flowInstId 指定流程实例代码');
        instanceLoadSignatureRef.current = undefined;
        return;
      }
      const signature = JSON.stringify({
        fileId,
        flowInstId: flowInstId.trim(),
        flowCode: flowCode?.trim() || documentSchema?.id || '',
      });
      if (instanceLoadSignatureRef.current === signature) {
        return;
      }
      instanceLoadSignatureRef.current = signature;
      try {
        setInstanceLoadError(undefined);
        const result = await executeFlowHostCommand(
          pluginContextRef.current,
          FLOW_HOST_COMMAND_IDS.getInstanceGraph,
          {
            flowInstId: flowInstId.trim(),
            ...(flowCode?.trim()
              ? { flowCode: flowCode.trim() }
              : documentSchema?.id
                ? { flowCode: documentSchema.id }
                : {}),
          },
        );
        if (cancelled) {
          return;
        }
        const view = buildFlowInstanceGraphView(result, initialDocument);
        setInstanceDocument(view.document);
        setInstanceProgressRecords(view.progressRecordsByNodeId);
        setNodes(view.nodes);
        setEdges(view.edges);
        setSelectedElement({ kind: 'document' });
        publishFlowDocument(fileId ?? view.document.id, view.document);
        documentContextRef.current?.markDirty(false);
        documentContextRef.current?.reportUndoRedoState({ canUndo: false, canRedo: false });
      } catch (error) {
        if (cancelled) {
          return;
        }
        instanceLoadSignatureRef.current = undefined;
        const message = error instanceof Error && error.message ? error.message : '流程实例加载失败';
        setInstanceLoadError(message);
      }
    };
    void loadInstanceGraph();
    return () => {
      cancelled = true;
    };
  }, [
    documentSchema?.id,
    fileId,
    flowCode,
    flowInstId,
    initialDocument,
    isInstanceMode,
  ]);

  useEffect(() => {
    publishFlowSelection(fileId ?? history.document.id, selectedElement);
  }, [fileId, history.document.id, selectedElement]);

  useEffect(() => {
    if (isInstanceMode) {
      return;
    }
    const incomingFileId = fileId ?? documentSchema?.id;
    const nextDocument = stripVolatileFlowFields(
      normalizeFlowDocument(
        isFlowDocumentSchema(documentSchema) ? documentSchema : fallbackDocument,
        fileId ?? fallbackDocument.id,
        fileName ?? fallbackDocument.name,
      ),
    );

    if (incomingFileId === currentFileIdRef.current) {
      const incomingSignature = getDocumentSignature(nextDocument);
      const currentSignature = getDocumentSignature(historyDocumentRef.current);
      const lastLocalSignature = lastLocalDocumentRef.current
        ? getDocumentSignature(lastLocalDocumentRef.current)
        : undefined;
      if (incomingSignature === currentSignature || incomingSignature === lastLocalSignature) {
        return;
      }
      lastLocalDocumentRef.current = null;
      history.reset(nextDocument);
      setSelectedElement({ kind: 'document' });
      return;
    }

    currentFileIdRef.current = incomingFileId;
    lastLocalDocumentRef.current = null;
    history.reset(nextDocument);
    setSelectedElement({ kind: 'document' });
  }, [documentSchema, fallbackDocument, fileId, fileName, history.reset, isInstanceMode]);

  useEffect(() => {
    documentContext?.markDirty(isInstanceMode ? false : history.isDirty);
  }, [documentContext, history.isDirty, isInstanceMode]);

  useEffect(() => {
    documentContext?.reportUndoRedoState({
      canUndo: isInstanceMode ? false : history.canUndo,
      canRedo: isInstanceMode ? false : history.canRedo,
    });
  }, [documentContext, history.canRedo, history.canUndo, isInstanceMode]);

  const buildDocument = useCallback(
    (
      nextNodes: FlowCanvasNode[],
      nextEdges: FlowCanvasEdge[],
      nextAttrs: Record<string, unknown>,
      nextContext: FlowDocumentSchema = history.document,
    ) =>
      stripVolatileFlowFields(
        flowGraphToDocument({
          id: fileId ?? history.document.id,
          name: fileName ?? history.document.name,
          attrs: nextAttrs,
          nodes: nextNodes,
          edges: nextEdges,
          variables: nextContext.variables,
          stages: nextContext.stages,
          roles: nextContext.roles,
          organizes: nextContext.organizes,
          ...(history.document.viewport ? { viewport: history.document.viewport } : {}),
        }),
      ),
    [fileId, fileName, history.document],
  );

  const persistDocument = useCallback(
    (nextDocument: FlowDocumentSchema) => {
      lastLocalDocumentRef.current = nextDocument;
      history.pushState(nextDocument);
      publishFlowDocument(fileId ?? nextDocument.id, nextDocument);
      documentContext?.replaceDocument?.(nextDocument as unknown as Record<string, unknown>);
    },
    [documentContext, fileId, history],
  );

  const handleGraphChange = useCallback(
    (nextNodes: FlowCanvasNode[], nextEdges: FlowCanvasEdge[]) => {
      if (isInstanceMode) {
        return;
      }
      persistDocument(buildDocument(nextNodes, nextEdges, history.document.attrs));
    },
    [buildDocument, history.document.attrs, isInstanceMode, persistDocument],
  );

  const handleAttrsChange = useCallback(
    (patch: Record<string, unknown>) => {
      if (isInstanceMode) {
        return;
      }
      const nextAttrs = {
        ...history.document.attrs,
        ...patch,
      };
      persistDocument(buildDocument(nodesRef.current, edgesRef.current, nextAttrs));
    },
    [buildDocument, history.document.attrs, isInstanceMode, persistDocument],
  );

  const handleNodePropertiesChange = useCallback(
    (nodeId: string, patch: Record<string, unknown>) => {
      if (isInstanceMode) {
        return;
      }
      const nextNodes = nodesRef.current.map((node) => {
        if (node.id !== nodeId) {
          return node;
        }
        const nextProperties = {
          ...node.data.properties,
          ...patch,
        };
        const nextLabel =
          typeof nextProperties.nodeName === 'string' && nextProperties.nodeName.trim()
            ? nextProperties.nodeName.trim()
            : typeof nextProperties.label === 'string' && nextProperties.label.trim()
              ? nextProperties.label.trim()
              : node.data.label;
        return {
          ...node,
          data: {
            ...node.data,
            label: nextLabel,
            properties: nextProperties,
          },
        };
      });
      nodesRef.current = nextNodes;
      setNodes(nextNodes);
      persistDocument(buildDocument(nextNodes, edgesRef.current, history.document.attrs));
    },
    [buildDocument, history.document.attrs, isInstanceMode, persistDocument],
  );

  const handleEdgePropertiesChange = useCallback(
    (edgeId: string, patch: Record<string, unknown>) => {
      if (isInstanceMode) {
        return;
      }
      const nextEdges = edgesRef.current.map((edge) => {
        if (edge.id !== edgeId) {
          return edge;
        }
        const nextProperties = {
          ...(edge.data?.properties ?? {}),
          ...patch,
        };
        return {
          ...edge,
          label: typeof nextProperties.transName === 'string' ? nextProperties.transName : edge.label,
          data: {
            properties: nextProperties,
          },
        };
      });
      edgesRef.current = nextEdges;
      setEdges(nextEdges);
      persistDocument(buildDocument(nodesRef.current, nextEdges, history.document.attrs));
    },
    [buildDocument, history.document.attrs, isInstanceMode, persistDocument],
  );

  useEffect(() => {
    if (!documentContext) {
      return undefined;
    }
    return documentContext.onSaveRequest(async () => {
      if (isInstanceMode) {
        return;
      }
      const nextDocument = buildDocument(
        nodesRef.current,
        edgesRef.current,
        history.document.attrs,
      );
      documentContext.replaceDocument?.(nextDocument as unknown as Record<string, unknown>);
      history.markSaved();
      publishFlowDocument(fileId ?? nextDocument.id, nextDocument);
      if (flowAdapter) {
        await flowAdapter.saveDocument(nextDocument);
      }
    });
  }, [buildDocument, documentContext, fileId, flowAdapter, history, isInstanceMode]);

  useEffect(() => {
    if (!documentContext) {
      return undefined;
    }
    return documentContext.onUndoRequest(() => {
      if (isInstanceMode) {
        return;
      }
      history.undo();
    });
  }, [documentContext, history, isInstanceMode]);

  useEffect(() => {
    if (!documentContext) {
      return undefined;
    }
    return documentContext.onRedoRequest(() => {
      if (isInstanceMode) {
        return;
      }
      history.redo();
    });
  }, [documentContext, history, isInstanceMode]);

  useEffect(() => {
    if (documentContext) {
      return undefined;
    }
    const handleKeyDown = async (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault();
        if (isInstanceMode) {
          return;
        }
        history.undo();
        return;
      }
      if ((key === 'z' && event.shiftKey) || key === 'y') {
        event.preventDefault();
        if (isInstanceMode) {
          return;
        }
        history.redo();
        return;
      }
      if (key === 's') {
        event.preventDefault();
        if (isInstanceMode) {
          return;
        }
        history.markSaved();
        if (flowAdapter) {
          const nextDocument = buildDocument(
            nodesRef.current,
            edgesRef.current,
            history.document.attrs,
          );
          await flowAdapter.saveDocument(nextDocument);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [buildDocument, documentContext, flowAdapter, history, isInstanceMode]);

  const selectedNode =
    selectedElement.kind === 'node'
      ? nodes.find((node) => node.id === selectedElement.id)
      : undefined;
  const selectedEdge =
    selectedElement.kind === 'edge'
      ? edges.find((edge) => edge.id === selectedElement.id)
      : undefined;
  const flowStoreKey = fileId ?? history.document.id;
  const activeDocument = instanceDocument ?? history.document;
  const [unitExpressionOptions, setUnitExpressionOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);

  useEffect(() => {
    let cancelled = false;
    if (!pluginContext?.commands?.execute) {
      setUnitExpressionOptions([]);
      return undefined;
    }

    void executeFlowHostCommand(
      pluginContext,
      FLOW_HOST_COMMAND_IDS.listInsideUnitExpressions,
      undefined,
    )
      .then((result) => {
        if (cancelled) {
          return;
        }
        const options = Object.entries(result)
          .map(([value, label]) => ({
            value,
            label: label.trim() || value,
          }))
          .sort((left, right) => left.value.localeCompare(right.value));
        setUnitExpressionOptions(options);
      })
      .catch(() => {
        if (!cancelled) {
          setUnitExpressionOptions([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pluginContext]);

  useEffect(() => {
    setFlowInspectorState({
      fileId: flowStoreKey,
      document: activeDocument,
      selectedNode,
      selectedEdge,
      unitExpressionOptions,
      readOnly: effectiveReadOnly,
      onAttrsChange: handleAttrsChange,
      onNodePropertiesChange: handleNodePropertiesChange,
      onEdgePropertiesChange: handleEdgePropertiesChange,
    });
    return () => clearFlowInspectorState(flowStoreKey);
  }, [
    flowStoreKey,
    handleAttrsChange,
    handleEdgePropertiesChange,
    handleNodePropertiesChange,
    activeDocument,
    unitExpressionOptions,
    effectiveReadOnly,
    selectedEdge,
    selectedNode,
  ]);

  const handleOpenNodeProgress = useCallback(
    (node: FlowCanvasNode) => {
      const records = node.data.instance?.records ?? instanceProgressRecords.get(node.id) ?? [];
      setProgressModal({ node, records, loading: false });
      const nodeInstId = records[0]?.nodeInstId;
      if (!flowInstId?.trim() || !nodeInstId) {
        return;
      }
      setProgressModal({ node, records, loading: true });
      void executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.getNodeProgress, {
        flowInstId: flowInstId.trim(),
        nodeId: node.id,
        nodeInstId,
      })
        .then((result) => {
          const progress = buildFlowInstanceNodeProgressResult(result);
          const nextRecords = progress.records.length
            ? filterNodeProgressRecords(progress.records, node.id, nodeInstId)
            : records;
          setProgressModal({ node, records: nextRecords.length ? nextRecords : records, loading: false });
        })
        .catch((error) => {
          setProgressModal({
            node,
            records,
            loading: false,
            error: error instanceof Error && error.message ? error.message : '节点进度加载失败',
          });
        });
    },
    [flowInstId, instanceProgressRecords, pluginContext],
  );

  const focusRequest = useFlowFocusRequest(flowStoreKey);
  const lastFocusRequestTokenRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!focusRequest || lastFocusRequestTokenRef.current === focusRequest.token) {
      return;
    }
    lastFocusRequestTokenRef.current = focusRequest.token;
    if (nodesRef.current.some((node) => node.id === focusRequest.nodeId)) {
      setSelectedElement({ kind: 'node', id: focusRequest.nodeId });
    }
  }, [focusRequest]);

  return (
    <div className="flow-editor">
      <FlowCanvas
        nodes={nodes}
        edges={edges}
        mode={mode}
        selectedElement={selectedElement}
        focusNodeRequest={focusRequest}
        readOnly={effectiveReadOnly}
        initialViewport={activeDocument.viewport}
        activeCanvasTool={activeCanvasTool}
        onActiveCanvasToolChange={setActiveCanvasTool}
        onCanvasRuntimeReady={onCanvasRuntimeReady}
        onNodesChange={setNodes}
        onEdgesChange={setEdges}
        onGraphChange={handleGraphChange}
        onSelectElement={setSelectedElement}
        onNodeProgressOpen={handleOpenNodeProgress}
      />
      {instanceLoadError ? <div className="flow-instance-error">{instanceLoadError}</div> : null}
      {progressModal ? (
        <FlowNodeProgressModal
          node={progressModal.node}
          records={progressModal.records}
          loading={progressModal.loading}
          error={progressModal.error}
          onClose={() => setProgressModal(null)}
        />
      ) : null}
    </div>
  );
}
