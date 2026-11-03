import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import { patchFlowEdgeProperties } from '../flow-edge-layout';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MarkerType } from '@xyflow/react';
import { sameFileContent } from '@shenbi/editor-core';
import { ListTree } from 'lucide-react';
import { Button } from 'antd';
import { getPluginCommandAccess } from '@shenbi/editor-plugin-api';
import {
  DEFAULT_FLOW_EDGE_PROPERTIES,
  createFlowCanvasNode,
  createDefaultFlowDocument,
  flowDocumentToGraph,
  flowGraphToDocument,
  isFlowDocumentSchema,
  mergeFlowStageContext,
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
  stripFlowFileExtension,
} from '../flow-host-adapter';
import { buildFlowExportFileName } from '../flow-export';
import { useFlowHistory } from '../hooks/useFlowHistory';
import { areFlowSelectionsEqual, deleteFlowSelectedNodes } from '../flow-selection';
import { isParallelWorkflowApproval, parseWorkflowApprovalMode } from '@shenbi/schema';
import { switchApproveMacroStructure } from '../flow-approve-macro';
import {
  buildFlowBranchEdgeDefaults,
  buildFlowBranchRouteHandleId,
  normalizeFlowBranchRoutes,
} from '../flow-branch-routes';
import {
  applyFlowDesignLayout,
  clearFlowStageCodeFromNodes,
  getFlowStageCode,
  getFlowStageLayoutDirection,
  normalizeFlowStageLayouts,
  resizeFlowStageLayout,
} from '../flow-stage-layout';
import type {
  FlowCanvasEdge,
  FlowCanvasNode,
  FlowContextSnapshot,
  FlowDocumentSchema,
  FlowSelection,
  FlowStage,
} from '../types';
import {
  loadFlowContextSnapshot,
  loadFlowModuleContext,
  subscribeFlowContextSnapshot,
} from './flow-context-data';
import { FlowCanvas } from './FlowCanvas';
import '../styles/flow.css';
import type { FlowEditorProps } from '../types';

const SHORT_ID_SPACE = 36 ** 6;
const BRANCH_ROUTE_NODE_X_OFFSET = 240;
const BRANCH_ROUTE_NODE_Y_GAP = 112;
const BRANCH_ROUTE_NODE_COLLISION_WIDTH = 144;
const BRANCH_ROUTE_NODE_COLLISION_HEIGHT = 72;

function createShortId(existingIds: Set<string>, prefix: string): string {
  for (let index = 0; index < 100; index += 1) {
    const suffix = Math.floor(Math.random() * SHORT_ID_SPACE)
      .toString(36)
      .padStart(6, '0');
    const id = `${prefix}-${suffix}`;
    if (!existingIds.has(id)) {
      return id;
    }
  }
  return `${prefix}-${Date.now().toString(36)}`;
}

function hasNearbyFlowNode(position: { x: number; y: number }, nodes: FlowCanvasNode[]): boolean {
  return nodes.some(
    (node) =>
      Math.abs(node.position.x - position.x) < BRANCH_ROUTE_NODE_COLLISION_WIDTH &&
      Math.abs(node.position.y - position.y) < BRANCH_ROUTE_NODE_COLLISION_HEIGHT,
  );
}

function buildBranchRouteNodePosition(
  branchNode: FlowCanvasNode,
  routeIndex: number,
  nodes: FlowCanvasNode[],
): { x: number; y: number } {
  const position = {
    x: Math.round(branchNode.position.x + BRANCH_ROUTE_NODE_X_OFFSET),
    y: Math.round(branchNode.position.y + routeIndex * BRANCH_ROUTE_NODE_Y_GAP),
  };
  for (let attempts = 0; attempts < 20 && hasNearbyFlowNode(position, nodes); attempts += 1) {
    position.y += BRANCH_ROUTE_NODE_Y_GAP;
  }
  return position;
}

