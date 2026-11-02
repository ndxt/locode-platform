import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import type { WorkflowLayoutOptions, WorkflowLayoutResult } from '@shenbi/workflow-layout';
import {
  changeFlowLayoutProtection,
  getFlowLayoutScope,
  markFlowPositionsManual,
  preserveFlowLayoutProtection,
  type FlowProtectionAction,
} from '../flow-layout-protection';
import { FlowLayoutPanel } from './FlowLayoutPanel';
import { getFlowGraphSignature } from '../flow-layout-snapshot';
import { getFlowVisualBounds } from '../flow-visual-bounds';
import {
  getFlowNodeMaxOutgoing,
  getWorkflowConnectionViolation,
  resolveFlowTopologyEdges,
} from '@shenbi/schema';
import { message } from 'antd';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getViewportForBounds,
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type EdgeChange,
  type NodeChange,
  type ReactFlowInstance,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { CanvasToolRail, CanvasZoomHud, type CanvasToolMode } from '@shenbi/editor-ui';
import type { CanvasRendererHostRuntime } from '@shenbi/editor-plugin-api';
import { Focus, WandSparkles } from 'lucide-react';
import {
  DEFAULT_FLOW_EDGE_PROPERTIES,
  createFlowCanvasGroupNode,
  createFlowCanvasNode,
  flowDocumentToGraph,
  flowGraphToDocument,
} from '../flow-document';
import { requestFlowLayout } from '../flow-layout-client';
import { getFlowEdgeLayout, updateFlowEdgeAnchors } from '../flow-edge-layout';
import {
  applyFlowNodePortToEdges,
  buildFlowNodePortRenderState,
  getDefaultFlowNodePortPosition,
  getFlowNodeFallbackSize,
  mergeFlowNodePort,
} from '../flow-node-ports';
import { buildFlowMinimapModel } from './flow-minimap';
import {
  buildFlowPaletteAssets,
  hasFlowNodeDragPayload,
  readFlowNodeDragPayload,
} from '../palette';
import {
  buildFlowBranchEdgeDefaults,
  buildFlowBranchRouteHandleId,
  buildFlowBranchRouteHandleIds,
} from '../flow-branch-routes';
import {
  buildApproveEdgeDefaults,
  buildApproveMacroGraph,
  getApproveResultSource,
} from '../flow-approve-macro';
import { FLOW_GROUP_ENTRY_HANDLE_ID, buildFlowGroupExitHandleId } from '../flow-groups';
import {
  areFlowSelectionsEqual,
  deleteFlowSelectedNodes,
  getConnectedFlowEdgeIds,
  getFlowSelectedNodeIds,
  normalizeFlowSelectedNodeIds,
} from '../flow-selection';
import {
  applyFlowDesignLayout,
  clearFlowStageCodeFromNodes,
  getFlowStageCode,
  getFlowStageLayoutDirection,
  moveFlowNodesWithStageLayout,
  normalizeFlowStageLayouts,
} from '../flow-stage-layout';
import { exportFlowCanvasImage } from '../flow-export';
import type {
  FlowCanvasCallbacks,
  FlowCanvasEdge,
  FlowCanvasNode,
  FlowCanvasProps,
  FlowDesignNodeType,
  FlowDocumentGroup,
  FlowDocumentSchema,
  FlowGraphState,
  FlowEdgeAddNodePayload,
  FlowEdgeWaypoint,
  FlowEdgeContextMenuState,
  FlowEdgeMenuAction,
  FlowNodeContextMenuState,
  FlowNodeMenuAction,
  FlowNodeSelectorState,
  FlowNodeType,
  FlowNodePortChangePayload,
  FlowPaletteItemType,
  FlowSelection,
  FlowStage,
  FlowViewport,
} from '../types';
import { FlowCanvasProvider } from './FlowCanvasContext';
import { FlowEdge } from './FlowEdge';
import { FlowEdgeContextMenu } from './FlowEdgeContextMenu';
import { FlowGroupBackgroundLayer } from './FlowGroupBackgroundLayer';
import { FlowGroupNodeView } from './FlowGroupNode';
import { FlowNodeContextMenu } from './FlowNodeContextMenu';
import { FlowNodeView } from './FlowNode';
import { FlowNodeSelectorPanel } from './FlowNodeSelectorPanel';
import { FlowStageLaneLayer } from './FlowStageLaneLayer';

function getKeyboardKey(event: KeyboardEvent): string {
  return typeof event.key === 'string' ? event.key.toLowerCase() : '';
}

function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable) {
    return true;
  }
  const tagName = target.tagName.toLowerCase();
  return tagName === 'input' || tagName === 'textarea' || tagName === 'select';
}

const FLOW_NODE_TYPES = {
  flowNode: FlowNodeView,
  flowGroup: FlowGroupNodeView,
};

const FLOW_EDGE_TYPES = {
  flowEdge: FlowEdge,
};

const DEFAULT_EDGE_OPTIONS = {
  type: 'flowEdge',
  markerEnd: {
    type: MarkerType.ArrowClosed,
    width: 18,
    height: 18,
    color: 'var(--color-text-secondary, #64748b)',
  },
  style: {
    strokeWidth: 2.25,
  },
};

const SHORT_ID_SPACE = 36 ** 6;
const FLOW_GROUP_WIDTH = 360;
const FLOW_GROUP_HEIGHT = 220;
const FLOW_STAGE_WIDTH = 280;
const FLOW_STAGE_HEIGHT = 260;
const FLOW_INSERT_PANEL_WIDTH = 360;
const FLOW_INSERT_PANEL_HEIGHT = 440;
const FLOW_CONTEXT_MENU_WIDTH = 250;
const FLOW_CONTEXT_MENU_HEIGHT = 188;
const FIT_VIEW_MAX_ZOOM = 1;

const REAL_FLOW_NODE_TYPES = new Set<FlowNodeType>([
  'start',
  'commonly',
  'auto',
  'child',
  'synchro',
  'end',
  'branch',
  'parallel',
  'instance',
  'converge',
  'youli',
]);

function isRealFlowNodeType(type: unknown): type is FlowNodeType {
  return typeof type === 'string' && REAL_FLOW_NODE_TYPES.has(type as FlowNodeType);
}

function isDesignNodeType(type: unknown): type is FlowDesignNodeType {
  return type === 'group' || type === 'stage';
}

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

function getPersistentNodeChanges(changes: readonly NodeChange<FlowCanvasNode>[]) {
  return changes.filter((change) => change.type !== 'select' && change.type !== 'dimensions');
}

function getPersistentEdgeChanges(changes: readonly EdgeChange<FlowCanvasEdge>[]) {
  return changes.filter((change) => change.type !== 'select');
}

function isOnlyPositionChanges(changes: readonly NodeChange<FlowCanvasNode>[]) {
  const persistentChanges = getPersistentNodeChanges(changes);
  return (
    persistentChanges.length > 0 && persistentChanges.every((change) => change.type === 'position')
  );
}

export function canConnect(
  connection: {
    source?: string | null;
    target?: string | null;
    sourceHandle?: string | null;
  },
  nodes: FlowCanvasNode[],
  edges: FlowCanvasEdge[],
) {
  if (!connection.source || !connection.target || connection.source === connection.target) {
    return false;
  }
  const resolved = resolveFlowTopologyEdges({
    groups: nodes
      .filter((node) => node.data.nodeType === 'group')
      .map((node) => ({ ...node.data.properties, id: node.id })),
    edges: [...edges, connection].map((edge) => ({
      startNodeId: edge.source,
      endNodeId: edge.target,
      sourceHandle: edge.sourceHandle,
    })),
  });
  const candidate = resolved.pop()!;
  const sourceNode = nodes.find((node) => node.id === candidate.startNodeId);
  const targetNode = nodes.find((node) => node.id === candidate.endNodeId);
  if (!sourceNode || !targetNode || sourceNode.id === targetNode.id) {
    return false;
  }
  if (
    getWorkflowConnectionViolation(
      sourceNode.data.nodeType,
      'outgoing',
      resolved.filter((edge) => edge.startNodeId === sourceNode.id).length + 1,
    ) ||
    getWorkflowConnectionViolation(
      targetNode.data.nodeType,
      'incoming',
      resolved.filter((edge) => edge.endNodeId === targetNode.id).length + 1,
    )
  )
    return false;
  return !resolved.some(
    (edge) => edge.startNodeId === sourceNode.id && edge.endNodeId === targetNode.id,
  );
}

function getFlowNodeDisplayName(nodeId: string, nodes: FlowCanvasNode[]): string {
  const node = nodes.find((candidate) => candidate.id === nodeId);
  if (!node) {
    return nodeId;
  }
  const label = typeof node.data.label === 'string' ? node.data.label.trim() : '';
  return label || nodeId;
}

function formatFlowEdgeAbout(edge: FlowCanvasEdge, nodes: FlowCanvasNode[]): string {
  const sourceName = getFlowNodeDisplayName(edge.source, nodes);
  const targetName = getFlowNodeDisplayName(edge.target, nodes);
  return `${sourceName}（${edge.source}）→ ${targetName}（${edge.target}）`;
}

function collectDownstreamNodeIds(startNodeId: string, edges: FlowCanvasEdge[]): Set<string> {
  const visited = new Set<string>();
  const queue = [startNodeId];
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || visited.has(current)) {
      continue;
    }
    visited.add(current);
    for (const edge of edges) {
      if (edge.source === current && edge.target && !visited.has(edge.target)) {
        queue.push(edge.target);
      }
    }
  }
  return visited;
}

function hasStartNode(nodes: FlowCanvasNode[], excludeNodeId?: string | undefined): boolean {
  return nodes.some((node) => node.id !== excludeNodeId && node.data.nodeType === 'start');
}

function canCreateNodeType(
  type: FlowPaletteItemType,
  nodes: FlowCanvasNode[],
  replaceNodeId?: string | undefined,
): boolean {
  if (isDesignNodeType(type) || type === 'approveMacro') {
    return true;
  }
  return type !== 'start' || !hasStartNode(nodes, replaceNodeId);
}

function createDefaultFlowGroup(id: string, position: { x: number; y: number }): FlowDocumentGroup {
  return {
    id,
    layout: { version: 1, mode: 'manual' },
    name: '分组',
    description: '',
    x: Math.round(position.x),
    y: Math.round(position.y),
    width: FLOW_GROUP_WIDTH,
    height: FLOW_GROUP_HEIGHT,
    entryNodeId: '',
    exits: [{ id: 'exit-1', name: '出口 1', nodeId: '' }],
  };
}

function createDefaultFlowStage(
  stageCode: string,
  position: { x: number; y: number },
  order: number,
): FlowStage {
  return {
    stageCode,
    layout: { version: 1, mode: 'manual' },
    stageName: '阶段',
    stageDesc: '',
    stageColor: '#2563eb',
    laneX: Math.round(position.x),
    laneWidth: FLOW_STAGE_WIDTH,
    laneY: Math.round(position.y),
    laneHeight: FLOW_STAGE_HEIGHT,
    laneOrder: order,
    stageOrder: order,
    timeLimit: '',
    expireOpt: 'O',
    expireCallApi: '',
    warningParam: '',
  };
}

function createUniqueStageCode(stages: FlowStage[]): string {
  const existingStageCodes = new Set(stages.map(getFlowStageCode).filter(Boolean));
  for (let index = 0; index < 100; index += 1) {
    const suffix = Math.floor(Math.random() * SHORT_ID_SPACE)
      .toString(36)
      .padStart(6, '0');
    const stageCode = `stage_${suffix}`;
    if (!existingStageCodes.has(stageCode)) {
      return stageCode;
    }
  }
  return `stage_${Date.now().toString(36)}`;
}

