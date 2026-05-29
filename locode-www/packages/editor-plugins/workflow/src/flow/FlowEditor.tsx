import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
} from '../flow-store';
import {
  executeFlowHostCommand,
  FLOW_HOST_COMMAND_IDS,
  createFlowHostAdapter,
} from '../flow-host-adapter';
import {
  buildFlowExportFileName,
  buildFlowJsonExportPayload,
  downloadFlowJsonFile,
} from '../flow-export';
import { useFlowHistory } from '../hooks/useFlowHistory';
import {
  getFlowCreateInstanceContextWarning,
  getFlowSaveBlockReason,
} from '../flow-save-validation';
import type {
  FlowCanvasEdge,
  FlowCanvasNode,
  FlowContextSnapshot,
  FlowDocumentSchema,
  FlowSelection,
} from '../types';
import { loadFlowContextSnapshot, subscribeFlowContextSnapshot } from './flow-context-data';
import { FlowCanvas } from './FlowCanvas';
import '../styles/flow.css';
import type { FlowEditorProps } from '../types';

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

function mergeFlowContext(
  document: FlowDocumentSchema,
  context: Pick<FlowDocumentSchema, 'variables' | 'stages' | 'roles' | 'organizes'>,
): FlowDocumentSchema {
  return stripVolatileFlowFields({
    ...document,
    variables: context.variables ?? [],
    stages: context.stages ?? [],
    roles: context.roles ?? [],
    organizes: context.organizes ?? [],
  });
}