function createFlowEditorEdge(args: {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null | undefined;
  properties?: Record<string, unknown> | undefined;
}): FlowCanvasEdge {
  const properties: Record<string, unknown> = {
    ...DEFAULT_FLOW_EDGE_PROPERTIES,
    ...(args.properties ?? {}),
  };
  return {
    id: args.id,
    type: 'flowEdge',
    source: args.source,
    target: args.target,
    ...(args.sourceHandle ? { sourceHandle: args.sourceHandle } : {}),
    label:
      typeof properties.transName === 'string' && properties.transName.trim()
        ? properties.transName.trim()
        : undefined,
    markerEnd: {
      type: MarkerType.ArrowClosed,
    },
    data: {
      properties,
    },
  };
}

function getDocumentSignature(document: FlowDocumentSchema): string {
  return JSON.stringify(document);
}

function stripVolatileFlowFields(document: FlowDocumentSchema): FlowDocumentSchema {
  return {
    id: document.id,
    layout: document.layout,
    name: document.name,
    type: document.type,
    attrs: document.attrs,
    nodes: document.nodes,
    edges: document.edges,
    groups: document.groups ?? [],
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
  const stages = mergeFlowStageContext(document.stages, context.stages);
  return stripVolatileFlowFields({
    ...document,
    variables: context.variables ?? [],
    stages,
    roles: context.roles ?? [],
    organizes: context.organizes ?? [],
  });
}

function normalizeStageCode(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function buildStageHostPayload(stage: FlowStage): Omit<FlowStage, 'moduleId'> {
  const payload: Omit<FlowStage, 'moduleId'> = {
    stageCode: stage.stageCode,
    stageName: stage.stageName,
    stageOrder: stage.stageOrder,
    timeLimit: stage.timeLimit,
    expireOpt: stage.expireOpt,
    warningParam: stage.warningParam,
    expireCallApi: stage.expireCallApi,
  };

  return payload;
}

function resolveFlowDocumentLayoutDirection(
  document: Pick<FlowDocumentSchema, 'attrs' | 'layout'>,
) {
  return getFlowStageLayoutDirection(
    document.layout?.direction ??
      document.attrs.layoutDirection ??
      document.attrs.stageLayoutDirection,
  );
}

export function FlowEditor({
  documentSchema,
  isDirty,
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
  useCurrentLocale();
  const effectiveReadOnly = readOnly;
  const fallbackDocument = useMemo(
    () =>
      createDefaultFlowDocument(
        fileId ?? documentSchema?.id ?? 'flow',
        documentSchema?.name ?? (fileName ? stripFlowFileExtension(fileName) : '工作流程'),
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
    isDirty,
  });
  const flowAdapter = renderContext ? createFlowHostAdapter(renderContext) : undefined;
  const initialGraph = useMemo(() => flowDocumentToGraph(history.document), [history.document]);
  const [nodes, setNodes] = useState(initialGraph.nodes);
  const [edges, setEdges] = useState(initialGraph.edges);
  const [selectedElement, setSelectedElement] = useState<FlowSelection>({ kind: 'document' });
  const [layoutDirectionRequest, setLayoutDirectionRequest] = useState<{
    direction: 'vertical' | 'horizontal';
    token: number;
  }>();
  const flowStoreKey = fileId ?? history.document.id;
  const flowModuleId = history.document.attrs.moduleId?.trim();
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
      nextStages?: FlowStage[] | undefined,
    ) => {
      const contextSource = remoteContextRef.current ?? nextContext;
      return stripVolatileFlowFields(
        flowGraphToDocument({
          // Workspace fileId keys editor state; the authored document owns the native flow ID.
          id: history.document.id,
          name: history.document.name,
          attrs: nextAttrs,
          layout: history.document.layout,
          sourceDocument: history.document,
          nodes: nextNodes,
          edges: nextEdges,
          variables: contextSource.variables,
          stages: nextStages ?? nextContext.stages ?? contextSource.stages,
          roles: contextSource.roles,
          organizes: contextSource.organizes,
          ...(history.document.viewport ? { viewport: history.document.viewport } : {}),
        }),
      );
    },
    [history.document],
  );

  useEffect(() => {
    remoteContextRef.current = null;
  }, [flowModuleId, flowStoreKey]);

  const applyRemoteContextSnapshot = useCallback(
    (nextContext: FlowContextSnapshot) => {
      const nextDocument = mergeFlowContext(historyDocumentRef.current, nextContext);
      remoteContextRef.current = {
        ...nextContext,
        stages: nextDocument.stages ?? [],
      };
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
    let moduleId = flowModuleId;
    if (!pluginContext?.commands?.execute) {
      return undefined;
    }

    void (async () => {
      moduleId ??= (await loadFlowModuleContext(pluginContext))?.moduleId?.trim();
      if (cancelled || !moduleId) return;
      const nextContext = await loadFlowContextSnapshot(pluginContext, { moduleId });
      if (cancelled || !nextContext) {
        return;
      }
      applyRemoteContextSnapshot(nextContext);
    })().catch(() => undefined);

    const unsubscribe = subscribeFlowContextSnapshot((changedModuleId, nextContext) => {
      if (!moduleId || changedModuleId !== moduleId) return;
      applyRemoteContextSnapshot(nextContext);
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [applyRemoteContextSnapshot, flowModuleId, pluginContext]);

  const persistDocument = useCallback(
    (nextDocument: FlowDocumentSchema) => {
      lastLocalDocumentRef.current = nextDocument;
      historyDocumentRef.current = nextDocument;
      historyDirtyRef.current = true;
      history.pushState(nextDocument);
      publishFlowDocument(fileId ?? nextDocument.id, nextDocument);
      documentContext?.replaceDocument?.(nextDocument as unknown as Record<string, unknown>);
    },
    [documentContext, fileId, history],
  );

  useEffect(() => {
    return documentContext?.registerWorkingDocumentHandlers?.({
      get: () => buildDocument(nodesRef.current, edgesRef.current, history.document.attrs),
      replace: (content) => {
        if (
          !content ||
          typeof content !== 'object' ||
          !('type' in content) ||
          content.type !== 'workflow-flow' ||
          !('nodes' in content) ||
          !Array.isArray(content.nodes) ||
          !('edges' in content) ||
          !Array.isArray(content.edges)
        ) {
          throw new Error(
            workflowText('flowEditor.FlowEditor.replace.invalidWorkflowDocumentFormat'),
          );
        }
        // The host echoes this body into documentSchema. Use the same canonical
        // defaults as that effect so a local import cannot look like a new
        // external document and reset its dirty/undo history.
        const next = stripVolatileFlowFields(
          normalizeFlowDocument(
            content,
            fileId ?? history.document.id,
            fileName ?? history.document.name,
          ),
        );
        const graph = flowDocumentToGraph(next);
        nodesRef.current = graph.nodes;
        edgesRef.current = graph.edges;
        setNodes(graph.nodes);
        setEdges(graph.edges);
        persistDocument(next);
        documentContext.markDirty(true);
      },
    });
  }, [buildDocument, documentContext, fileId, fileName, history.document.attrs, persistDocument]);

  const handleGraphChange = useCallback(
    (
      nextNodes: FlowCanvasNode[],
      nextEdges: FlowCanvasEdge[],
      stages?: FlowStage[],
      layout?: FlowDocumentSchema['layout'],
      canonicalDocument?: FlowDocumentSchema,
    ) => {
      if (canonicalDocument) {
        persistDocument(canonicalDocument);
        return;
      }
      const document = buildDocument(
        nextNodes,
        nextEdges,
        history.document.attrs,
        history.document,
        stages,
      );
      persistDocument(layout ? { ...document, layout } : document);
    },
    [buildDocument, history.document.attrs, persistDocument],
  );

  const handleSelectedNodesDelete = useCallback(
    (nodeIds: readonly string[]) => {
      if (effectiveReadOnly) {
        return;
      }
      const result = deleteFlowSelectedNodes({
        nodes: nodesRef.current,
        edges: edgesRef.current,
        selectedNodeIds: nodeIds,
      });
      if (result.deletedNodeIds.length === 0) {
        return;
      }
      nodesRef.current = result.nodes;
      edgesRef.current = result.edges;
      setNodes(result.nodes);
      setEdges(result.edges);
      setSelectedElement({ kind: 'document' });
      persistDocument(buildDocument(result.nodes, result.edges, history.document.attrs));
    },
    [buildDocument, effectiveReadOnly, history.document.attrs, persistDocument],
  );

  const handleAttrsChange = useCallback(
    (patch: Record<string, unknown>) => {
      const nextAttrs = {
        ...history.document.attrs,
        ...patch,
      };
      const shouldNormalizeStages =
        Object.prototype.hasOwnProperty.call(patch, 'stageLayoutDirection') ||
        Object.prototype.hasOwnProperty.call(patch, 'layoutDirection');
      if (!shouldNormalizeStages) {
        persistDocument(buildDocument(nodesRef.current, edgesRef.current, nextAttrs));
        return;
      }
      const nextStageDirection = resolveFlowDocumentLayoutDirection({ attrs: nextAttrs });
      if (nextStageDirection !== resolveFlowDocumentLayoutDirection(history.document)) {
        setLayoutDirectionRequest((previous) => ({
          direction: nextStageDirection,
          token: (previous?.token ?? 0) + 1,
        }));
      }
    },
    [buildDocument, history.document, history.document.attrs, persistDocument],
  );

  const handleNodePropertiesChange = useCallback(
    (nodeId: string, patch: Record<string, unknown>) => {
      const targetNode = nodesRef.current.find((node) => node.id === nodeId);
      let nextNodes = nodesRef.current.map((node) => {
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
      let nextEdges = edgesRef.current;
      // 审批模式切换图结构联动（M4）：approve.mode 跨语义族（{S,O,W}↔{L,F}）时
      // 增删包裹 C 的 instance(U) 节点，与属性变更同批持久化（撤销重做原子）
      if (typeof patch.optParam === 'string' && targetNode?.data.nodeType === 'commonly') {
        const previousMode = parseWorkflowApprovalMode(targetNode.data.properties.optParam);
        const nextMode = parseWorkflowApprovalMode(patch.optParam);
        if (
          previousMode &&
          nextMode &&
          isParallelWorkflowApproval(previousMode) !== isParallelWorkflowApproval(nextMode)
        ) {
          const switched = switchApproveMacroStructure({
            nodes: nextNodes,
            edges: nextEdges,
            approveNodeId: nodeId,
            nextMode,
            horizontalLayout: resolveFlowDocumentLayoutDirection(history.document) === 'horizontal',
          });
          if (switched) {
            nextNodes = switched.nodes;
            nextEdges = switched.edges;
          }
        }
      }
      if (targetNode?.data.nodeType === 'group' && ('entryNodeId' in patch || 'exits' in patch)) {
        const changedDocument = buildDocument(nextNodes, nextEdges, history.document.attrs);
        changedDocument.edges = changedDocument.edges.map((edge) =>
          edge.startNodeId === nodeId || edge.endNodeId === nodeId
            ? { ...edge, layout: undefined }
            : edge,
        );
        const rebound = flowDocumentToGraph(changedDocument);
        nextNodes = rebound.nodes;
        nextEdges = rebound.edges;
      }
      nodesRef.current = nextNodes;
      edgesRef.current = nextEdges;
      setNodes(nextNodes);
      setEdges(nextEdges);
      persistDocument(buildDocument(nextNodes, nextEdges, history.document.attrs));
    },
    [buildDocument, history.document.attrs, persistDocument],
  );

  const handleEdgePropertiesChange = useCallback(
    (edgeId: string, patch: Record<string, unknown>) => {
      const nextEdges = edgesRef.current.map((edge) => {
        if (edge.id !== edgeId) {
          return edge;
        }
        return patchFlowEdgeProperties(edge, patch);
      });
      edgesRef.current = nextEdges;
      setEdges(nextEdges);
      persistDocument(buildDocument(nodesRef.current, nextEdges, history.document.attrs));
    },
    [buildDocument, history.document.attrs, persistDocument],
  );

  const handleStagesChange = useCallback(
    (nextStages: FlowStage[], nextNodes: FlowCanvasNode[] = nodesRef.current) => {
      nodesRef.current = nextNodes;
      setNodes(nextNodes);
      persistDocument(
        buildDocument(
          nextNodes,
          edgesRef.current,
          history.document.attrs,
          history.document,
          nextStages,
        ),
      );
    },
    [buildDocument, history.document, history.document.attrs, persistDocument],
  );

  const handleStageChange = useCallback(
    (stageCode: string, patch: Record<string, unknown>) => {
      const oldStageCode = normalizeStageCode(stageCode);
      if (!oldStageCode) {
        return;
      }
      const hasStageCodePatch = Object.prototype.hasOwnProperty.call(patch, 'stageCode');
      const hasLanePatch =
        Object.prototype.hasOwnProperty.call(patch, 'laneX') ||
        Object.prototype.hasOwnProperty.call(patch, 'laneWidth') ||
        Object.prototype.hasOwnProperty.call(patch, 'laneY') ||
        Object.prototype.hasOwnProperty.call(patch, 'laneHeight');
      const nextStageCode = hasStageCodePatch ? normalizeStageCode(patch.stageCode) : oldStageCode;
      let nextStages = (historyDocumentRef.current.stages ?? []).map((stage) =>
        getFlowStageCode(stage) === oldStageCode ? { ...stage, ...patch } : stage,
      );
      let nextNodes = nodesRef.current;
      if (hasStageCodePatch && oldStageCode !== nextStageCode) {
        nextNodes = nextNodes.map((node) => {
          if (normalizeStageCode(node.data.properties.stageCode) !== oldStageCode) {
            return node;
          }
          return {
            ...node,
            data: {
              ...node.data,
              properties: {
                ...node.data.properties,
                stageCode: nextStageCode,
              },
            },
          };
        });
      }
      if (hasLanePatch) {
        const stageDirection = resolveFlowDocumentLayoutDirection(historyDocumentRef.current);
        nextStages = resizeFlowStageLayout(
          historyDocumentRef.current.stages ?? [],
          oldStageCode,
          patch,
          stageDirection,
        );
        const layout = applyFlowDesignLayout(nextNodes, nextStages, stageDirection);
        nextStages = layout.stages;
        nextNodes = layout.nodes;
      }
      nodesRef.current = nextNodes;
      setNodes(nextNodes);
      if (hasStageCodePatch) {
        setSelectedElement(
          nextStageCode ? { kind: 'stage', stageCode: nextStageCode } : { kind: 'document' },
        );
      }
      persistDocument(
        buildDocument(
          nextNodes,
          edgesRef.current,
          history.document.attrs,
          history.document,
          nextStages,
        ),
      );
    },
    [buildDocument, history.document, history.document.attrs, persistDocument],
  );

  const handleStageDelete = useCallback(
    (stageCode: string) => {
      const normalizedStageCode = normalizeStageCode(stageCode);
      if (!normalizedStageCode) {
        return;
      }
      const nextStages = (historyDocumentRef.current.stages ?? []).filter(
        (stage) => getFlowStageCode(stage) !== normalizedStageCode,
      );
      const normalizedStages = normalizeFlowStageLayouts(
        nextStages,
        resolveFlowDocumentLayoutDirection(historyDocumentRef.current),
      );
      const clearedNodes = clearFlowStageCodeFromNodes(nodesRef.current, normalizedStageCode);
      const layout = applyFlowDesignLayout(
        clearedNodes,
        normalizedStages,
        resolveFlowDocumentLayoutDirection(historyDocumentRef.current),
      );
      const nextNodes = layout.nodes;
      const finalStages = layout.stages;
      nodesRef.current = nextNodes;
      setNodes(nextNodes);
      setSelectedElement({ kind: 'document' });
      persistDocument(
        buildDocument(
          nextNodes,
          edgesRef.current,
          history.document.attrs,
          history.document,
          finalStages,
        ),
      );
    },
    [buildDocument, history.document, history.document.attrs, persistDocument],
  );

  const handleBranchRouteAdd = useCallback(
    (branchNodeId: string) => {
      if (effectiveReadOnly) {
        return;
      }
      const branchNode = nodesRef.current.find((node) => node.id === branchNodeId);
      if (!branchNode || branchNode.data.nodeType !== 'branch') {
        return;
      }
      const sourceEdges = edgesRef.current.filter((edge) => edge.source === branchNodeId);
      const nodeIds = new Set(nodesRef.current.map((node) => node.id));
      const edgeIds = new Set(edgesRef.current.map((edge) => edge.id));
      const nextEdgeId = createShortId(edgeIds, 'edge');
      const nextNode = createFlowCanvasNode({
        id: createShortId(nodeIds, 'commonly'),
        type: 'commonly',
        position: buildBranchRouteNodePosition(branchNode, sourceEdges.length, nodesRef.current),
        properties: {
          nodeName: '交互操作',
        },
      });
      const nextEdge = createFlowEditorEdge({
        id: nextEdgeId,
        source: branchNodeId,
        target: nextNode.id,
        sourceHandle: buildFlowBranchRouteHandleId(nextEdgeId),
        properties: buildFlowBranchEdgeDefaults(branchNode.data.nodeType, sourceEdges),
      });
      const nextNodes = [...nodesRef.current, nextNode];
      const nextEdges = [...edgesRef.current, nextEdge];
      nodesRef.current = nextNodes;
      edgesRef.current = nextEdges;
      setNodes(nextNodes);
      setEdges(nextEdges);
      persistDocument(buildDocument(nextNodes, nextEdges, history.document.attrs));
    },
    [buildDocument, effectiveReadOnly, history.document.attrs, persistDocument],
  );

  const handleBranchRouteRemove = useCallback(
    (edgeId: string) => {
      if (effectiveReadOnly) {
        return;
      }
      const edge = edgesRef.current.find((item) => item.id === edgeId);
      const sourceNode = edge
        ? nodesRef.current.find((node) => node.id === edge.source)
        : undefined;
      if (!edge || sourceNode?.data.nodeType !== 'branch') {
        return;
      }
      const nextEdges = edgesRef.current.filter((item) => item.id !== edgeId);
      edgesRef.current = nextEdges;
      setEdges(nextEdges);
      if (selectedElement.kind === 'edge' && selectedElement.id === edgeId) {
        setSelectedElement({ kind: 'node', id: sourceNode.id });
      }
      persistDocument(buildDocument(nodesRef.current, nextEdges, history.document.attrs));
    },
    [buildDocument, effectiveReadOnly, history.document.attrs, persistDocument, selectedElement],
  );

  const getExportFileName = useCallback(
    () =>
      buildFlowExportFileName({
        kind: 'definition',
        document: historyDocumentRef.current,
      }),
    [],
  );

  const handleExportFlowImage = useCallback(async () => {
    if (!exportImageRef.current) {
      throw new Error(
        workflowText('flowEditor.handleExportFlowImage.theWorkflowCanvasIsNotReadyYet'),
      );
    }
    await exportImageRef.current(getExportFileName());
  }, [getExportFileName]);

  const syncFlowStagesWithHost = useCallback(async (nextDocument: FlowDocumentSchema) => {
    const pluginContext = pluginContextRef.current;
    if (!pluginContext?.commands?.execute) {
      return;
    }
    const localStages = (nextDocument.stages ?? []).filter((stage) =>
      normalizeStageCode(stage.stageCode),
    );
    const moduleId = nextDocument.attrs.moduleId;
    if (localStages.length === 0) {
      return;
    }

    let existingStages: FlowStage[];
    try {
      existingStages = await executeFlowHostCommand(
        pluginContext,
        FLOW_HOST_COMMAND_IDS.listStages,
        undefined,
        moduleId,
      );
    } catch {
      return;
    }

    const stagesByCode = new Map(
      existingStages.map((stage) => [normalizeStageCode(stage.stageCode), stage]),
    );
    for (const stage of localStages) {
      const stageCode = normalizeStageCode(stage.stageCode);
      const existing = stagesByCode.get(stageCode);
      const payload = buildStageHostPayload(stage);
      if (existing) {
        const current = buildStageHostPayload(existing);
        if (
          Object.keys(payload).every(
            (key) => String(payload[key] ?? '') === String(current[key] ?? ''),
          )
        )
          continue;
      }
      const commandId = existing
        ? FLOW_HOST_COMMAND_IDS.updateStage
        : FLOW_HOST_COMMAND_IDS.createStage;
      await executeFlowHostCommand(pluginContext, commandId, payload, moduleId);
    }
  }, []);

  useEffect(() => {
    if (!documentContext) {
      return undefined;
    }
    return documentContext.onSaveRequest(async () => {
      const sourceDocument = historyDocumentRef.current;
      const sourceNodes = nodesRef.current;
      const sourceEdges = edgesRef.current;
      const nextDocument = buildDocument(sourceNodes, sourceEdges, history.document.attrs);
      const normalizedDocument = normalizeFlowBranchRoutes(nextDocument);
      await syncFlowStagesWithHost(normalizedDocument);
      // Stage synchronization may finish after another edit or a conflict
      // resolution replaced this file. Do not replay the captured old body.
      if (
        !sameFileContent(historyDocumentRef.current, sourceDocument) ||
        !sameFileContent(nodesRef.current, sourceNodes) ||
        !sameFileContent(edgesRef.current, sourceEdges)
      )
        return;
      documentContext.replaceDocument?.(normalizedDocument as unknown as Record<string, unknown>);
      publishFlowDocument(fileId ?? normalizedDocument.id, normalizedDocument);
    });
  }, [buildDocument, documentContext, fileId, history, syncFlowStagesWithHost]);

  useEffect(
    () =>
      documentContext?.onDidSave?.((content) => {
        if (isFlowDocumentSchema(content)) {
          history.markSaved(
            stripVolatileFlowFields(
              normalizeFlowDocument(content, fileId ?? content.id, fileName ?? content.name),
            ),
          );
        }
      }),
    [documentContext, fileId, fileName, history.markSaved],
  );

  useEffect(() => {
    if (!documentContext) {
      return undefined;
    }
    return documentContext.onUndoRequest(() => {
      const previous = history.undo();
      if (previous) {
        lastLocalDocumentRef.current = null;
        documentContext.replaceDocument?.(previous);
      }
    });
  }, [documentContext, history]);

  useEffect(() => {
    if (!documentContext) {
      return undefined;
    }
    return documentContext.onRedoRequest(() => {
      const next = history.redo();
      if (next) {
        lastLocalDocumentRef.current = null;
        documentContext.replaceDocument?.(next);
      }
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
          const normalizedDocument = normalizeFlowBranchRoutes(nextDocument);
          await syncFlowStagesWithHost(normalizedDocument);
          await flowAdapter.saveDocument(normalizedDocument);
          history.markSaved(normalizedDocument);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [buildDocument, documentContext, flowAdapter, history, syncFlowStagesWithHost]);

  const selectedNode = useMemo(
    () =>
      selectedElement.kind === 'node'
        ? nodes.find((node) => node.id === selectedElement.id)
        : undefined,
    [nodes, selectedElement],
  );
  const selectedNodes = useMemo(() => {
    if (selectedElement.kind !== 'nodes') {
      return undefined;
    }
    const selectedIds = new Set(selectedElement.ids);
    return nodes.filter((node) => selectedIds.has(node.id));
  }, [nodes, selectedElement]);
  const selectedEdge = useMemo(
    () =>
      selectedElement.kind === 'edge'
        ? edges.find((edge) => edge.id === selectedElement.id)
        : undefined,
    [edges, selectedElement],
  );
  const selectedStage = useMemo(
    () =>
      selectedElement.kind === 'stage'
        ? history.document.stages?.find(
            (stage) => getFlowStageCode(stage) === selectedElement.stageCode,
          )
        : undefined,
    [history.document.stages, selectedElement],
  );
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
      selectedNodes,
      selectedEdge,
      selectedStage,
      unitExpressionOptions,
      mode: 'definition',
      readOnly: effectiveReadOnly,
      onExportFlowImage: handleExportFlowImage,
      runtimeNodes: nodes,
      runtimeEdges: edges,
      onAttrsChange: handleAttrsChange,
      onNodePropertiesChange: handleNodePropertiesChange,
      onEdgePropertiesChange: handleEdgePropertiesChange,
      onStageChange: handleStageChange,
      onStageDelete: handleStageDelete,
      onSelectedNodesDelete: handleSelectedNodesDelete,
      onBranchRouteAdd: handleBranchRouteAdd,
      onBranchRouteRemove: handleBranchRouteRemove,
    });
    return () => clearFlowInspectorState(flowStoreKey);
  }, [
    effectiveReadOnly,
    flowStoreKey,
    handleBranchRouteAdd,
    handleBranchRouteRemove,
    handleAttrsChange,
    handleEdgePropertiesChange,
    handleExportFlowImage,
    handleNodePropertiesChange,
    handleSelectedNodesDelete,
    handleStageChange,
    handleStageDelete,
    history.document,
    nodes,
    edges,
    unitExpressionOptions,
    selectedEdge,
    selectedNode,
    selectedNodes,
    selectedStage,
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

  const requestInspectorTab = renderContext?.canvasHost.interaction.requestInspectorTab;
  const handleSelectElement = useCallback(
    (selection: FlowSelection, reveal = false) => {
      setSelectedElement((current) =>
        areFlowSelectionsEqual(current, selection) ? current : selection,
      );
      if (reveal || selection.kind === 'document') {
        requestInspectorTab?.('flow.props');
      }
    },
    [requestInspectorTab],
  );

  const handleOpenFlowInstances = useCallback(async () => {
    const context = pluginContextRef.current;
    const commandAccess = context ? getPluginCommandAccess(context) : undefined;
    if (!commandAccess) {
      return;
    }
    let flowCode = history.document.id;
    if (fileId) {
      try {
        const identity = (await commandAccess.execute('workspace.resolveResource', {
          nodeId: fileId,
          docType: 'flow',
        })) as { nodeId: string; runtimeId: string } | undefined;
        if (!identity?.runtimeId)
          throw new Error(
            workflowText('flowEditor.handleOpenFlowInstances.theResourceHasNotBeenSyncedOrDoes'),
          );
        if (pluginContextRef.current !== context) return;
        flowCode = identity.runtimeId;
      } catch (error) {
        void context?.notifications?.warning?.(
          error instanceof Error
            ? error.message
            : workflowText('flowEditor.handleOpenFlowInstances.theResourceHasNotBeenSyncedOrDoes'),
        );
        return;
      }
    }
    const flowName =
      history.document.name || (fileName ? stripFlowFileExtension(fileName) : '') || flowCode;
    void commandAccess.execute('workbench.openView', {
      viewId: 'workflow.instances',
      label: workflowText('flowEditor.workflowInstanceTab', { name: flowName }),
      instanceId: `flow:${flowCode}`,
      params: {
        flowCode,
        flowName,
        moduleId: flowModuleId,
      },
    });
  }, [fileName, fileId, flowModuleId, history.document.id, history.document.name]);

  return (
    <div className="flow-editor">
      <FlowCanvas
        fileId={fileId}
        documentSnapshot={history.document}
        layoutDirectionRequest={layoutDirectionRequest}
        nodes={nodes}
        edges={edges}
        stages={history.document.stages ?? []}
        stageLayoutDirection={resolveFlowDocumentLayoutDirection(history.document)}
        selectedElement={selectedElement}
        focusNodeRequest={focusRequest}
        readOnly={effectiveReadOnly}
        initialViewport={history.document.viewport}
        fitOnInit
        activeCanvasTool={activeCanvasTool}
        onActiveCanvasToolChange={setActiveCanvasTool}
        onCanvasRuntimeReady={onCanvasRuntimeReady}
        onCanvasExportReady={(exportImage) => {
          exportImageRef.current = exportImage;
        }}
        onNodesChange={setNodes}
        onEdgesChange={setEdges}
        onStagesChange={handleStagesChange}
        onGraphChange={handleGraphChange}
        onSelectElement={handleSelectElement}
      />
      <Button
        className="flow-canvas-instances-button"
        color="purple"
        variant="outlined"
        icon={<ListTree size={14} />}
        onClick={handleOpenFlowInstances}
      >
        {workflowText('flowEditor.FlowEditor.workflowInstances')}
      </Button>
    </div>
  );
}