function clampSelectorPanelPosition(position: { x: number; y: number }): { x: number; y: number } {
  const margin = 12;
  const maxX =
    typeof window === 'undefined'
      ? position.x + 24
      : Math.max(margin, window.innerWidth - FLOW_INSERT_PANEL_WIDTH - margin);
  const maxY =
    typeof window === 'undefined'
      ? position.y - 180
      : Math.max(margin, window.innerHeight - FLOW_INSERT_PANEL_HEIGHT - margin);
  return {
    x: Math.max(margin, Math.min(position.x + 24, maxX)),
    y: Math.max(margin, Math.min(position.y - 180, maxY)),
  };
}

function clampContextMenuPosition(position: { x: number; y: number }): { x: number; y: number } {
  const margin = 8;
  const maxX =
    typeof window === 'undefined'
      ? position.x
      : Math.max(margin, window.innerWidth - FLOW_CONTEXT_MENU_WIDTH - margin);
  const maxY =
    typeof window === 'undefined'
      ? position.y
      : Math.max(margin, window.innerHeight - FLOW_CONTEXT_MENU_HEIGHT - margin);
  return {
    x: Math.max(margin, Math.min(position.x, maxX)),
    y: Math.max(margin, Math.min(position.y, maxY)),
  };
}

function cloneProperties(properties: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(JSON.stringify(properties)) as Record<string, unknown>;
}

function createFlowEdge(args: {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null | undefined;
  targetHandle?: string | null | undefined;
  properties?: Record<string, unknown> | undefined;
}): FlowCanvasEdge {
  return {
    id: args.id,
    type: 'flowEdge',
    source: args.source,
    target: args.target,
    ...(args.sourceHandle ? { sourceHandle: args.sourceHandle } : {}),
    ...(args.targetHandle ? { targetHandle: args.targetHandle } : {}),
    label:
      typeof args.properties?.transName === 'string' && args.properties.transName.trim()
        ? args.properties.transName.trim()
        : undefined,
    markerEnd: {
      type: MarkerType.ArrowClosed,
    },
    data: {
      properties: {
        ...DEFAULT_FLOW_EDGE_PROPERTIES,
        ...(args.properties ?? {}),
      },
    },
  };
}

function attachFlowBranchSourceHandles(
  nodes: FlowCanvasNode[],
  edges: FlowCanvasEdge[],
): FlowCanvasNode[] {
  const outgoingEdgesByNodeId = new Map<string, FlowCanvasEdge[]>();
  for (const edge of edges) {
    const list = outgoingEdgesByNodeId.get(edge.source) ?? [];
    list.push(edge);
    outgoingEdgesByNodeId.set(edge.source, list);
  }
  return nodes.map((node) => {
    if (node.data.nodeType !== 'branch') {
      return node;
    }
    return {
      ...node,
      data: {
        ...node.data,
        sourceHandleIds: buildFlowBranchRouteHandleIds(outgoingEdgesByNodeId.get(node.id) ?? []),
      },
    };
  });
}