export function FlowEditor({
  documentSchema,
  fileId,
  fileName,
  pluginContext,
  renderContext,
  readOnly,
  activeCanvasTool,
  setActiveCanvasTool,
  onCanvasRuntimeReady,
  documentContext,
}: FlowEditorProps) {
  const effectiveReadOnly = readOnly;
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
  const flowStoreKey = fileId ?? history.document.id;
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const historyDocumentRef = useRef(history.document);
  const historyDirtyRef = useRef(history.isDirty);
  const exportImageRef = useRef<((fileName: string) => Promise<void>) | null>(null);
  const lastLocalDocumentRef = useRef<FlowDocumentSchema | null>(null);
  const currentFileIdRef = useRef(fileId ?? documentSchema?.id);
  const pluginContextRef = useRef(pluginContext);
  const replaceRemoteSnapshotRef = useRef(history.replaceRemoteSnapshot);
  const remoteContextRef = useRef<Pick<
    FlowDocumentSchema,
    'variables' | 'stages' | 'roles' | 'organizes'
  > | null>(null);

  useEffect(() => {
    pluginContextRef.current = pluginContext;
  }, [pluginContext]);

  useEffect(() => {
    replaceRemoteSnapshotRef.current = history.replaceRemoteSnapshot;
  }, [history.replaceRemoteSnapshot]);

  useEffect(() => {
    historyDocumentRef.current = history.document;
  }, [history.document]);

  useEffect(() => {
    historyDirtyRef.current = history.isDirty;
  }, [history.isDirty]);

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  useEffect(() => {
    edgesRef.current = edges;
  }, [edges]);

  useEffect(() => {
    const graph = flowDocumentToGraph(history.document);
    setNodes(graph.nodes);
    setEdges(graph.edges);
    publishFlowDocument(fileId ?? history.document.id, history.document);
  }, [fileId, history.document]);

  useEffect(() => {
    publishFlowSelection(fileId ?? history.document.id, selectedElement);
  }, [fileId, history.document.id, selectedElement]);

  useEffect(() => {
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
  }, [documentSchema, fallbackDocument, fileId, fileName, history.reset]);

  useEffect(() => {
    documentContext?.markDirty(history.isDirty);
  }, [documentContext, history.isDirty]);

  useEffect(() => {
    documentContext?.reportUndoRedoState({
      canUndo: history.canUndo,
      canRedo: history.canRedo,
    });
  }, [documentContext, history.canRedo, history.canUndo]);

  const buildDocument = useCallback(
    (
      nextNodes: FlowCanvasNode[],
      nextEdges: FlowCanvasEdge[],
      nextAttrs: Record<string, unknown>,
      nextContext: FlowDocumentSchema = history.document,
    ) => {
      const contextSource = remoteContextRef.current ?? nextContext;
      return stripVolatileFlowFields(
        flowGraphToDocument({
          id: fileId ?? history.document.id,
          name: fileName ?? history.document.name,
          attrs: nextAttrs,
          nodes: nextNodes,
          edges: nextEdges,
          variables: contextSource.variables,
          stages: contextSource.stages,
          roles: contextSource.roles,
          organizes: contextSource.organizes,
          ...(history.document.viewport ? { viewport: history.document.viewport } : {}),
        }),
      );
    },
    [fileId, fileName, flowStoreKey, history.document],
  );

  useEffect(() => {
    remoteContextRef.current = null;
  }, [flowStoreKey]);

  const applyRemoteContextSnapshot = useCallback(
    (nextContext: FlowContextSnapshot) => {
      remoteContextRef.current = nextContext;
      const nextDocument = mergeFlowContext(historyDocumentRef.current, nextContext);
      if (!historyDirtyRef.current) {
        lastLocalDocumentRef.current = nextDocument;
        replaceRemoteSnapshotRef.current(nextDocument);
      }
      publishFlowDocument(flowStoreKey, nextDocument);
    },
    [flowStoreKey],
  );

  useEffect(() => {
    let cancelled = false;
    if (!pluginContext?.commands?.execute) {
      return undefined;
    }

    void loadFlowContextSnapshot(pluginContext)
      .then((nextContext) => {
        if (cancelled || !nextContext) {
          return;
        }
        applyRemoteContextSnapshot(nextContext);
      })
      .catch(() => undefined);

    const unsubscribe = subscribeFlowContextSnapshot((_moduleId, nextContext) => {
      applyRemoteContextSnapshot(nextContext);
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [applyRemoteContextSnapshot, pluginContext]);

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
      persistDocument(buildDocument(nextNodes, nextEdges, history.document.attrs));
    },
    [buildDocument, history.document.attrs, persistDocument],
  );

  const handleAttrsChange = useCallback(
    (patch: Record<string, unknown>) => {
      const nextAttrs = {
        ...history.document.attrs,
        ...patch,
      };
      persistDocument(buildDocument(nodesRef.current, edgesRef.current, nextAttrs));
    },
    [buildDocument, history.document.attrs, persistDocument],
  );

  const handleNodePropertiesChange = useCallback(
    (nodeId: string, patch: Record<string, unknown>) => {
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
    [buildDocument, history.document.attrs, persistDocument],
  );

  const handleEdgePropertiesChange = useCallback(
    (edgeId: string, patch: Record<string, unknown>) => {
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
          label:
            typeof nextProperties.transName === 'string' ? nextProperties.transName : edge.label,
          data: {
            properties: nextProperties,
          },
        };
      });
      edgesRef.current = nextEdges;
      setEdges(nextEdges);
      persistDocument(buildDocument(nodesRef.current, nextEdges, history.document.attrs));
    },
    [buildDocument, history.document.attrs, persistDocument],
  );

  const getExportFileName = useCallback(
    () =>
      buildFlowExportFileName({
        kind: 'definition',
        document: historyDocumentRef.current,
      }),
    [],
  );

  const handleExportFlowJson = useCallback(() => {
    const payload = buildFlowJsonExportPayload({
      kind: 'definition',
      document: historyDocumentRef.current,
      nodes: nodesRef.current,
      edges: edgesRef.current,
    });
    downloadFlowJsonFile(payload, getExportFileName());
  }, [getExportFileName]);

  const handleExportFlowImage = useCallback(async () => {
    if (!exportImageRef.current) {
      throw new Error('流程画布尚未准备好');
    }
    await exportImageRef.current(getExportFileName());
  }, [getExportFileName]);

  const validateSaveDocument = useCallback((nextDocument: FlowDocumentSchema) => {
    const blockReason = getFlowSaveBlockReason(nextDocument);
    if (blockReason) {
      throw new Error(blockReason);
    }
  }, []);

  const notifyCreateInstanceContextWarning = useCallback((nextDocument: FlowDocumentSchema) => {
    const contextWarning = getFlowCreateInstanceContextWarning(nextDocument);
    if (contextWarning) {
      void pluginContextRef.current?.notifications?.warning?.(contextWarning);
    }
  }, []);

  useEffect(() => {
    if (!documentContext) {
      return undefined;
    }
    return documentContext.onSaveRequest(async () => {
      const nextDocument = buildDocument(
        nodesRef.current,
        edgesRef.current,
        history.document.attrs,
      );
      validateSaveDocument(nextDocument);
      documentContext.replaceDocument?.(nextDocument as unknown as Record<string, unknown>);
      history.markSaved();
      publishFlowDocument(fileId ?? nextDocument.id, nextDocument);
    });
  }, [buildDocument, documentContext, fileId, history, validateSaveDocument]);

  useEffect(() => {
    if (!documentContext) {
      return undefined;
    }
    return documentContext.onUndoRequest(() => {
      history.undo();
    });
  }, [documentContext, history]);

  useEffect(() => {
    if (!documentContext) {
      return undefined;
    }
    return documentContext.onRedoRequest(() => {
      history.redo();
    });
  }, [documentContext, history]);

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
        history.undo();
        return;
      }
      if ((key === 'z' && event.shiftKey) || key === 'y') {
        event.preventDefault();
        history.redo();
        return;
      }
      if (key === 's') {
        event.preventDefault();
        if (flowAdapter) {
          const nextDocument = buildDocument(
            nodesRef.current,
            edgesRef.current,
            history.document.attrs,
          );
          validateSaveDocument(nextDocument);
          notifyCreateInstanceContextWarning(nextDocument);
          await flowAdapter.saveDocument(nextDocument);
        }
        history.markSaved();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    buildDocument,
    documentContext,
    flowAdapter,
    history,
    notifyCreateInstanceContextWarning,
    validateSaveDocument,
  ]);

  const selectedNode =
    selectedElement.kind === 'node'
      ? nodes.find((node) => node.id === selectedElement.id)
      : undefined;
  const selectedEdge =
    selectedElement.kind === 'edge'
      ? edges.find((edge) => edge.id === selectedElement.id)
      : undefined;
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
      document: history.document,
      selectedNode,
      selectedEdge,
      unitExpressionOptions,
      mode: 'definition',
      onExportFlowImage: handleExportFlowImage,
      onExportFlowJson: handleExportFlowJson,
      runtimeNodes: nodes,
      runtimeEdges: edges,
      onAttrsChange: handleAttrsChange,
      onNodePropertiesChange: handleNodePropertiesChange,
      onEdgePropertiesChange: handleEdgePropertiesChange,
    });
    return () => clearFlowInspectorState(flowStoreKey);
  }, [
    flowStoreKey,
    handleAttrsChange,
    handleEdgePropertiesChange,
    handleExportFlowImage,
    handleExportFlowJson,
    handleNodePropertiesChange,
    history.document,
    nodes,
    edges,
    unitExpressionOptions,
    selectedEdge,
    selectedNode,
  ]);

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

  const handleSelectElement = useCallback(
    (selection: FlowSelection) => {
      setSelectedElement(selection);
      if (selection.kind === 'document') {
        renderContext?.canvasHost.interaction.requestInspectorTab?.('flow.props');
      }
    },
    [renderContext],
  );

  return (
    <div className="flow-editor">
      <FlowCanvas
        nodes={nodes}
        edges={edges}
        selectedElement={selectedElement}
        focusNodeRequest={focusRequest}
        readOnly={effectiveReadOnly}
        initialViewport={history.document.viewport}
        activeCanvasTool={activeCanvasTool}
        onActiveCanvasToolChange={setActiveCanvasTool}
        onCanvasRuntimeReady={onCanvasRuntimeReady}
        onCanvasExportReady={(exportImage) => {
          exportImageRef.current = exportImage;
        }}
        onNodesChange={setNodes}
        onEdgesChange={setEdges}
        onGraphChange={handleGraphChange}
        onSelectElement={handleSelectElement}
      />
    </div>
  );
}
