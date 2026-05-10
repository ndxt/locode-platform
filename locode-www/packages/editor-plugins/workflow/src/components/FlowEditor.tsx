import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CanvasRendererDocumentContext,
  CanvasRendererHostRuntime,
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
import { executeFlowHostCommand, FLOW_HOST_COMMAND_IDS } from '../flow-host-adapter';
import { useFlowHistory } from '../hooks/useFlowHistory';
import type { FlowCanvasEdge, FlowCanvasNode, FlowDocumentSchema } from '../types';
import { FlowCanvas } from './FlowCanvas';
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
  readOnly?: boolean | undefined;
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
  readOnly,
  activeCanvasTool,
  setActiveCanvasTool,
  onCanvasRuntimeReady,
  documentContext,
}: FlowEditorProps) {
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
  const initialGraph = useMemo(() => flowDocumentToGraph(history.document), [history.document]);
  const [nodes, setNodes] = useState(initialGraph.nodes);
  const [edges, setEdges] = useState(initialGraph.edges);
  const [selectedElement, setSelectedElement] = useState<FlowSelection>({ kind: 'document' });
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const historyDocumentRef = useRef(history.document);
  const lastLocalDocumentRef = useRef<FlowDocumentSchema | null>(null);
  const currentFileIdRef = useRef(fileId ?? documentSchema?.id);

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
          label: typeof nextProperties.label === 'string' ? nextProperties.label : edge.label,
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

  useEffect(() => {
    if (!documentContext) {
      return undefined;
    }
    return documentContext.onSaveRequest(() => {
      const nextDocument = buildDocument(
        nodesRef.current,
        edgesRef.current,
        history.document.attrs,
      );
      documentContext.replaceDocument?.(nextDocument as unknown as Record<string, unknown>);
      history.markSaved();
      publishFlowDocument(fileId ?? nextDocument.id, nextDocument);
    });
  }, [buildDocument, documentContext, fileId, history]);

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
    const handleKeyDown = (event: KeyboardEvent) => {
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
        history.markSaved();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [documentContext, history]);

  const selectedNode =
    selectedElement.kind === 'node'
      ? nodes.find((node) => node.id === selectedElement.id)
      : undefined;
  const selectedEdge =
    selectedElement.kind === 'edge'
      ? edges.find((edge) => edge.id === selectedElement.id)
      : undefined;
  const flowStoreKey = fileId ?? history.document.id;
  const pageOperationOptions = useMemo(
    () =>
      (pluginContext?.filesystem?.queryFileOptions?.('page') ?? [])
        .map((option: unknown) => {
          if (!option || typeof option !== 'object') {
            return undefined;
          }
          const record = option as Record<string, unknown>;
          const rawValue = record.rawValue ?? record.value ?? record.id ?? record.path;
          if (typeof rawValue !== 'string' || !rawValue.trim()) {
            return undefined;
          }
          const normalizedValue = rawValue.startsWith('page.')
            ? rawValue.slice('page.'.length)
            : rawValue;
          const rawLabel = record.label ?? record.name ?? normalizedValue;
          return {
            value: normalizedValue,
            label:
              typeof rawLabel === 'string' && rawLabel.trim() ? rawLabel.trim() : normalizedValue,
          };
        })
        .filter(
          (option): option is { value: string; label: string } =>
            Boolean(option?.value) && Boolean(option?.label),
        ),
    [pluginContext],
  );
  const apiOperationOptions = useMemo(
    () =>
      (pluginContext?.filesystem?.queryFileOptions?.('api') ?? [])
        .map((option: unknown) => {
          if (!option || typeof option !== 'object') {
            return undefined;
          }
          const record = option as Record<string, unknown>;
          const rawValue = record.rawValue ?? record.value ?? record.id ?? record.path;
          if (typeof rawValue !== 'string' || !rawValue.trim()) {
            return undefined;
          }
          const normalizedValue = rawValue.startsWith('gateway.')
            ? rawValue.slice('gateway.'.length)
            : rawValue;
          const rawLabel = record.label ?? record.name ?? record.fileName ?? normalizedValue;
          return {
            value: normalizedValue,
            label:
              typeof rawLabel === 'string' && rawLabel.trim() ? rawLabel.trim() : normalizedValue,
          };
        })
        .filter(
          (option): option is { value: string; label: string } =>
            Boolean(option?.value) && Boolean(option?.label),
        ),
    [pluginContext],
  );
  const [unitExpressionOptions, setUnitExpressionOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);
  const [roleTypeOptions, setRoleTypeOptions] = useState<Array<{ value: string; label: string }>>(
    [],
  );
  const roleOptionsByTypeCacheRef = useRef<Map<string, Array<{ value: string; label: string }>>>(
    new Map(),
  );
  const roleOptionsByTypeInflightRef = useRef<
    Map<string, Promise<Array<{ value: string; label: string }>>>
  >(new Map());
  const flowRoleOptionsInflightRef = useRef<Promise<
    Array<{ value: string; label: string }>
  > | null>(null);
  const systemRoleOptionsCacheRef = useRef<Array<{ value: string; label: string }> | null>(null);
  const systemRoleOptionsInflightRef = useRef<Promise<
    Array<{ value: string; label: string }>
  > | null>(null);

  const listFlowRoleOptions = useCallback(async (): Promise<
    Array<{ value: string; label: string }>
  > => {
    if (!pluginContext?.commands?.execute) {
      return [];
    }

    if (flowRoleOptionsInflightRef.current) {
      return await flowRoleOptionsInflightRef.current;
    }

    const request = executeFlowHostCommand(
      pluginContext,
      FLOW_HOST_COMMAND_IDS.listRoles,
      undefined,
    )
      .then((result) => {
        const options = result
          .map((role) => {
            const value = typeof role.roleCode === 'string' ? role.roleCode.trim() : '';
            if (!value) {
              return null;
            }
            const roleName = typeof role.roleName === 'string' ? role.roleName.trim() : '';
            return {
              value,
              label: roleName ? `${roleName} (${value})` : value,
            };
          })
          .filter((option): option is { value: string; label: string } => option !== null)
          .sort((left, right) => left.value.localeCompare(right.value));

        return options;
      })
      .finally(() => {
        flowRoleOptionsInflightRef.current = null;
      });

    flowRoleOptionsInflightRef.current = request;
    return await request;
  }, [pluginContext]);

  const listRoleOptionsByType = useCallback(
    async (roleType: string): Promise<Array<{ value: string; label: string }>> => {
      const normalizedRoleType = roleType.trim();
      if (!normalizedRoleType || !pluginContext?.commands?.execute) {
        return [];
      }

      const cached = roleOptionsByTypeCacheRef.current.get(normalizedRoleType);
      if (cached) {
        return cached;
      }

      const inflight = roleOptionsByTypeInflightRef.current.get(normalizedRoleType);
      if (inflight) {
        return await inflight;
      }

      const request = executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listRolesByType, {
        roleType: normalizedRoleType,
      })
        .then((result) => {
          const options = Object.entries(result)
            .map(([value, label]) => ({
              value,
              label: label.trim() || value,
            }))
            .sort((left, right) => left.value.localeCompare(right.value));

          roleOptionsByTypeCacheRef.current.set(normalizedRoleType, options);
          return options;
        })
        .finally(() => {
          roleOptionsByTypeInflightRef.current.delete(normalizedRoleType);
        });

      roleOptionsByTypeInflightRef.current.set(normalizedRoleType, request);
      return await request;
    },
    [pluginContext],
  );

  const listSystemRoleOptions = useCallback(async (): Promise<
    Array<{ value: string; label: string }>
  > => {
    if (!pluginContext?.commands?.execute) {
      return [];
    }

    if (systemRoleOptionsCacheRef.current) {
      return systemRoleOptionsCacheRef.current;
    }

    if (systemRoleOptionsInflightRef.current) {
      return await systemRoleOptionsInflightRef.current;
    }

    const request = executeFlowHostCommand(
      pluginContext,
      FLOW_HOST_COMMAND_IDS.listSystemRoles,
      undefined,
    )
      .then((result) => {
        const options = Object.entries(result)
          .map(([value, label]) => ({
            value,
            label: label.trim() || value,
          }))
          .sort((left, right) => left.value.localeCompare(right.value));
        systemRoleOptionsCacheRef.current = options;
        return options;
      })
      .finally(() => {
        systemRoleOptionsInflightRef.current = null;
      });

    systemRoleOptionsInflightRef.current = request;
    return await request;
  }, [pluginContext]);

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
    let cancelled = false;
    if (!pluginContext?.commands?.execute) {
      setRoleTypeOptions([]);
      return undefined;
    }

    void executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listRoleTypes, undefined)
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
        setRoleTypeOptions(options);
      })
      .catch(() => {
        if (!cancelled) {
          setRoleTypeOptions([]);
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
      pageOperationOptions,
      apiOperationOptions,
      unitExpressionOptions,
      roleTypeOptions,
      listFlowRoleOptions,
      listRoleOptionsByType,
      listSystemRoleOptions,
      readOnly,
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
    history.document,
    apiOperationOptions,
    pageOperationOptions,
    unitExpressionOptions,
    roleTypeOptions,
    listFlowRoleOptions,
    listRoleOptionsByType,
    listSystemRoleOptions,
    readOnly,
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

  return (
    <div className="flow-editor">
      <FlowCanvas
        nodes={nodes}
        edges={edges}
        selectedElement={selectedElement}
        focusNodeRequest={focusRequest}
        readOnly={readOnly}
        initialViewport={history.document.viewport}
        activeCanvasTool={activeCanvasTool}
        onActiveCanvasToolChange={setActiveCanvasTool}
        onCanvasRuntimeReady={onCanvasRuntimeReady}
        onNodesChange={setNodes}
        onEdgesChange={setEdges}
        onGraphChange={handleGraphChange}
        onSelectElement={setSelectedElement}
      />
    </div>
  );
}