function FlowCanvasInner({
  fileId,
  documentSnapshot,
  layoutDirectionRequest,
  nodes,
  edges,
  stages,
  stageLayoutDirection,
  readOnly: suppliedReadOnly,
  focusNodeRequest,
  selectedElement,
  initialViewport,
  fitOnInit = false,
  activeCanvasTool: externalActiveTool,
  onActiveCanvasToolChange,
  onCanvasRuntimeReady,
  onCanvasExportReady,
  onNodesChange,
  onEdgesChange,
  onStagesChange,
  onGraphChange,
  onSelectElement,
}: FlowCanvasProps) {
  const locale = useCurrentLocale();
  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false);
  const [resetManualRoutes, setResetManualRoutes] = useState(false);
  const [showLayoutCandidate, setShowLayoutCandidate] = useState(true);
  const [layoutPreview, setLayoutPreview] = useState<{
    result: WorkflowLayoutResult<FlowDocumentSchema>;
    graph: FlowGraphState;
    signature: string;
    snapshot: FlowDocumentSchema | undefined;
  } | null>(null);
  const readOnly = suppliedReadOnly || Boolean(layoutPreview);
  const snapshotRef = useRef(documentSnapshot);
  snapshotRef.current = documentSnapshot;
  const wrapperRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<ReactFlowInstance<FlowCanvasNode, FlowCanvasEdge> | null>(null);
  const [instanceReady, setInstanceReady] = useState(false);
  const initiallyFittedRef = useRef(false);
  const nodesRef = useRef(nodes);
  const onGraphChangeRef = useRef(onGraphChange);
  onGraphChangeRef.current = onGraphChange;
  const edgesRef = useRef(edges);
  const stagesRef = useRef(stages);
  const pendingPositionGraphRef = useRef<{
    nodes: FlowCanvasNode[];
    edges: FlowCanvasEdge[];
    movedNodeIds: string[];
  } | null>(null);
  const stageTransitionTimerRef = useRef<number | undefined>(undefined);
  /** RF 回传的节点测量尺寸；回填到渲染节点上，避免每帧重建时节点被判为未初始化而整屏闪烁 */
  const measuredByNodeIdRef = useRef(new Map<string, { width: number; height: number }>());
  const [localActiveTool, setLocalActiveTool] = useState<CanvasToolMode>('select');
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const [isViewportPanning, setIsViewportPanning] = useState(false);
  const [zoom, setZoom] = useState(initialViewport ? initialViewport.zoom : 1);
  const [viewport, setViewport] = useState<FlowViewport>(
    initialViewport ? { ...initialViewport } : { x: 0, y: 0, zoom: 1 },
  );
  const [viewportSize, setViewportSize] = useState({ width: 1, height: 1 });
  const [showZoomMenu, setShowZoomMenu] = useState(false);
  const [selectorPanel, setSelectorPanel] = useState<FlowNodeSelectorState | null>(null);
  const [contextMenu, setContextMenu] = useState<FlowNodeContextMenuState | null>(null);
  const [edgeContextMenu, setEdgeContextMenu] = useState<FlowEdgeContextMenuState | null>(null);
  const [stagePreviewStages, setStagePreviewStages] = useState<FlowStage[] | null>(null);
  const [stageTransitionNodeIds, setStageTransitionNodeIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [isAutoLayouting, setIsAutoLayouting] = useState(false);
  const layoutAbortRef = useRef<AbortController | null>(null);
  const displayRouteAbortRef = useRef<AbortController | null>(null);
  const graphRevisionRef = useRef(0);
  const [portPreview, setPortPreview] = useState<FlowNodePortChangePayload | null>(null);
  const zoomMenuRef = useRef<HTMLDivElement>(null);
  const activeTool = externalActiveTool ?? localActiveTool;
  const minZoom = fitOnInit ? 0.01 : 0.2;
  const setActiveTool = onActiveCanvasToolChange ?? setLocalActiveTool;
  const effectivePan = isSpacePressed || activeTool === 'pan';
  const stageDirection = getFlowStageLayoutDirection(stageLayoutDirection);
  const previewGraph = layoutPreview && showLayoutCandidate ? layoutPreview.graph : undefined;
  const displayDirection = previewGraph
    ? (layoutPreview!.result.document.layout?.direction ?? stageDirection)
    : stageDirection;
  const visualNodes = previewGraph?.nodes ?? nodes;
  const visualEdges = previewGraph?.edges ?? edges;
  const displayStages = previewGraph?.stages ?? stagePreviewStages ?? stages;
  useEffect(() => {
    layoutAbortRef.current?.abort();
    pendingPositionGraphRef.current = null;
    setLayoutPreview(null);
  }, [documentSnapshot, stageDirection]);
  useEffect(() => {
    if (
      layoutPreview &&
      (layoutPreview.snapshot !== documentSnapshot ||
        layoutPreview.signature !== getFlowGraphSignature(nodes, edges, stages))
    )
      setLayoutPreview(null);
  }, [documentSnapshot, edges, layoutPreview, nodes, stages]);
  const flowAssetGroups = useMemo(() => buildFlowPaletteAssets(), [locale]);

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  useEffect(() => {
    edgesRef.current = edges;
  }, [edges]);

  useEffect(() => {
    stagesRef.current = stages;
  }, [stages]);

  useEffect(() => {
    const element = wrapperRef.current;
    if (!element) {
      return undefined;
    }
    const updateViewportSize = () => {
      setViewportSize({
        width: element.clientWidth || 1,
        height: element.clientHeight || 1,
      });
    };
    updateViewportSize();
    const observer = new ResizeObserver(updateViewportSize);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const minimapModel = useMemo(
    () =>
      buildFlowMinimapModel({
        nodes: visualNodes,
        edges: visualEdges,
        viewport,
        viewportWidth: viewportSize.width,
        viewportHeight: viewportSize.height,
      }),
    [visualNodes, visualEdges, viewport, viewportSize.height, viewportSize.width],
  );

  const emitGraphChange = useCallback(
    (nextNodes: FlowCanvasNode[], nextEdges: FlowCanvasEdge[]) => {
      graphRevisionRef.current += 1;
      layoutAbortRef.current?.abort();
      const anchored = updateFlowEdgeAnchors(nextEdges, nextNodes, stageDirection);
      edgesRef.current = anchored;
      onEdgesChange(anchored);
      onGraphChange(nextNodes, anchored);
    },
    [onGraphChange, onEdgesChange, stageDirection],
  );

  const markStageTransitions = useCallback(
    (previousNodes: FlowCanvasNode[], nextNodes: FlowCanvasNode[]) => {
      const previousById = new Map(previousNodes.map((node) => [node.id, node]));
      const transitionIds = nextNodes
        .filter((node) => {
          if (!isRealFlowNodeType(node.data.nodeType)) {
            return false;
          }
          const previousNode = previousById.get(node.id);
          return (
            Boolean(previousNode) &&
            (previousNode?.position.x !== node.position.x ||
              previousNode?.position.y !== node.position.y ||
              previousNode?.data.properties.stageCode !== node.data.properties.stageCode)
          );
        })
        .map((node) => node.id);
      if (transitionIds.length === 0) {
        return;
      }
      if (stageTransitionTimerRef.current) {
        window.clearTimeout(stageTransitionTimerRef.current);
      }
      setStageTransitionNodeIds(new Set(transitionIds));
      stageTransitionTimerRef.current = window.setTimeout(() => {
        setStageTransitionNodeIds(new Set());
        stageTransitionTimerRef.current = undefined;
      }, 220);
    },
    [],
  );

  const flushPendingPositionGraph = useCallback(() => {
    const pending = pendingPositionGraphRef.current;
    if (!pending) {
      return;
    }
    pendingPositionGraphRef.current = null;
    emitGraphChange(pending.nodes, pending.edges);
  }, [emitGraphChange]);

  const commitRoutedGraph = useCallback(
    async (
      nextNodes: FlowCanvasNode[],
      nextEdges: FlowCanvasEdge[],
      nextStages: FlowStage[] = stagesRef.current,
    ) => {
      layoutAbortRef.current?.abort();
      displayRouteAbortRef.current?.abort();
      const controller = new AbortController();
      layoutAbortRef.current = controller;
      const revision = ++graphRevisionRef.current;
      const signature = getFlowGraphSignature(
        nodesRef.current,
        edgesRef.current,
        stagesRef.current,
      );
      const anchored = updateFlowEdgeAnchors(nextEdges, nextNodes, stageDirection);
      const document = flowGraphToDocument({
        id: 'canvas',
        name: '',
        attrs: { layoutDirection: stageDirection },
        nodes: nextNodes,
        edges: anchored,
        stages: nextStages,
      });
      let finalNodes = nextNodes;
      let finalEdges = anchored;
      try {
        const result = await requestFlowLayout(document, {
          signal: controller.signal,
          routeOnly: true,
        });
        if (
          controller.signal.aborted ||
          revision !== graphRevisionRef.current ||
          signature !== getFlowGraphSignature(nodesRef.current, edgesRef.current, stagesRef.current)
        )
          return;
        const graph = flowDocumentToGraph(result.document);
        finalNodes = graph.nodes;
        finalEdges = graph.edges;
      } catch (error) {
        if (controller.signal.aborted) return;
        void message.warning(
          error instanceof Error
            ? error.message
            : workflowText('flowCanvas.commitRoutedGraph.edgeReroutingFailedTheDragResultHasBeen'),
        );
      }
      if (
        controller.signal.aborted ||
        revision !== graphRevisionRef.current ||
        signature !== getFlowGraphSignature(nodesRef.current, edgesRef.current, stagesRef.current)
      )
        return;
      layoutAbortRef.current = null;
      nodesRef.current = finalNodes;
      edgesRef.current = finalEdges;
      stagesRef.current = nextStages;
      onNodesChange(finalNodes);
      onEdgesChange(finalEdges);
      onGraphChangeRef.current(finalNodes, finalEdges, nextStages);
    },
    [onEdgesChange, onGraphChange, onNodesChange, stageDirection],
  );

  const commitNodeLayoutInteractions = useCallback(() => {
    const pending = pendingPositionGraphRef.current;
    const previousNodes = nodesRef.current;
    const layout = applyFlowDesignLayout(previousNodes, stagesRef.current, stageDirection, {
      movedNodeIds: pending?.movedNodeIds,
    });
    const nextNodes = layout.nodes;
    const nextStages = layout.stages;
    nodesRef.current = nextNodes;
    onNodesChange(nextNodes);
    pendingPositionGraphRef.current = null;
    markStageTransitions(previousNodes, nextNodes);
    void commitRoutedGraph(nextNodes, edgesRef.current, nextStages);
  }, [commitRoutedGraph, markStageTransitions, onNodesChange, stageDirection]);

  const handleNodesChange = useCallback(
    (changes: NodeChange<FlowCanvasNode>[]) => {
      for (const change of changes) {
        if (change.type === 'dimensions' && change.dimensions) {
          measuredByNodeIdRef.current.set(change.id, {
            width: change.dimensions.width,
            height: change.dimensions.height,
          });
        }
      }
      if (readOnly) {
        return;
      }
      const filteredChanges = changes.filter((change) => {
        return (
          change.type !== 'remove' ||
          Boolean(nodesRef.current.find((item) => item.id === change.id))
        );
      });
      const selectionChanges = filteredChanges.filter(
        (
          change,
        ): change is NodeChange<FlowCanvasNode> & {
          type: 'select';
          id: string;
          selected: boolean;
        } => change.type === 'select',
      );
      if (selectionChanges.length > 0) {
        const hasSelectedNodeChange = selectionChanges.some((change) => change.selected);
        if (hasSelectedNodeChange) {
          const selectedIds = new Set(getFlowSelectedNodeIds(selectedElement, nodesRef.current));
          for (const change of selectionChanges) {
            if (change.selected) {
              selectedIds.add(change.id);
            } else {
              selectedIds.delete(change.id);
            }
          }
          const nextNodeIds = normalizeFlowSelectedNodeIds(nodesRef.current, [...selectedIds]);
          let nextSelection: FlowSelection =
            nextNodeIds.length === 1
              ? { kind: 'node', id: nextNodeIds[0]! }
              : nextNodeIds.length > 1
                ? { kind: 'nodes', ids: nextNodeIds }
                : { kind: 'document' };
          if (nextSelection.kind === 'document' && selectedElement.kind === 'edge') {
            nextSelection = selectedElement;
          }
          if (!areFlowSelectionsEqual(selectedElement, nextSelection)) {
            onSelectElement(nextSelection);
          }
        }
      }
      const persistentChanges = getPersistentNodeChanges(filteredChanges);
      if (persistentChanges.length === 0) {
        return;
      }
      const previousNodes = nodesRef.current;
      const positionChangeIds = new Set(
        persistentChanges
          .filter(
            (change): change is NodeChange<FlowCanvasNode> & { type: 'position'; id: string } =>
              change.type === 'position',
          )
          .map((change) => change.id),
      );
      const movedNodeIds = new Set(positionChangeIds);
      const removedNodeIds = new Set(
        persistentChanges
          .filter(
            (change): change is NodeChange<FlowCanvasNode> & { type: 'remove'; id: string } =>
              change.type === 'remove',
          )
          .map((change) => change.id),
      );
      const removedGroupIds = new Set(
        previousNodes
          .filter((node) => removedNodeIds.has(node.id) && node.data.nodeType === 'group')
          .map((node) => node.id),
      );
      let nextNodes = applyNodeChanges(persistentChanges, previousNodes);
      if (positionChangeIds.size > 0) {
        const selectedIds = getFlowSelectedNodeIds(selectedElement, previousNodes);
        const selectedIdSet = new Set(selectedIds);
        const anchorNodeId =
          [...positionChangeIds].find((nodeId) => selectedIdSet.has(nodeId)) ??
          [...positionChangeIds][0];
        const previousAnchorNode = previousNodes.find((node) => node.id === anchorNodeId);
        const nextAnchorNode = nextNodes.find((node) => node.id === anchorNodeId);
        if (previousAnchorNode && nextAnchorNode && selectedIdSet.size > 1) {
          const deltaX = nextAnchorNode.position.x - previousAnchorNode.position.x;
          const deltaY = nextAnchorNode.position.y - previousAnchorNode.position.y;
          if (deltaX !== 0 || deltaY !== 0) {
            nextNodes = nextNodes.map((node) => {
              if (!selectedIdSet.has(node.id) || positionChangeIds.has(node.id)) {
                return node;
              }
              movedNodeIds.add(node.id);
              return {
                ...node,
                position: {
                  x: node.position.x + deltaX,
                  y: node.position.y + deltaY,
                },
              };
            });
          }
        }
      }
      if (removedGroupIds.size > 0) {
        nextNodes = nextNodes.map((node) => {
          if (!isRealFlowNodeType(node.data.nodeType)) {
            return node;
          }
          const nextProperties = { ...node.data.properties };
          if (removedGroupIds.has(String(nextProperties.groupId ?? ''))) {
            nextProperties.groupId = '';
          }
          return {
            ...node,
            data: {
              ...node.data,
              properties: nextProperties,
            },
          };
        });
      }
      for (const change of persistentChanges) {
        if (change.type !== 'position') {
          continue;
        }
        const previousNode = previousNodes.find((node) => node.id === change.id);
        const nextNode = nextNodes.find((node) => node.id === change.id);
        if (!previousNode || !nextNode || previousNode.data.nodeType !== 'group') {
          continue;
        }
        const deltaX = nextNode.position.x - previousNode.position.x;
        const deltaY = nextNode.position.y - previousNode.position.y;
        if (deltaX === 0 && deltaY === 0) {
          continue;
        }
        nextNodes = nextNodes.map((node) => {
          if (
            node.id === nextNode.id ||
            movedNodeIds.has(node.id) ||
            node.data.nodeType === 'group' ||
            node.data.properties.groupId !== nextNode.id
          ) {
            return node;
          }
          return {
            ...node,
            position: {
              x: node.position.x + deltaX,
              y: node.position.y + deltaY,
            },
          };
        });
      }
      nextNodes = markFlowPositionsManual(
        nextNodes,
        new Set(
          nextNodes
            .filter((node) => {
              const old = previousNodes.find((item) => item.id === node.id);
              return (
                old && (old.position.x !== node.position.x || old.position.y !== node.position.y)
              );
            })
            .map((node) => node.id),
        ),
      );
      graphRevisionRef.current += 1;
      layoutAbortRef.current?.abort();
      nodesRef.current = nextNodes;
      onNodesChange(nextNodes);
      const movedEdges = updateFlowEdgeAnchors(edgesRef.current, nextNodes, stageDirection);
      edgesRef.current = movedEdges;
      onEdgesChange(movedEdges);

      if (isOnlyPositionChanges(persistentChanges)) {
        pendingPositionGraphRef.current = {
          nodes: nextNodes,
          edges: edgesRef.current,
          movedNodeIds: [...movedNodeIds],
        };
        return;
      }
      emitGraphChange(nextNodes, edgesRef.current);
    },
    [
      emitGraphChange,
      onNodesChange,
      onEdgesChange,
      onSelectElement,
      readOnly,
      selectedElement,
      stageDirection,
    ],
  );

  const handleEdgesChange = useCallback(
    (changes: EdgeChange<FlowCanvasEdge>[]) => {
      if (readOnly) {
        return;
      }
      const selectionChanges = changes.filter(
        (
          change,
        ): change is EdgeChange<FlowCanvasEdge> & {
          type: 'select';
          id: string;
          selected: boolean;
        } => change.type === 'select',
      );
      if (selectionChanges.length > 0) {
        const hasSelectedEdgeChange = selectionChanges.some((change) => change.selected);
        if (hasSelectedEdgeChange) {
          const selectedEdgeIds = new Set<string>(
            selectedElement.kind === 'edge' ? [selectedElement.id] : [],
          );
          for (const change of selectionChanges) {
            if (change.selected) {
              selectedEdgeIds.add(change.id);
            } else {
              selectedEdgeIds.delete(change.id);
            }
          }
          const [selectedEdgeId] = selectedEdgeIds;
          const nextSelection: FlowSelection =
            selectedEdgeIds.size === 1 && selectedEdgeId
              ? { kind: 'edge', id: selectedEdgeId }
              : selectedElement.kind === 'edge'
                ? { kind: 'document' }
                : selectedElement;
          if (!areFlowSelectionsEqual(selectedElement, nextSelection)) {
            onSelectElement(nextSelection);
          }
        }
      }
      const persistentChanges = getPersistentEdgeChanges(changes);
      if (persistentChanges.length === 0) {
        return;
      }
      const nextEdges = applyEdgeChanges(persistentChanges, edgesRef.current);
      edgesRef.current = nextEdges;
      onEdgesChange(nextEdges);
      emitGraphChange(nodesRef.current, nextEdges);
    },
    [emitGraphChange, onEdgesChange, onSelectElement, readOnly, selectedElement],
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (readOnly || !canConnect(connection, nodesRef.current, edgesRef.current)) {
        return;
      }
      const edgeIds = new Set(edgesRef.current.map((edge) => edge.id));
      const edgeId = createShortId(edgeIds, 'edge');
      const sourceNode = nodesRef.current.find((node) => node.id === connection.source);
      const targetNode = nodesRef.current.find((node) => node.id === connection.target);
      const sourceEdges = edgesRef.current.filter((edge) => edge.source === connection.source);
      const approveSource = getApproveResultSource(sourceNode, nodesRef.current, edgesRef.current);
      const nextEdges = addEdge(
        createFlowEdge({
          id: edgeId,
          source: connection.source!,
          target: connection.target!,
          sourceHandle:
            sourceNode?.data.nodeType === 'branch'
              ? buildFlowBranchRouteHandleId(edgeId)
              : sourceNode?.data.nodeType === 'group'
                ? (connection.sourceHandle ?? buildFlowGroupExitHandleId('exit-1'))
                : connection.sourceHandle,
          targetHandle:
            targetNode?.data.nodeType === 'group'
              ? (connection.targetHandle ?? FLOW_GROUP_ENTRY_HANDLE_ID)
              : connection.targetHandle,
          properties: {
            ...buildFlowBranchEdgeDefaults(
              sourceNode?.data.nodeType === 'branch' ? 'branch' : undefined,
              sourceEdges,
            ),
            ...(approveSource
              ? buildApproveEdgeDefaults(
                  sourceEdges,
                  String(approveSource.data.properties.nodeCode ?? '').trim(),
                )
              : {}),
          },
        }),
        edgesRef.current,
      );
      edgesRef.current = nextEdges;
      onEdgesChange(nextEdges);
      emitGraphChange(nodesRef.current, nextEdges);
    },
    [emitGraphChange, onEdgesChange, readOnly],
  );

  const handleDrop = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      if (readOnly) {
        return;
      }
      const type = readFlowNodeDragPayload(event.dataTransfer);
      const instance = instanceRef.current;
      if (!type || !instance) {
        return;
      }
      if (!canCreateNodeType(type, nodesRef.current)) {
        return;
      }
      const position = instance.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });
      if (type === 'stage') {
        const nextStage = createDefaultFlowStage(
          createUniqueStageCode(stagesRef.current),
          position,
          stagesRef.current.length + 1,
        );
        const nextStages = normalizeFlowStageLayouts(
          [...stagesRef.current, nextStage],
          stageDirection,
        );
        stagesRef.current = nextStages;
        onStagesChange(nextStages);
        onSelectElement({ kind: 'stage', stageCode: nextStage.stageCode ?? '' });
        return;
      }
      const nodeIds = new Set(nodesRef.current.map((node) => node.id));
      // 审批环节宏（A3-1）：展开为 G(多实例 U)+C(带 approve) / 单 C 组合，
      // 缺省会签模式——审批方式/拒绝策略在生成的 C 节点属性面板调整
      if (type === 'approveMacro') {
        const macro = buildApproveMacroGraph({
          mode: 'S',
          position,
          existingIds: nodeIds,
          existingNodeCodes: new Set(
            nodesRef.current
              .map((node) => String(node.data.properties.nodeCode ?? '').trim())
              .filter((code) => code.length > 0),
          ),
        });
        const previousNodes = nodesRef.current;
        const layout = applyFlowDesignLayout(
          [
            ...previousNodes,
            ...markFlowPositionsManual(macro.nodes, new Set(macro.nodes.map((node) => node.id))),
          ],
          stagesRef.current,
          stageDirection,
          { movedNodeIds: macro.nodes.map((node) => node.id) },
        );
        nodesRef.current = layout.nodes;
        const nextEdges = [...edgesRef.current, ...macro.edges];
        edgesRef.current = nextEdges;
        onNodesChange(layout.nodes);
        onEdgesChange(nextEdges);
        onSelectElement({ kind: 'node', id: macro.approveNodeId });
        markStageTransitions(previousNodes, layout.nodes);
        if (layout.stages !== stagesRef.current) {
          stagesRef.current = layout.stages;
          onStagesChange(layout.stages, layout.nodes);
          return;
        }
        emitGraphChange(layout.nodes, nextEdges);
        return;
      }
      const nextNode =
        type === 'group'
          ? createFlowCanvasGroupNode(
              createDefaultFlowGroup(createShortId(nodeIds, 'group'), position),
            )
          : createFlowCanvasNode({
              id: createShortId(nodeIds, type),
              type,
              position,
              layout: { version: 1, mode: 'manual' },
            });
      const previousNodes = nodesRef.current;
      const layout = applyFlowDesignLayout(
        [...previousNodes, nextNode],
        stagesRef.current,
        stageDirection,
        { movedNodeIds: [nextNode.id] },
      );
      const nextNodes = layout.nodes;
      const nextStages = layout.stages;
      nodesRef.current = nextNodes;
      onNodesChange(nextNodes);
      onSelectElement({ kind: 'node', id: nextNode.id });
      markStageTransitions(previousNodes, nextNodes);
      if (nextStages !== stagesRef.current) {
        stagesRef.current = nextStages;
        onStagesChange(nextStages, nextNodes);
        return;
      }
      emitGraphChange(nextNodes, edgesRef.current);
    },
    [
      emitGraphChange,
      markStageTransitions,
      onNodesChange,
      onSelectElement,
      onStagesChange,
      readOnly,
      stageDirection,
    ],
  );

  const handleDragOver = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      if (readOnly || !hasFlowNodeDragPayload(event.dataTransfer)) {
        return;
      }
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    },
    [readOnly],
  );

  const handleAddNodeFromEdge = useCallback(
    (payload: FlowEdgeAddNodePayload) => {
      if (readOnly) {
        return;
      }
      const edge = edgesRef.current.find((item) => item.id === payload.edgeId);
      if (!edge || !edge.source || !edge.target) {
        return;
      }
      setContextMenu(null);
      setSelectorPanel({
        mode: 'edge',
        position: clampSelectorPanelPosition(payload.position),
        insertPosition: payload.position,
        edgeId: edge.id,
        sourceNodeId: edge.source,
        targetNodeId: edge.target,
      });
      onSelectElement({ kind: 'edge', id: edge.id });
    },
    [onSelectElement, readOnly],
  );

  const handleNodePortPreviewChange = useCallback(
    (payload: FlowNodePortChangePayload | null | undefined) => {
      setPortPreview(payload ?? null);
    },
    [],
  );

  const commitNodePortChange = useCallback(
    (payload: FlowNodePortChangePayload) => {
      if (readOnly) {
        return;
      }
      const nextNodes = mergeFlowNodePort(nodesRef.current, payload.nodeId, payload.port);
      const nextEdges = applyFlowNodePortToEdges(edgesRef.current, payload.nodeId, payload.port);
      nodesRef.current = nextNodes;
      edgesRef.current = nextEdges;
      setPortPreview(null);
      onNodesChange(nextNodes);
      onEdgesChange(nextEdges);
      void commitRoutedGraph(nextNodes, nextEdges);
    },
    [commitRoutedGraph, onEdgesChange, onNodesChange, readOnly],
  );

  const handleNodePortChange = useCallback(
    (payload: FlowNodePortChangePayload) => {
      commitNodePortChange(payload);
    },
    [commitNodePortChange],
  );

  const handleNodePortReset = useCallback(
    (payload: FlowNodePortChangePayload) => {
      commitNodePortChange({
        nodeId: payload.nodeId,
        port: {
          ...payload.port,
          ...getDefaultFlowNodePortPosition(payload.port.kind, stageDirection),
          mode: 'auto',
        },
      });
    },
    [commitNodePortChange, stageDirection],
  );

  const handleDeleteNodes = useCallback(
    (nodeIds: readonly string[]) => {
      if (readOnly) {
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
      onNodesChange(result.nodes);
      onEdgesChange(result.edges);
      onSelectElement({ kind: 'document' });
      emitGraphChange(result.nodes, result.edges);
    },
    [emitGraphChange, onEdgesChange, onNodesChange, onSelectElement, readOnly],
  );

  const handleDeleteNode = useCallback(
    (nodeId: string) => {
      handleDeleteNodes([nodeId]);
    },
    [handleDeleteNodes],
  );

  const handleDuplicateNode = useCallback(
    (nodeId: string) => {
      if (readOnly) {
        return;
      }
      const sourceNode = nodesRef.current.find((node) => node.id === nodeId);
      if (!sourceNode || !isRealFlowNodeType(sourceNode.data.nodeType)) {
        return;
      }
      if (!canCreateNodeType(sourceNode.data.nodeType, nodesRef.current)) {
        return;
      }
      const properties = cloneProperties(sourceNode.data.properties);
      const sourceName = properties.nodeName;
      if (typeof sourceName === 'string' && sourceName.trim()) {
        properties.nodeName = `${sourceName.trim()} 副本`;
        properties.label = properties.nodeName;
      }
      const nodeIds = new Set(nodesRef.current.map((node) => node.id));
      const nextNode = createFlowCanvasNode({
        id: createShortId(nodeIds, sourceNode.data.nodeType),
        type: sourceNode.data.nodeType,
        position: {
          x: sourceNode.position.x + 40,
          y: sourceNode.position.y + 60,
        },
        properties,
        layout: { version: 1, mode: 'manual' },
      });
      const previousNodes = nodesRef.current;
      const layout = applyFlowDesignLayout(
        [...previousNodes, nextNode],
        stagesRef.current,
        stageDirection,
        { movedNodeIds: [nextNode.id] },
      );
      const nextNodes = layout.nodes;
      const nextStages = layout.stages;
      nodesRef.current = nextNodes;
      onNodesChange(nextNodes);
      onSelectElement({ kind: 'node', id: nextNode.id });
      markStageTransitions(previousNodes, nextNodes);
      if (nextStages !== stagesRef.current) {
        stagesRef.current = nextStages;
        onStagesChange(nextStages, nextNodes);
        return;
      }
      emitGraphChange(nextNodes, edgesRef.current);
    },
    [
      emitGraphChange,
      markStageTransitions,
      onNodesChange,
      onSelectElement,
      onStagesChange,
      readOnly,
      stageDirection,
    ],
  );

  const handleReplaceNode = useCallback(
    (nodeId: string, type: FlowNodeType) => {
      if (readOnly) {
        return;
      }
      const sourceNode = nodesRef.current.find((node) => node.id === nodeId);
      if (
        !sourceNode ||
        !isRealFlowNodeType(sourceNode.data.nodeType) ||
        sourceNode.data.nodeType === 'start'
      ) {
        return;
      }
      if (!canCreateNodeType(type, nodesRef.current, nodeId)) {
        return;
      }
      const nextNode = createFlowCanvasNode({
        id: sourceNode.id,
        type,
        layout: sourceNode.data.layout ?? { version: 1, mode: 'manual' },
        // 路由圆与业务卡片尺寸不同，沿用旧左上角会让节点跳位：
        // 按各自中心点换算，保证替换后视觉位置不动。
        position: {
          x: Math.round(
            sourceNode.position.x +
              (getFlowNodeFallbackSize(sourceNode.data.nodeType).width -
                getFlowNodeFallbackSize(type).width) /
                2,
          ),
          y: Math.round(
            sourceNode.position.y +
              (getFlowNodeFallbackSize(sourceNode.data.nodeType).height -
                getFlowNodeFallbackSize(type).height) /
                2,
          ),
        },
      });
      const nextNodes = nodesRef.current.map((node) => (node.id === nodeId ? nextNode : node));
      nodesRef.current = nextNodes;
      onNodesChange(nextNodes);
      onSelectElement({ kind: 'node', id: nextNode.id });
      emitGraphChange(nextNodes, edgesRef.current);
    },
    [emitGraphChange, onNodesChange, onSelectElement, readOnly],
  );

  const handleSelectNodeFromPanel = useCallback(
    (type: FlowNodeType) => {
      const panel = selectorPanel;
      const instance = instanceRef.current;
      if (!panel || readOnly) {
        return;
      }
      if (panel.mode === 'replace') {
        handleReplaceNode(panel.nodeId, type);
        setSelectorPanel(null);
        return;
      }
      if (!instance) {
        return;
      }
      if (!canCreateNodeType(type, nodesRef.current)) {
        setSelectorPanel(null);
        return;
      }
      const originalEdge = edgesRef.current.find((edge) => edge.id === panel.edgeId);
      const sourceNode = nodesRef.current.find((node) => node.id === panel.sourceNodeId);
      const targetNode = nodesRef.current.find((node) => node.id === panel.targetNodeId);
      if (!originalEdge || !sourceNode || !targetNode) {
        setSelectorPanel(null);
        return;
      }

      const insertFlowPosition = instance.screenToFlowPosition(panel.insertPosition);
      const nodeIds = new Set(nodesRef.current.map((node) => node.id));
      // 按节点实际尺寸居中，避免路由圆沿用普通卡片尺寸产生偏移。
      const insertNodeSize = getFlowNodeFallbackSize(type);
      const newNode = createFlowCanvasNode({
        id: createShortId(nodeIds, type),
        type,
        layout: { version: 1, mode: 'manual' },
        position: {
          x: Math.round(insertFlowPosition.x - insertNodeSize.width / 2),
          y: Math.round(insertFlowPosition.y - insertNodeSize.height / 2),
        },
      });

      const shiftedNodes = new Map<string, FlowCanvasNode>();
      const targetBelowSource = targetNode.position.y >= sourceNode.position.y;
      if (targetBelowSource) {
        const minTargetY = newNode.position.y + insertNodeSize.height + 88;
        const shiftY = minTargetY - targetNode.position.y;
        if (shiftY > 0) {
          const downstreamIds = collectDownstreamNodeIds(targetNode.id, edgesRef.current);
          for (const node of nodesRef.current) {
            if (downstreamIds.has(node.id)) {
              shiftedNodes.set(node.id, {
                ...node,
                position: {
                  ...node.position,
                  y: node.position.y + shiftY,
                },
              });
            }
          }
        }
      }

      const edgeIds = new Set(edgesRef.current.map((edge) => edge.id));
      const firstEdgeId = createShortId(edgeIds, 'edge');
      edgeIds.add(firstEdgeId);
      const secondEdgeId = createShortId(edgeIds, 'edge');
      const firstEdge = createFlowEdge({
        id: firstEdgeId,
        source: originalEdge.source,
        target: newNode.id,
        sourceHandle:
          sourceNode.data.nodeType === 'branch'
            ? buildFlowBranchRouteHandleId(firstEdgeId)
            : originalEdge.sourceHandle,
        properties: originalEdge.data?.properties,
      });
      const secondEdge = createFlowEdge({
        id: secondEdgeId,
        source: newNode.id,
        target: originalEdge.target,
        sourceHandle: type === 'branch' ? buildFlowBranchRouteHandleId(secondEdgeId) : undefined,
        targetHandle: originalEdge.targetHandle,
      });
      // Splitting an expanded group edge keeps the original group contract on
      // the outer endpoints while the new node remains an ordinary endpoint.
      const groupEndpoints = originalEdge.data?.documentEndpoints;
      if (groupEndpoints?.sourceNodeId) {
        firstEdge.data = {
          ...firstEdge.data,
          properties: firstEdge.data?.properties ?? {},
          documentEndpoints: {
            sourceNodeId: groupEndpoints.sourceNodeId,
            sourceHandle: groupEndpoints.sourceHandle,
          },
        };
      }
      if (groupEndpoints?.targetNodeId) {
        secondEdge.data = {
          ...secondEdge.data,
          properties: secondEdge.data?.properties ?? {},
          documentEndpoints: {
            targetNodeId: groupEndpoints.targetNodeId,
            targetHandle: groupEndpoints.targetHandle,
          },
        };
      }

      const previousNodes = nodesRef.current;
      const layout = applyFlowDesignLayout(
        [
          ...preserveFlowLayoutProtection(
            previousNodes,
            previousNodes.map((node) => shiftedNodes.get(node.id) ?? node),
            stagesRef.current,
            stagesRef.current,
          ).nodes,
          newNode,
        ],
        stagesRef.current,
        stageDirection,
        { movedNodeIds: [newNode.id] },
      );
      const nextNodes = layout.nodes;
      const nextStages = layout.stages;
      const nextEdges = [
        ...edgesRef.current.filter((edge) => edge.id !== originalEdge.id),
        firstEdge,
        secondEdge,
      ];
      nodesRef.current = nextNodes;
      edgesRef.current = nextEdges;
      onNodesChange(nextNodes);
      onEdgesChange(nextEdges);
      onSelectElement({ kind: 'node', id: newNode.id });
      markStageTransitions(previousNodes, nextNodes);
      if (nextStages !== stagesRef.current) {
        stagesRef.current = nextStages;
        onStagesChange(nextStages, nextNodes);
        setSelectorPanel(null);
        return;
      }
      emitGraphChange(nextNodes, nextEdges);
      setSelectorPanel(null);
    },
    [
      emitGraphChange,
      handleReplaceNode,
      markStageTransitions,
      onEdgesChange,
      onNodesChange,
      onSelectElement,
      onStagesChange,
      readOnly,
      selectorPanel,
      stageDirection,
    ],
  );

  const handleProtectionChange = useCallback(
    (selection: FlowSelection, action: FlowProtectionAction) => {
      if (suppliedReadOnly) return;
      const next = changeFlowLayoutProtection(
        nodesRef.current,
        stagesRef.current,
        selection,
        action,
      );
      if (
        getFlowGraphSignature(next.nodes, edgesRef.current, next.stages) ===
        getFlowGraphSignature(nodesRef.current, edgesRef.current, stagesRef.current)
      )
        return;
      layoutAbortRef.current?.abort();
      setLayoutPreview(null);
      graphRevisionRef.current += 1;
      nodesRef.current = next.nodes;
      stagesRef.current = next.stages;
      onNodesChange(next.nodes);
      onGraphChangeRef.current(next.nodes, edgesRef.current, next.stages);
    },
    [onNodesChange, suppliedReadOnly],
  );

  const handleNodeMenuAction = useCallback(
    (nodeId: string, action: FlowNodeMenuAction) => {
      const node = nodesRef.current.find((item) => item.id === nodeId);
      if (!node) return;
      const ids = contextMenu?.selectedNodeIds?.length ? contextMenu.selectedNodeIds : [nodeId];
      const selection: FlowSelection =
        ids.length > 1 ? { kind: 'nodes', ids } : { kind: 'node', id: nodeId };
      if (action === 'fix' || action === 'unfix' || action === 'allow-auto') {
        handleProtectionChange(selection, action);
        return;
      }
      if (action === 'layout-selection') {
        onSelectElement(selection);
        setLayoutMenuOpen(true);
        return;
      }
      if (action !== 'delete' && !isRealFlowNodeType(node.data.nodeType)) return;
      switch (action) {
        case 'delete':
          if (
            contextMenu?.nodeId === nodeId &&
            contextMenu.selectedNodeIds &&
            contextMenu.selectedNodeIds.length > 1
          ) {
            handleDeleteNodes(contextMenu.selectedNodeIds);
          } else {
            handleDeleteNode(nodeId);
          }
          break;
        case 'duplicate':
          handleDuplicateNode(nodeId);
          break;
        case 'change': {
          // 面板锚在节点右侧，使用对应节点宽度。
          const { width: nodeWidth } = getFlowNodeFallbackSize(node.data.nodeType);
          const screenPosition = instanceRef.current?.flowToScreenPosition({
            x: node.position.x + nodeWidth + 24,
            y: node.position.y - 20,
          }) ?? { x: 400, y: 160 };
          setSelectorPanel({
            mode: 'replace',
            nodeId,
            position: clampSelectorPanelPosition(screenPosition),
          });
          onSelectElement({ kind: 'node', id: nodeId });
          break;
        }
      }
    },
    [
      contextMenu,
      handleDeleteNode,
      handleDeleteNodes,
      handleDuplicateNode,
      handleProtectionChange,
      onSelectElement,
    ],
  );

  const handleDeleteEdge = useCallback(
    (edgeId: string) => {
      if (readOnly) {
        return;
      }
      const nextEdges = edgesRef.current.filter((edge) => edge.id !== edgeId);
      edgesRef.current = nextEdges;
      onEdgesChange(nextEdges);
      onSelectElement({ kind: 'document' });
      emitGraphChange(nodesRef.current, nextEdges);
    },
    [emitGraphChange, onEdgesChange, onSelectElement, readOnly],
  );

  const handleEdgeMenuAction = useCallback(
    (edgeId: string, action: FlowEdgeMenuAction) => {
      if (action === 'delete') {
        handleDeleteEdge(edgeId);
      }
    },
    [handleDeleteEdge],
  );

  const handleEdgeRouteChange = useCallback(
    async (edgeId: string, points: FlowEdgeWaypoint[] | null) => {
      if (readOnly) return;
      const edge = edgesRef.current.find((item) => item.id === edgeId);
      if (!edge) return;
      let nextEdges: FlowCanvasEdge[];
      let nextNodes = nodesRef.current;
      if (points) {
        const previous = getFlowEdgeLayout(edge, nodesRef.current, stageDirection);
        if (!previous) return;
        const layout = { ...previous, mode: 'manual' as const, points, labelPoint: undefined };
        nextEdges = edgesRef.current.map((item) =>
          item.id === edgeId
            ? {
                ...item,
                data: {
                  ...item.data,
                  properties: item.data?.properties ?? {},
                  layout,
                  waypoints: points,
                  labelPoint: undefined,
                },
              }
            : item,
        );
      } else {
        const revision = graphRevisionRef.current;
        const signature = getFlowGraphSignature(
          nodesRef.current,
          edgesRef.current,
          stagesRef.current,
        );
        const document = flowGraphToDocument({
          id: 'canvas',
          name: '',
          attrs: { layoutDirection: stageDirection },
          nodes: nodesRef.current,
          edges: edgesRef.current,
          stages: stagesRef.current,
        });
        const reset = document.edges.find((item) => item.id === edgeId);
        if (reset) reset.layout = undefined;
        try {
          const result = await requestFlowLayout(document, { routeOnly: true });
          if (
            revision !== graphRevisionRef.current ||
            signature !==
              getFlowGraphSignature(nodesRef.current, edgesRef.current, stagesRef.current)
          )
            return;
          const routedGraph = flowDocumentToGraph(result.document);
          const routed = routedGraph.edges.find((item) => item.id === edgeId);
          if (!routed) return;
          nextNodes = nodesRef.current.map((node) => {
            const newPorts = routedGraph.nodes
              .find((item) => item.id === node.id)
              ?.data.ports?.filter(
                (port) => port.id === routed.sourceHandle || port.id === routed.targetHandle,
              );
            return newPorts?.length
              ? {
                  ...node,
                  data: {
                    ...node.data,
                    ports: [
                      ...(node.data.ports ?? []).filter(
                        (port) => !newPorts.some((item) => item.id === port.id),
                      ),
                      ...newPorts,
                    ],
                  },
                }
              : node;
          });
          nextEdges = edgesRef.current.map((item) => (item.id === edgeId ? routed : item));
        } catch (error) {
          void message.warning(
            error instanceof Error
              ? error.message
              : workflowText('flowCanvas.handleEdgeRouteChange.failedToRestoreAutomaticRouting'),
          );
          return;
        }
      }
      nodesRef.current = nextNodes;
      edgesRef.current = nextEdges;
      onNodesChange(nextNodes);
      onEdgesChange(nextEdges);
      emitGraphChange(nextNodes, nextEdges);
    },
    [emitGraphChange, onEdgesChange, onNodesChange, readOnly, stageDirection],
  );

  const canvasCallbacks = useMemo<FlowCanvasCallbacks>(
    () => ({
      fileId,
      onEdgeRouteChange: readOnly ? undefined : handleEdgeRouteChange,
      onAddNodeFromEdge: readOnly ? undefined : handleAddNodeFromEdge,
      onSelectNode: (nodeId: string) => {
        onSelectElement({ kind: 'node', id: nodeId });
      },
      onSelectEdge: (edgeId: string) => {
        onSelectElement({ kind: 'edge', id: edgeId });
      },
      onNodePortPreviewChange: readOnly ? undefined : handleNodePortPreviewChange,
      onNodePortChange: readOnly ? undefined : handleNodePortChange,
      onNodePortReset: readOnly ? undefined : handleNodePortReset,
    }),
    [
      fileId,
      handleEdgeRouteChange,
      handleAddNodeFromEdge,
      handleNodePortChange,
      handleNodePortPreviewChange,
      handleNodePortReset,
      onSelectElement,
      readOnly,
    ],
  );

  const handleStageResize = useCallback(
    (nextStages: FlowStage[]) => {
      if (readOnly) {
        return;
      }
      const normalizedStages = normalizeFlowStageLayouts(
        nextStages.map((stage) => {
          const previous = stagesRef.current.find((item) => item.stageCode === stage.stageCode);
          return previous && JSON.stringify(previous) !== JSON.stringify(stage)
            ? {
                ...stage,
                layout: { ...stage.layout, version: 1 as const, mode: 'manual' as const },
              }
            : stage;
        }),
        stageDirection,
      );
      const previousNodes = nodesRef.current;
      const layout = applyFlowDesignLayout(previousNodes, normalizedStages, stageDirection);
      const finalStages = layout.stages;
      const nextNodes = layout.nodes;
      setStagePreviewStages(null);
      stagesRef.current = finalStages;
      nodesRef.current = nextNodes;
      onNodesChange(nextNodes);
      markStageTransitions(previousNodes, nextNodes);
      void commitRoutedGraph(nextNodes, edgesRef.current, finalStages);
    },
    [commitRoutedGraph, markStageTransitions, onNodesChange, readOnly, stageDirection],
  );

  const handleStageReorder = useCallback(
    (nextStages: FlowStage[]) => {
      if (readOnly) {
        return;
      }
      const normalizedStages = normalizeFlowStageLayouts(
        nextStages.map((stage) => {
          const previous = stagesRef.current.find((item) => item.stageCode === stage.stageCode);
          return previous && JSON.stringify(previous) !== JSON.stringify(stage)
            ? {
                ...stage,
                layout: { ...stage.layout, version: 1 as const, mode: 'manual' as const },
              }
            : stage;
        }),
        stageDirection,
      );
      const previousStages = stagesRef.current;
      const previousNodes = nodesRef.current;
      const movedNodes = moveFlowNodesWithStageLayout(
        previousNodes,
        previousStages,
        normalizedStages,
        stageDirection,
      );
      const manuallyMoved = markFlowPositionsManual(
        movedNodes,
        new Set(
          movedNodes
            .filter((node, index) => {
              const previous = previousNodes[index];
              return (
                previous &&
                (previous.position.x !== node.position.x || previous.position.y !== node.position.y)
              );
            })
            .map((node) => node.id),
        ),
      );
      const layout = applyFlowDesignLayout(manuallyMoved, normalizedStages, stageDirection);
      const finalStages = layout.stages;
      const nextNodes = layout.nodes;
      setStagePreviewStages(null);
      stagesRef.current = finalStages;
      nodesRef.current = nextNodes;
      onNodesChange(nextNodes);
      markStageTransitions(previousNodes, nextNodes);
      void commitRoutedGraph(nextNodes, edgesRef.current, finalStages);
    },
    [commitRoutedGraph, markStageTransitions, onNodesChange, readOnly, stageDirection],
  );

  const handleStageDelete = useCallback(
    (stageCode: string) => {
      if (readOnly) {
        return;
      }
      const normalizedStageCode = stageCode.trim();
      const nextStages = stagesRef.current.filter(
        (stage) => getFlowStageCode(stage) !== normalizedStageCode,
      );
      const normalizedStages = normalizeFlowStageLayouts(
        nextStages.map((stage) => {
          const previous = stagesRef.current.find((item) => item.stageCode === stage.stageCode);
          return previous && JSON.stringify(previous) !== JSON.stringify(stage)
            ? {
                ...stage,
                layout: { ...stage.layout, version: 1 as const, mode: 'manual' as const },
              }
            : stage;
        }),
        stageDirection,
      );
      const previousNodes = nodesRef.current;
      const clearedNodes = clearFlowStageCodeFromNodes(previousNodes, normalizedStageCode);
      const layout = applyFlowDesignLayout(clearedNodes, normalizedStages, stageDirection);
      const finalStages = layout.stages;
      const nextNodes = layout.nodes;
      setStagePreviewStages(null);
      stagesRef.current = finalStages;
      nodesRef.current = nextNodes;
      onNodesChange(nextNodes);
      markStageTransitions(previousNodes, nextNodes);
      void commitRoutedGraph(nextNodes, edgesRef.current, finalStages);
      onSelectElement({ kind: 'document' });
    },
    [
      commitRoutedGraph,
      markStageTransitions,
      onNodesChange,
      onSelectElement,
      readOnly,
      stageDirection,
    ],
  );

  const renderedPortState = useMemo(
    () =>
      buildFlowNodePortRenderState({
        nodes: attachFlowBranchSourceHandles(visualNodes, visualEdges),
        edges: visualEdges,
        selectedElement,
        direction: displayDirection,
        preview: portPreview,
      }),
    [visualEdges, visualNodes, portPreview, selectedElement, displayDirection],
  );

  const selectedNodeIds = useMemo(
    () => getFlowSelectedNodeIds(selectedElement, nodes),
    [nodes, selectedElement],
  );
  const selectedNodeIdSet = useMemo(() => new Set(selectedNodeIds), [selectedNodeIds]);
  const connectedEdgeIds = useMemo(
    () => getConnectedFlowEdgeIds(renderedPortState.edges, selectedNodeIds),
    [renderedPortState.edges, selectedNodeIds],
  );

  const renderedNodesIdentityRef = useRef(
    new Map<
      string,
      {
        rendered: FlowCanvasNode;
        source: FlowCanvasNode;
        selected: boolean;
        stageTransition: boolean;
        measured: { width: number; height: number } | undefined;
      }
    >(),
  );

  const renderedNodes = useMemo(() => {
    const previousIdentity = renderedNodesIdentityRef.current;
    const nextIdentity = new Map<
      string,
      {
        rendered: FlowCanvasNode;
        source: FlowCanvasNode;
        selected: boolean;
        stageTransition: boolean;
        measured: { width: number; height: number } | undefined;
      }
    >();
    const nodes = renderedPortState.nodes.map((node) => {
      const selected = selectedNodeIdSet.has(node.id);
      const stageTransition = stageTransitionNodeIds.has(node.id);
      const previewChanged =
        layoutPreview?.result.changes.nodeIds.includes(node.id) ||
        layoutPreview?.result.changes.groupIds.includes(node.id);
      const className = [
        node.className,
        stageTransition ? 'flow-node-stage-transition' : '',
        previewChanged ? 'flow-layout-preview-change' : '',
      ]
        .filter(Boolean)
        .join(' ');
      const cached = previousIdentity.get(node.id);
      if (cached && cached.source.data.nodeType !== node.data.nodeType) {
        measuredByNodeIdRef.current.delete(node.id);
      }
      const measured = measuredByNodeIdRef.current.get(node.id);
      const reusable =
        cached &&
        cached.source === node &&
        cached.rendered.data.layoutDirection === displayDirection &&
        cached.rendered.className === className &&
        cached.selected === selected &&
        cached.stageTransition === stageTransition &&
        cached.measured === measured;
      let rendered = cached?.rendered;
      if (!rendered || !reusable) {
        const nodeWithoutSelection = { ...node };
        delete nodeWithoutSelection.selected;
        rendered = {
          ...nodeWithoutSelection,
          data: {
            ...node.data,
            selectionState: selected ? 'selected' : undefined,
            layoutDirection: displayDirection,
          },
          className,
          ...(measured ? { measured } : {}),
        } as FlowCanvasNode;
      }
      nextIdentity.set(node.id, { rendered, source: node, selected, stageTransition, measured });
      return rendered;
    });
    renderedNodesIdentityRef.current = nextIdentity;
    return nodes;
  }, [
    renderedPortState.nodes,
    selectedNodeIdSet,
    stageTransitionNodeIds,
    displayDirection,
    layoutPreview,
  ]);

  const renderedEdgesIdentityRef = useRef(
    new Map<
      string,
      { rendered: FlowCanvasEdge; source: FlowCanvasEdge; selected: boolean; connected: boolean }
    >(),
  );

  const renderedEdges = useMemo(() => {
    const previousIdentity = renderedEdgesIdentityRef.current;
    const nextIdentity = new Map<
      string,
      { rendered: FlowCanvasEdge; source: FlowCanvasEdge; selected: boolean; connected: boolean }
    >();
    const edges = updateFlowEdgeAnchors(
      renderedPortState.edges,
      renderedPortState.nodes,
      displayDirection,
    ).map((edge) => {
      const selected = selectedElement.kind === 'edge' && selectedElement.id === edge.id;
      const connected = !selected && connectedEdgeIds.has(edge.id);
      const className = [
        edge.className,
        layoutPreview?.result.changes.edgeIds.includes(edge.id) ? 'flow-layout-preview-change' : '',
      ]
        .filter(Boolean)
        .join(' ');
      const cached = previousIdentity.get(edge.id);
      const reusable =
        cached &&
        cached.source === edge &&
        cached.rendered.className === className &&
        cached.selected === selected &&
        cached.connected === connected;
      let rendered = cached?.rendered;
      if (!rendered || !reusable) {
        rendered = {
          ...edge,
          className,
          selected,
          data: {
            ...(edge.data ?? { properties: {} }),
            selectionState: connected ? 'connected' : undefined,
          },
        } as FlowCanvasEdge;
      }
      nextIdentity.set(edge.id, { rendered, source: edge, selected, connected });
      return rendered;
    });
    renderedEdgesIdentityRef.current = nextIdentity;
    return edges;
  }, [
    connectedEdgeIds,
    renderedPortState.edges,
    renderedPortState.nodes,
    selectedElement,
    displayDirection,
    layoutPreview,
  ]);

  const handleNodeClick = useCallback(
    (event: React.MouseEvent, node: FlowCanvasNode) => {
      setContextMenu(null);
      if (event.shiftKey || event.ctrlKey || event.metaKey) {
        return;
      }
      onSelectElement({ kind: 'node', id: node.id });
    },
    [onSelectElement],
  );

  const handleZoomIn = useCallback(() => {
    void instanceRef.current?.zoomIn({ duration: 160 });
  }, []);

  const handleZoomOut = useCallback(() => {
    void instanceRef.current?.zoomOut({ duration: 160 });
  }, []);

  const handleZoomTo = useCallback((scale: number) => {
    void instanceRef.current?.zoomTo(scale, { duration: 160 });
    setShowZoomMenu(false);
  }, []);

  const handleFit = useCallback(() => {
    const frame = wrapperRef.current;
    if (frame && instanceRef.current)
      void instanceRef.current.setViewport(
        getViewportForBounds(
          getFlowVisualBounds(nodesRef.current, edgesRef.current, stageDirection),
          frame.clientWidth,
          frame.clientHeight,
          minZoom,
          FIT_VIEW_MAX_ZOOM,
          0.2,
        ),
        { duration: 180 },
      );
    setShowZoomMenu(false);
  }, [minZoom, stageDirection]);

  useEffect(() => {
    if (
      !fitOnInit ||
      !instanceReady ||
      initiallyFittedRef.current ||
      nodes.length === 0 ||
      viewportSize.width <= 1 ||
      viewportSize.height <= 1
    )
      return;
    initiallyFittedRef.current = true;
    handleFit();
  }, [fitOnInit, handleFit, instanceReady, nodes.length, viewportSize.height, viewportSize.width]);

  const focusNodesByIds = useCallback((nodeIds: readonly string[]) => {
    const focusNodeIds = nodeIds.filter((nodeId) =>
      nodesRef.current.some((node) => node.id === nodeId),
    );
    if (focusNodeIds.length === 0) {
      return;
    }
    void instanceRef.current?.fitView({
      nodes: focusNodeIds.map((id) => ({ id })),
      padding: 0.35,
      duration: 180,
      maxZoom: FIT_VIEW_MAX_ZOOM,
    });
  }, []);

  const focusNodeById = useCallback(
    (nodeId: string) => {
      focusNodesByIds([nodeId]);
    },
    [focusNodesByIds],
  );

  const handleFocusSelection = useCallback(() => {
    if (selectedElement.kind === 'node') {
      focusNodesByIds([selectedElement.id]);
    }
    if (selectedElement.kind === 'nodes') {
      focusNodesByIds(selectedElement.ids);
    }
  }, [focusNodesByIds, selectedElement]);

  const handleExportImage = useCallback((fileName: string) => {
    return exportFlowCanvasImage({
      wrapper: wrapperRef.current,
      instance: instanceRef.current,
      fileName,
    });
  }, []);

  const fitReadable = useCallback(
    (
      instance: ReactFlowInstance<FlowCanvasNode, FlowCanvasEdge>,
      nextNodes: FlowCanvasNode[],
      duration = 0,
    ) => {
      const frame = wrapperRef.current;
      if (!frame) return;
      const next = getViewportForBounds(
        getFlowVisualBounds(nextNodes, edgesRef.current, stageDirection),
        frame.clientWidth,
        frame.clientHeight,
        0.2,
        FIT_VIEW_MAX_ZOOM,
        0.2,
      );
      if (next.zoom < 0.7) {
        const start = nextNodes.find((node) => node.data.nodeType === 'start') ?? nextNodes[0];
        if (start) {
          const { width, height } = getFlowNodeFallbackSize(start.data.nodeType);
          next.x = frame.clientWidth / 2 - (start.position.x + width / 2) * 0.7;
          next.y = 80 - (start.position.y + height / 2) * 0.7;
          next.zoom = 0.7;
        }
      }
      void instance.setViewport(next, { duration });
    },
    [stageDirection],
  );

  const legacyRoutingKey = `${stageDirection}:${nodes.map((node) => node.id).join(',')}:${edges.map((edge) => edge.id).join(',')}`;
  useEffect(() => {
    if (!edgesRef.current.length || edgesRef.current.every((edge) => edge.data?.layout)) return;
    const controller = new AbortController();
    displayRouteAbortRef.current = controller;
    const revision = graphRevisionRef.current;
    const signature = getFlowGraphSignature(nodesRef.current, edgesRef.current, stagesRef.current);
    const document = flowGraphToDocument({
      id: 'canvas',
      name: '',
      attrs: { layoutDirection: stageDirection },
      nodes: nodesRef.current,
      edges: edgesRef.current,
      stages: stagesRef.current,
    });
    void requestFlowLayout(document, { signal: controller.signal, routeOnly: true })
      .then((result) => {
        if (
          controller.signal.aborted ||
          revision !== graphRevisionRef.current ||
          signature !== getFlowGraphSignature(nodesRef.current, edgesRef.current, stagesRef.current)
        )
          return;
        const graph = flowDocumentToGraph(result.document);
        nodesRef.current = graph.nodes;
        edgesRef.current = graph.edges;
        // Derived display data must not enter history or mark an opened legacy document dirty.
        onNodesChange(graph.nodes);
        onEdgesChange(graph.edges);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [legacyRoutingKey, onEdgesChange, onNodesChange, stageDirection]);

  const closeLayoutPanel = useCallback(() => {
    layoutAbortRef.current?.abort();
    setLayoutPreview(null);
    setLayoutMenuOpen(false);
  }, []);

  useEffect(() => {
    if (!layoutMenuOpen) return;
    const cancelOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeLayoutPanel();
    };
    window.addEventListener('keydown', cancelOnEscape);
    return () => window.removeEventListener('keydown', cancelOnEscape);
  }, [closeLayoutPanel, layoutMenuOpen]);

  const handleAutoLayout = useCallback(
    async (
      operation: NonNullable<WorkflowLayoutOptions['operation']> = 'optimize',
      selection = false,
      requestedDirection = stageDirection,
    ) => {
      if (suppliedReadOnly) return;
      layoutAbortRef.current?.abort();
      flushPendingPositionGraph();
      displayRouteAbortRef.current?.abort();
      const controller = new AbortController();
      layoutAbortRef.current = controller;
      setIsAutoLayouting(true);
      setLayoutPreview(null);
      setLayoutMenuOpen(true);
      const snapshot = snapshotRef.current;
      const signature = getFlowGraphSignature(
        nodesRef.current,
        edgesRef.current,
        stagesRef.current,
      );
      const document =
        snapshot ??
        flowGraphToDocument({
          id: 'canvas',
          name: '',
          attrs: { layoutDirection: stageDirection },
          nodes: nodesRef.current,
          edges: edgesRef.current,
          stages: stagesRef.current,
        });
      try {
        const result = await requestFlowLayout(document, {
          signal: controller.signal,
          layoutOptions: {
            operation,
            direction: requestedDirection,
            scope: selection
              ? getFlowLayoutScope(selectedElement, nodesRef.current)
              : { type: 'all' },
            manualRoutes: resetManualRoutes ? 'reset' : 'preserve',
          },
        });
        if (
          controller.signal.aborted ||
          snapshotRef.current !== snapshot ||
          signature !== getFlowGraphSignature(nodesRef.current, edgesRef.current, stagesRef.current)
        )
          return;
        setShowLayoutCandidate(true);
        setLayoutPreview({
          result,
          graph: flowDocumentToGraph(result.document),
          signature,
          snapshot,
        });
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError'))
          void message.warning(
            error instanceof Error
              ? error.message
              : workflowText(
                  'flowCanvas.handleAutoLayout.layoutFailedTheOriginalGraphHasBeenRetained',
                ),
          );
      } finally {
        if (layoutAbortRef.current === controller) {
          layoutAbortRef.current = null;
          setIsAutoLayouting(false);
        }
      }
    },
    [
      flushPendingPositionGraph,
      resetManualRoutes,
      selectedElement,
      stageDirection,
      suppliedReadOnly,
    ],
  );

  const handledDirectionTokenRef = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (
      !layoutDirectionRequest ||
      handledDirectionTokenRef.current === layoutDirectionRequest.token
    )
      return;
    handledDirectionTokenRef.current = layoutDirectionRequest.token;
    void handleAutoLayout('rearrange', false, layoutDirectionRequest.direction);
  }, [handleAutoLayout, layoutDirectionRequest]);

  const applyLayoutPreview = useCallback(() => {
    const preview = layoutPreview;
    if (
      suppliedReadOnly ||
      !preview ||
      preview.result.status !== 'candidate' ||
      !Object.values(preview.result.changes).some((ids) => ids.length) ||
      preview.result.quality.issues.some((issue) => issue.severity === 'error')
    )
      return;
    if (
      snapshotRef.current !== preview.snapshot ||
      preview.signature !==
        getFlowGraphSignature(nodesRef.current, edgesRef.current, stagesRef.current)
    ) {
      setLayoutPreview(null);
      return;
    }
    const graph = preview.graph;
    nodesRef.current = graph.nodes;
    edgesRef.current = graph.edges;
    stagesRef.current = graph.stages;
    graphRevisionRef.current += 1;
    setLayoutPreview(null);
    setLayoutMenuOpen(false);
    onNodesChange(graph.nodes);
    onEdgesChange(graph.edges);
    onGraphChangeRef.current(
      graph.nodes,
      graph.edges,
      graph.stages,
      preview.result.document.layout,
      preview.result.document,
    );
  }, [layoutPreview, onEdgesChange, onNodesChange, suppliedReadOnly]);

  useEffect(() => () => layoutAbortRef.current?.abort(), [stageDirection]);

  const toolbarActions = useMemo<
    NonNullable<React.ComponentProps<typeof CanvasToolRail>['actions']>
  >(
    () => [
      {
        id: 'fit',
        get title() {
          return workflowText('flowCanvas.toolbarActions.title.fitCanvas');
        },
        icon: <Focus size={14} />,
        onClick: handleFit,
      },
      {
        id: 'focus-selection',
        get title() {
          return workflowText('flowCanvas.toolbarActions.title.locateSelectedNode');
        },
        icon: <span className="canvas-tool-rail__focus-dot" aria-hidden="true" />,
        disabled: selectedNodeIds.length === 0,
        onClick: handleFocusSelection,
      },
      {
        id: 'auto-layout',
        title: isAutoLayouting
          ? workflowText('flowCanvas.toolbarActions.title.cancelLayoutCalculation')
          : selectedNodeIds.length > 0 || selectedElement.kind === 'stage'
            ? workflowText('flowCanvas.toolbarActions.title.arrangeSelectedArea')
            : workflowText('flowCanvas.toolbarActions.title.arrangeLayout'),
        icon: <WandSparkles size={14} />,
        disabled: Boolean(suppliedReadOnly),
        onClick: () => {
          if (isAutoLayouting) closeLayoutPanel();
          else setLayoutMenuOpen(true);
        },
      },
    ],
    [
      closeLayoutPanel,
      handleFit,
      handleFocusSelection,
      isAutoLayouting,
      readOnly,
      selectedNodeIds.length,
      selectedElement.kind,
      suppliedReadOnly,
      ,
      locale,
    ],
  );

  useEffect(() => {
    if (!focusNodeRequest) {
      return;
    }
    focusNodeById(focusNodeRequest.nodeId);
  }, [focusNodeById, focusNodeRequest?.nodeId, focusNodeRequest?.token]);

  useEffect(() => {
    if (!showZoomMenu) {
      return undefined;
    }
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && target.closest('.canvas-zoom-hud')) {
        return;
      }
      setShowZoomMenu(false);
    };
    document.addEventListener('mousedown', handleClickOutside, true);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside, true);
    };
  }, [showZoomMenu]);

  useEffect(() => {
    const isCanvasKeyboardTarget = (target: EventTarget | null) => {
      const element = target instanceof HTMLElement ? target : document.activeElement;
      if (!(element instanceof HTMLElement)) return !suppliedReadOnly;
      if (suppliedReadOnly) return Boolean(wrapperRef.current?.contains(element));
      return !element.closest('[data-definition-view]');
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isCanvasKeyboardTarget(event.target)) return;
      if (isEditableKeyboardTarget(event.target)) {
        return;
      }
      if (event.code === 'Space') {
        setIsSpacePressed(true);
      }
      const key = getKeyboardKey(event);
      if (key === 'backspace' || key === 'delete') {
        if (readOnly) {
          return;
        }
        event.preventDefault();
        if (selectedElement.kind === 'stage') {
          handleStageDelete(selectedElement.stageCode);
          return;
        }
        if (selectedElement.kind === 'node') {
          handleDeleteNodes([selectedElement.id]);
          return;
        }
        if (selectedElement.kind === 'nodes') {
          handleDeleteNodes(selectedElement.ids);
          return;
        }
        if (selectedElement.kind === 'edge') {
          handleDeleteEdge(selectedElement.id);
        }
        return;
      }
      if (key === 'v') {
        setActiveTool('select');
      }
      if (key === 'h') {
        setActiveTool('pan');
      }
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (!isCanvasKeyboardTarget(event.target)) {
        if (suppliedReadOnly && event.code === 'Space') setIsSpacePressed(false);
        return;
      }
      if (event.code === 'Space') {
        setIsSpacePressed(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [
    handleDeleteEdge,
    handleDeleteNodes,
    handleStageDelete,
    readOnly,
    suppliedReadOnly,
    selectedElement,
    setActiveTool,
  ]);

  useEffect(() => {
    if (!onCanvasRuntimeReady) {
      return undefined;
    }
    const runtime: CanvasRendererHostRuntime = {
      zoomIn: handleZoomIn,
      zoomOut: handleZoomOut,
      fitCanvas: handleFit,
      focusSelection: handleFocusSelection,
      revealDiagnostic: (issue) => {
        const target = issue.target;
        if (target.edgeId) {
          const edge = edgesRef.current.find((item) => item.id === target.edgeId);
          if (!edge) return 'not-found';
          onSelectElement({ kind: 'edge', id: edge.id }, true);
          focusNodesByIds([edge.source, edge.target]);
          return 'revealed';
        }
        const nodeId = target.groupId ?? target.nodeId;
        if (nodeId) {
          const matchingNodes = nodesRef.current.filter((item) => item.id === nodeId);
          if (matchingNodes.length !== 1) return 'unsupported';
          onSelectElement({ kind: 'node', id: nodeId }, true);
          focusNodesByIds([nodeId]);
          return 'revealed';
        }
        if (target.path.startsWith('/attrs/')) {
          onSelectElement({ kind: 'document' }, true);
          return 'revealed';
        }
        return 'unsupported';
      },
      getScale: () => instanceRef.current?.getZoom() ?? zoom,
      isSpacePanActive: () => isSpacePressed,
      isCanvasPanning: () => isViewportPanning,
      exportImage: handleExportImage,
    };
    onCanvasRuntimeReady(runtime);
    return () => {
      onCanvasRuntimeReady(null);
    };
  }, [
    handleFit,
    handleFocusSelection,
    focusNodesByIds,
    onSelectElement,
    handleExportImage,
    handleZoomIn,
    handleZoomOut,
    isSpacePressed,
    isViewportPanning,
    onCanvasRuntimeReady,
    zoom,
  ]);

  useEffect(() => {
    if (!onCanvasExportReady) {
      return undefined;
    }
    onCanvasExportReady(handleExportImage);
    return () => {
      onCanvasExportReady(null);
    };
  }, [handleExportImage, onCanvasExportReady]);

  useEffect(() => {
    return () => {
      if (stageTransitionTimerRef.current) {
        window.clearTimeout(stageTransitionTimerRef.current);
      }
    };
  }, []);

  return (
    <div
      ref={wrapperRef}
      className={`flow-canvas${effectivePan ? ' flow-canvas--pan' : ''}${
        isViewportPanning ? ' flow-canvas--panning' : ''
      }`}
    >
      {layoutMenuOpen ? (
        <FlowLayoutPanel
          result={layoutPreview?.result}
          busy={isAutoLayouting}
          hasSelection={
            selectedElement.kind === 'node' ||
            selectedElement.kind === 'nodes' ||
            selectedElement.kind === 'stage'
          }
          showCandidate={showLayoutCandidate}
          resetManualRoutes={resetManualRoutes}
          onResetManualRoutes={setResetManualRoutes}
          onRun={(operation, selection) => void handleAutoLayout(operation, selection)}
          onToggle={setShowLayoutCandidate}
          onApply={applyLayoutPreview}
          onClose={closeLayoutPanel}
        />
      ) : null}
      <div className="canvas-toolbar-layer">
        <CanvasToolRail
          activeTool={activeTool}
          spacePanActive={isSpacePressed}
          focusSelectionDisabled={selectedNodeIds.length === 0}
          onSelectTool={() => setActiveTool('select')}
          onPanTool={() => setActiveTool('pan')}
          onFit={handleFit}
          onFocusSelection={handleFocusSelection}
          actions={toolbarActions}
        />
        <CanvasZoomHud
          onMinimapViewportChange={({ x, y }) => {
            const instance = instanceRef.current;
            if (!instance) return;
            const zoom = instance.getZoom();
            const nextViewport = { x: -x * zoom, y: -y * zoom, zoom };
            void instance.setViewport(nextViewport, { duration: 0 });
          }}
          className="nopan"
          scale={zoom}
          menuOpen={showZoomMenu}
          menuRef={zoomMenuRef}
          onZoomIn={handleZoomIn}
          onZoomOut={handleZoomOut}
          onToggleMenu={() => setShowZoomMenu((open) => !open)}
          onSelectScale={handleZoomTo}
          onFit={handleFit}
          showMinimap
          minimapModel={minimapModel}
        />
      </div>
      <FlowCanvasProvider value={canvasCallbacks}>
        <FlowStageLaneLayer
          layer="body"
          stages={displayStages}
          direction={displayDirection}
          viewport={viewport}
          viewportWidth={viewportSize.width}
          viewportHeight={viewportSize.height}
          selectedStageCode={
            selectedElement.kind === 'stage' ? selectedElement.stageCode : undefined
          }
          readOnly={readOnly}
        />
        <FlowGroupBackgroundLayer
          nodes={visualNodes}
          viewport={viewport}
          viewportWidth={viewportSize.width}
          viewportHeight={viewportSize.height}
          selectedGroupId={selectedElement.kind === 'node' ? selectedElement.id : undefined}
        />
        <ReactFlow
          className="flow-canvas__surface"
          nodes={renderedNodes}
          edges={renderedEdges}
          nodeTypes={FLOW_NODE_TYPES}
          edgeTypes={FLOW_EDGE_TYPES}
          defaultEdgeOptions={DEFAULT_EDGE_OPTIONS}
          onNodesChange={handleNodesChange}
          onEdgesChange={handleEdgesChange}
          onConnect={handleConnect}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          onInit={(instance) => {
            instanceRef.current = instance;
            setInstanceReady(true);
            if (fitOnInit) {
              // The preview fits once its visible container has a measurable size.
              return;
            }
            if (initialViewport) {
              const nextViewport = {
                ...initialViewport,
                zoom: initialViewport.zoom,
              };
              setViewport(nextViewport);
              void instance.setViewport(nextViewport, { duration: 0 });
            } else {
              window.setTimeout(() => {
                fitReadable(instance, nodesRef.current);
              }, 0);
            }
          }}
          onMove={(_, nextViewport) => {
            setZoom(nextViewport.zoom);
            setViewport(nextViewport);
          }}
          onMoveStart={() => {
            if (effectivePan) {
              setIsViewportPanning(true);
            }
          }}
          onMoveEnd={() => {
            setIsViewportPanning(false);
            flushPendingPositionGraph();
          }}
          onNodeClick={(event, node) => handleNodeClick(event, node)}
          onNodeContextMenu={(event, node) => {
            event.preventDefault();
            event.stopPropagation();
            setEdgeContextMenu(null);
            setSelectorPanel(null);
            if (
              !readOnly &&
              (isRealFlowNodeType(node.data.nodeType) || node.data.nodeType === 'group')
            ) {
              const selectedNodeIds = getFlowSelectedNodeIds(selectedElement, nodesRef.current);
              const contextNodeIds = selectedNodeIds.includes(node.id)
                ? normalizeFlowSelectedNodeIds(nodesRef.current, selectedNodeIds)
                : [node.id];
              setContextMenu({
                nodeId: node.id,
                nodeType: node.data.nodeType,
                selectedNodeIds: contextNodeIds,
                position: clampContextMenuPosition({
                  x: event.clientX,
                  y: event.clientY,
                }),
              });
              if (contextNodeIds.length > 1) {
                onSelectElement({ kind: 'nodes', ids: contextNodeIds });
              } else {
                onSelectElement({ kind: 'node', id: node.id });
              }
              return;
            }
            onSelectElement({ kind: 'node', id: node.id });
          }}
          onEdgeClick={(_, edge) => {
            setContextMenu(null);
            setEdgeContextMenu(null);
            onSelectElement({ kind: 'edge', id: edge.id });
          }}
          onEdgeContextMenu={(event, edge) => {
            event.preventDefault();
            event.stopPropagation();
            setContextMenu(null);
            setSelectorPanel(null);
            setEdgeContextMenu({
              edgeId: edge.id,
              about: formatFlowEdgeAbout(edge, nodesRef.current),
              position: clampContextMenuPosition({
                x: event.clientX,
                y: event.clientY,
              }),
            });
            onSelectElement({ kind: 'edge', id: edge.id });
          }}
          onPaneClick={() => {
            setSelectorPanel(null);
            setContextMenu(null);
            setEdgeContextMenu(null);
            onSelectElement({ kind: 'document' });
          }}
          onNodeDragStop={commitNodeLayoutInteractions}
          onConnectEnd={(_event, state) => {
            if (state.isValid || !state.fromNode || state.fromHandle?.type !== 'source') return;
            const source = nodesRef.current.find((node) => node.id === state.fromNode?.id);
            if (
              source &&
              source.data.nodeType !== 'group' &&
              getFlowNodeMaxOutgoing(source.data.nodeType) === 1 &&
              edgesRef.current.some((edge) => edge.source === source.id)
            ) {
              void message.warning(
                workflowText(
                  'flowCanvas.FlowCanvasInner.onConnectEnd.anOrdinaryNodeCanHaveOnlyOneOutgoing',
                ),
              );
            }
          }}
          isValidConnection={(connection) =>
            canConnect(connection, nodesRef.current, edgesRef.current)
          }
          nodesDraggable={!readOnly && !effectivePan}
          nodesConnectable={!readOnly}
          edgesFocusable={!readOnly}
          elementsSelectable={!effectivePan}
          panOnDrag={effectivePan ? [0, 1] : [1]}
          selectionOnDrag={!effectivePan}
          deleteKeyCode={null}
          multiSelectionKeyCode="Shift"
          fitView={false}
          snapToGrid
          snapGrid={[16, 16]}
          minZoom={minZoom}
          maxZoom={2}
          proOptions={{ hideAttribution: true }}
        ></ReactFlow>
        <FlowStageLaneLayer
          layer="controls"
          stages={displayStages}
          direction={displayDirection}
          viewport={viewport}
          viewportWidth={viewportSize.width}
          viewportHeight={viewportSize.height}
          selectedStageCode={
            selectedElement.kind === 'stage' ? selectedElement.stageCode : undefined
          }
          readOnly={readOnly}
          onSelectStage={(stageCode) => {
            setContextMenu(null);
            setEdgeContextMenu(null);
            setSelectorPanel(null);
            onSelectElement({ kind: 'stage', stageCode });
          }}
          onStagePreviewChange={setStagePreviewStages}
          onStageReorder={handleStageReorder}
          onStageResize={handleStageResize}
          onStageDelete={handleStageDelete}
          onStageProtection={(stageCode, action) =>
            handleProtectionChange({ kind: 'stage', stageCode }, action)
          }
          onStageLayout={(stageCode) => {
            onSelectElement({ kind: 'stage', stageCode });
            setLayoutMenuOpen(true);
          }}
        />
      </FlowCanvasProvider>
      {contextMenu ? (
        <FlowNodeContextMenu
          nodeId={contextMenu.nodeId}
          nodeType={contextMenu.nodeType}
          selectedNodeIds={contextMenu.selectedNodeIds}
          fixed={(contextMenu.selectedNodeIds ?? [contextMenu.nodeId]).every(
            (id) => nodes.find((node) => node.id === id)?.data.layout?.fixed,
          )}
          position={contextMenu.position}
          readOnly={readOnly}
          onAction={handleNodeMenuAction}
          onClose={() => setContextMenu(null)}
        />
      ) : null}
      {edgeContextMenu ? (
        <FlowEdgeContextMenu
          edgeId={edgeContextMenu.edgeId}
          position={edgeContextMenu.position}
          about={edgeContextMenu.about}
          readOnly={readOnly}
          onAction={handleEdgeMenuAction}
          onClose={() => setEdgeContextMenu(null)}
        />
      ) : null}
      {selectorPanel ? (
        <FlowNodeSelectorPanel
          position={selectorPanel.position}
          assetGroups={flowAssetGroups}
          insertKind="edge-insert"
          onSelectNode={handleSelectNodeFromPanel}
          onClose={() => setSelectorPanel(null)}
        />
      ) : null}
    </div>
  );
}

export function FlowCanvas(props: FlowCanvasProps) {
  const locale = useCurrentLocale();
  return (
    <ReactFlowProvider>
      <FlowCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
