import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  type Connection,
  type Node,
  type NodeChange,
  type OnConnectEnd,
  type OnConnectStart,
  type OnNodeDrag,
  type OnReconnect,
  type ReactFlowInstance,
  type ReactFlowProps,
  type Viewport,
  useStoreApi,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowRightLeft,
  Bot,
  Braces,
  CheckCircle2,
  Copy,
  Download,
  Focus,
  GitCompareArrows,
  LayoutDashboard,
  LoaderCircle,
  Pause,
  Play,
  Plus,
  Redo2,
  RefreshCw,
  RotateCcw,
  Save,
  ScanSearch,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  cloneApplicationMapValue,
  createEmptyApplicationMapFeaturePoint,
  createEmptyApplicationMapMenuItem,
  isLegacyApplicationMapState,
  mergeObservedApplicationMap,
  type ApplicationMapEdge,
  type ApplicationMapFeaturePoint,
  type ApplicationMapGraph,
  type ApplicationMapImplementationResource,
  type ApplicationMapMenuItem,
  type ApplicationMapPlanNodeProgress,
  type ApplicationMapPlanSession,
  type ApplicationMapNode as ApplicationMapNodeContract,
  type ApplicationMapNodeKind,
  type ApplicationMapRelation,
  type ApplicationMapState,
  type ApplicationMapStateV1,
  type ApplicationMapSurfaceKind,
} from '@shenbi/application-map';
import {
  getPluginBackendAccess,
  getPluginCommandAccess,
  getPluginFeedbackAccess,
  type CanvasRendererHostRuntime,
  type PluginContext,
  type WorkbenchViewRenderContext,
} from '@shenbi/editor-plugin-api';
import {
  CanvasToolRail,
  CanvasZoomHud,
  exportElementAsPng,
  type CanvasToolMode,
} from '@shenbi/editor-ui';
import {
  ApplicationMapCanvasEdges,
  type ApplicationMapCanvasEdgesHandle,
} from './ApplicationMapCanvasEdges';
import { ApplicationMapConnectionLine } from './ApplicationMapConnectionLine';
import {
  ApplicationMapEdge as ApplicationMapFlowEdgeComponent,
  ApplicationMapEdgeLabelsProvider,
  type ApplicationMapFlowEdge,
} from './ApplicationMapEdge';
import {
  ApplicationMapNode as ApplicationMapFlowNodeComponent,
  type ApplicationMapFlowNodeData,
} from './ApplicationMapNode';
import {
  calculateApplicationMapTopologyAsync,
  diffApplicationMapRuntimeAgainstGraphAsync,
  layoutApplicationMapGraphAsync,
} from './application-map-compute';
import {
  ApplicationMapBaselineDiffIndex,
  type ApplicationMapBaselineDiffSnapshot,
} from './baseline-diff';
import {
  confirmApplicationMapBaseline,
  isApplicationMapRevisionConflict,
  loadApplicationMap,
  saveApplicationMapDraft,
} from './backend';
import {
  APPLICATION_MAP_DRAG_MIME,
  APPLICATION_MAP_INSPECTOR_ID,
  APPLICATION_MAP_PALETTE,
  type ApplicationMapPaletteItem,
} from './constants';
import { ApplicationMapPatchHistory } from './history';
import {
  prepareApplicationMapLayoutCommit,
  prepareApplicationMapLayoutHistoryStep,
} from './layout-transaction';
import { ApplicationMapEdgeSpatialIndex } from './edge-spatial-index';
import {
  APPLICATION_MAP_NODE_HEIGHT,
  APPLICATION_MAP_NODE_WIDTH,
  getApplicationMapNodeSize,
} from './edge-geometry';
import { APPLICATION_MAP_RELATION_COLORS } from './edge-style';
import {
  resetApplicationMapEdgeSpatialIndex,
  syncApplicationMapPatchesToEdgeIndex,
} from './edge-index-patches';
import {
  resetApplicationMapApiNodeIds,
  resetApplicationMapNodeSpatialIndex,
  syncApplicationMapApiNodeIds,
  syncApplicationMapPatchesToNodeIndex,
} from './node-index-patches';
import { ApplicationMapNodeSpatialIndex } from './node-spatial-index';
import { prepareApplicationMapEdgeSpatialIndex } from './spatial-index-prepare';
import {
  applyApplicationMapPatchBatch,
  applicationMapRuntimeToGraph,
  createApplicationMapPatchBatch,
  createApplicationMapRuntime,
  createEdgeRemovePatch,
  createEdgeUpsertPatch,
  createFeatureRemovePatch,
  createFeatureUpsertPatch,
  createGraphMetaPatch,
  createNodePositionPatch,
  createNodeRemovePatch,
  createNodeUpsertPatch,
  createMenuItemRemovePatch,
  createMenuItemUpsertPatch,
  isApplicationMapRuntimeDirty,
  markApplicationMapRuntimeSaved,
  type ApplicationMapPatch,
  type ApplicationMapPatchBatch,
  type ApplicationMapRuntime,
} from './runtime';
import { prepareApplicationMapRuntimeLayoutTopology } from './runtime-layout-topology';
import { scanApplicationMap } from './scanner';
import {
  clearApplicationMapEditorSnapshot,
  clearPublishedApplicationMapPlanSession,
  getPublishedApplicationMapPlanSession,
  setApplicationMapEditorSnapshot,
  subscribePublishedApplicationMapPlanSession,
  type ApplicationMapEditorController,
} from './store';

type MapFlowNode = Node<ApplicationMapFlowNodeData, 'applicationMap'>;
type MapFlowEdge = ApplicationMapFlowEdge;

const nodeTypes = { applicationMap: ApplicationMapFlowNodeComponent };
const edgeTypes = { applicationMap: ApplicationMapFlowEdgeComponent };
const SNAP_GRID: [number, number] = [16, 16];
const AUXILIARY_PAN_BUTTONS: number[] = [1, 2];
const PRO_OPTIONS = { hideAttribution: true } as const;
const DEFAULT_EDGE_OPTIONS = { type: 'applicationMap', reconnectable: true } as const;
const CONNECTION_LINE_STYLE = { stroke: '#64748b', strokeWidth: 2.5 } as const;
const EDGE_MARKER = { type: MarkerType.ArrowClosed, width: 14, height: 14 } as const;
const EDGE_LABEL_DETAIL_ZOOM = 0.75;
const NODE_LOW_DETAIL_ZOOM = 0.35;
const NODE_FULL_DETAIL_ZOOM = 0.75;
const COOPERATIVE_LAYOUT_HISTORY_PATCH_THRESHOLD = 1_000;
const IMPLEMENTATION_NODE_PREFIX = '__application-map-implementation:';
const IMPLEMENTATION_EDGE_PREFIX = '__application-map-implementation-edge:';

function yieldApplicationMapEdgeIndexWork(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') {
      setTimeout(resolve, 0);
      return;
    }
    const idleWindow = window as typeof window & {
      requestIdleCallback?: (
        callback: () => void,
        options?: { timeout?: number | undefined },
      ) => number;
    };
    if (idleWindow.requestIdleCallback) {
      idleWindow.requestIdleCallback(resolve, { timeout: 50 });
      return;
    }
    window.setTimeout(resolve, 0);
  });
}

type ApplicationMapNodeLod = 'low' | 'medium' | 'full';

const RELATION_LABELS: Record<ApplicationMapRelation, string> = {
  contains: '包含',
  routes: '路由',
  opens: '打开',
  navigates: '跳转',
  custom: '关联',
};

const NODE_TITLES: Record<ApplicationMapNodeKind, string> = {
  application: '新应用',
  entry: '新入口',
  menu: '新菜单',
  surface: '新页面',
};

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function relationFor(
  source: ApplicationMapNodeContract | undefined,
  target: ApplicationMapNodeContract,
): ApplicationMapRelation {
  if (target.kind === 'surface' && target.surfaceKind !== 'page') return 'opens';
  if (source?.kind === 'menu' && target.kind === 'surface') return 'routes';
  if (source?.kind === 'surface' && target.kind === 'surface') return 'navigates';
  return 'contains';
}

function titleFor(kind: ApplicationMapNodeKind, pageType?: string): string {
  if (kind !== 'surface') return NODE_TITLES[kind];
  if (pageType === 'list') return '新列表页面';
  if (pageType === 'form') return '新表单页面';
  if (pageType === 'detail') return '新详情页面';
  return '新页面';
}

function downloadJson(value: unknown, fileName: string): void {
  const blob = new Blob([JSON.stringify(value, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

function isTextInput(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

function isRuntimeNodeVisible(runtime: ApplicationMapRuntime, nodeId: string): boolean {
  return runtime.nodesById.has(nodeId);
}

function getBoundImplementationResourceCount(
  runtime: ApplicationMapRuntime,
  node: ApplicationMapNodeContract,
): number {
  const referencedResourceIds = new Set<string>();
  if (node.kind === 'surface') {
    for (const feature of node.features) {
      for (const resourceId of feature.implementationResourceIds ?? []) {
        referencedResourceIds.add(resourceId);
      }
      for (const evidence of feature.observed?.evidence ?? []) {
        if (evidence.role === 'api' && evidence.refId) referencedResourceIds.add(evidence.refId);
      }
    }
  }
  let boundApiCount = 0;
  for (const resource of runtime.graphMeta.implementationResources) {
    if (resource.binding && referencedResourceIds.has(resource.id)) boundApiCount += 1;
  }
  return boundApiCount;
}

function runtimeNodeToFlowNode(
  runtime: ApplicationMapRuntime,
  node: ApplicationMapNodeContract,
  selectedNodeId?: string,
  selectedFeatureId?: string,
  selectedMenuItemId?: string,
  onSelectFeature?: (surfaceId: string, featureId: string) => void,
  onSelectMenuItem?: (menuId: string, menuItemId: string) => void,
  onToggleCollapsed?: (surfaceId: string) => void,
  planProgress?: ApplicationMapPlanNodeProgress,
  planRevealIndex?: number,
  onRetryPlanNode?: (surfaceId: string) => void,
): MapFlowNode {
  const boundApiCount = getBoundImplementationResourceCount(runtime, node);
  return {
    id: node.id,
    type: 'applicationMap',
    position: node.position,
    selected: node.id === selectedNodeId,
    data: {
      mapNode: node,
      apiCount: runtime.apiCallCountByNodeId.get(node.id) ?? 0,
      boundApiCount,
      ...(selectedFeatureId ? { selectedFeatureId } : {}),
      ...(selectedMenuItemId ? { selectedMenuItemId } : {}),
      ...(onSelectFeature ? { onSelectFeature } : {}),
      ...(onSelectMenuItem ? { onSelectMenuItem } : {}),
      ...(onToggleCollapsed ? { onToggleCollapsed } : {}),
      ...(planProgress ? { planProgress } : {}),
      ...(planRevealIndex !== undefined && planRevealIndex >= 0 ? { planRevealIndex } : {}),
      ...(onRetryPlanNode ? { onRetryPlanNode } : {}),
    },
  };
}

function runtimeEdgeToFlowEdge(edge: ApplicationMapEdge, selected = false): MapFlowEdge {
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    ...(edge.sourceFeatureId ? { sourceHandle: `feature:${edge.sourceFeatureId}` } : {}),
    ...(edge.sourceMenuItemId ? { sourceHandle: `menu-item:${edge.sourceMenuItemId}` } : {}),
    label: edge.label || RELATION_LABELS[edge.relation],
    type: 'applicationMap',
    reconnectable: true,
    selected,
    className: `application-map-edge application-map-edge--${edge.relation} application-map-edge--status-${
      edge.syncStatus ?? 'in-sync'
    }`,
    data: {
      relation: edge.relation,
      syncStatus: edge.syncStatus ?? 'in-sync',
      presentation: edge.presentation ?? 'page',
    },
  };
}

function implementationResourceToFlowNode(
  surface: Extract<ApplicationMapNodeContract, { kind: 'surface' }>,
  resource: ApplicationMapImplementationResource,
  index: number,
): MapFlowNode {
  return {
    id: `${IMPLEMENTATION_NODE_PREFIX}${resource.id}`,
    type: 'applicationMap',
    position: { x: surface.position.x + 360, y: surface.position.y + index * 144 },
    draggable: false,
    selectable: false,
    deletable: false,
    focusable: false,
    zIndex: 20,
    data: { mapNode: surface, apiCount: 0, implementationResource: resource },
  };
}

function implementationResourceToFlowEdge(
  surfaceId: string,
  featureId: string,
  resourceId: string,
): MapFlowEdge {
  return {
    id: `${IMPLEMENTATION_EDGE_PREFIX}${featureId}:${resourceId}`,
    source: surfaceId,
    sourceHandle: `feature:${featureId}`,
    target: `${IMPLEMENTATION_NODE_PREFIX}${resourceId}`,
    label: '调用',
    type: 'applicationMap',
    reconnectable: false,
    deletable: false,
    selectable: false,
    markerEnd: { ...EDGE_MARKER, color: '#8b5cf6' },
    className: 'application-map-edge application-map-edge--implementation-resource',
    data: { relation: 'custom', syncStatus: 'in-sync' },
  };
}

function toInteractiveFlowEdges(
  runtime: ApplicationMapRuntime,
  edgeIds: readonly (string | undefined)[],
  selectedEdgeId?: string,
): MapFlowEdge[] {
  const seen = new Set<string>();
  return edgeIds.flatMap((edgeId) => {
    if (!edgeId || seen.has(edgeId)) return [];
    seen.add(edgeId);
    const edge = runtime.edgesById.get(edgeId);
    return edge &&
      isRuntimeNodeVisible(runtime, edge.source) &&
      isRuntimeNodeVisible(runtime, edge.target)
      ? [runtimeEdgeToFlowEdge(edge, edge.id === selectedEdgeId)]
      : [];
  });
}

/** Serializes a v1 wire graph at an explicit persistence boundary with the latest local viewport. */
function applicationMapRuntimeToGraphWithViewport(
  runtime: ApplicationMapRuntime,
  viewport: Viewport,
): ApplicationMapGraph {
  const graph = applicationMapRuntimeToGraph(runtime);
  graph.viewport = { ...viewport };
  return graph;
}

function withPersistedApplicationMapViewport(
  runtime: ApplicationMapRuntime,
  viewport: Viewport,
): ApplicationMapRuntime {
  const current = runtime.graphMeta.viewport;
  if (current.x === viewport.x && current.y === viewport.y && current.zoom === viewport.zoom) {
    return runtime;
  }
  return {
    ...runtime,
    graphMeta: {
      ...runtime.graphMeta,
      viewport: { ...viewport },
    },
  };
}

function isSameApplicationMapMutationSnapshot(
  left: ApplicationMapRuntime | undefined,
  right: ApplicationMapRuntime,
): left is ApplicationMapRuntime {
  return Boolean(
    left &&
    left.mutationVersion === right.mutationVersion &&
    left.nodesById === right.nodesById &&
    left.edgesById === right.edgesById &&
    left.nodeOrder === right.nodeOrder &&
    left.edgeOrder === right.edgeOrder,
  );
}

/** Carries a save acknowledgement that arrived while detached work was being prepared. */
function mergeApplicationMapPersistenceState(
  prepared: ApplicationMapRuntime,
  latest: ApplicationMapRuntime,
): ApplicationMapRuntime {
  const withSavedVersion =
    prepared.savedVersion === latest.savedVersion
      ? prepared
      : markApplicationMapRuntimeSaved(prepared, latest.savedVersion);
  return withPersistedApplicationMapViewport(
    withSavedVersion,
    latest.graphMeta.viewport as Viewport,
  );
}

function createDirtyBoundaryRuntime(
  current: ApplicationMapRuntime,
  graph: ApplicationMapGraph,
): ApplicationMapRuntime {
  if (current.mutationVersion === Number.MAX_SAFE_INTEGER) {
    throw new RangeError('Application Map mutation version overflow');
  }
  return createApplicationMapRuntime(graph, {
    mutationVersion: current.mutationVersion + 1,
    savedVersion: current.savedVersion,
  });
}

function patchBatchAffectsOutline(batch: ApplicationMapPatchBatch): boolean {
  return batch.patches.some(
    (patch) =>
      patch.kind === 'node' ||
      patch.kind === 'feature' ||
      (patch.kind === 'graph-meta' &&
        (Object.hasOwn(patch.changes, 'diagnostics') ||
          Object.hasOwn(patch.changes, 'unlinkedResources'))),
  );
}

interface ApplicationMapWorkspaceProps {
  pluginContext: PluginContext;
  tab: WorkbenchViewRenderContext;
  applicationName?: string | undefined;
}

function ApplicationMapWorkspaceInner({
  pluginContext,
  tab,
  applicationName,
}: ApplicationMapWorkspaceProps) {
  const flowStore = useStoreApi<MapFlowNode, MapFlowEdge>();
  const backend = useMemo(() => getPluginBackendAccess(pluginContext), [pluginContext]);
  const feedback = useMemo(() => getPluginFeedbackAccess(pluginContext), [pluginContext]);
  const commandAccess = useMemo(() => getPluginCommandAccess(pluginContext), [pluginContext]);
  const applicationId = backend.applicationId;
  const applicationIdRef = useRef(applicationId);
  applicationIdRef.current = applicationId;
  const [serverState, setServerState] = useState<ApplicationMapState>();
  const [legacyState, setLegacyState] = useState<ApplicationMapStateV1>();
  const [runtime, setRuntime] = useState<ApplicationMapRuntime>();
  const [flowNodes, setFlowNodes] = useState<MapFlowNode[]>([]);
  const [flowEdges, setFlowEdges] = useState<MapFlowEdge[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string>();
  const [selectedFeatureId, setSelectedFeatureId] = useState<string>();
  const [selectedMenuItemId, setSelectedMenuItemId] = useState<string>();
  const [implementationExpanded, setImplementationExpandedState] = useState(false);
  const [planSession, setPlanSession] = useState<ApplicationMapPlanSession>();
  const [planCommitting, setPlanCommitting] = useState(false);
  const [followGeneration, setFollowGeneration] = useState(false);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [layouting, setLayouting] = useState(false);
  const [historyApplying, setHistoryApplying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [interacting, setInteracting] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [remoteUpdateAvailable, setRemoteUpdateAvailable] = useState(false);
  const [error, setError] = useState<string>();
  const [activeTool, setActiveTool] = useState<CanvasToolMode>('select');
  const [zoom, setZoom] = useState(1);
  const [edgeLabelsVisible, setEdgeLabelsVisible] = useState(true);
  const [nodeLod, setNodeLod] = useState<ApplicationMapNodeLod>('full');
  const [baselineDiff, setBaselineDiff] = useState<ApplicationMapBaselineDiffSnapshot>();
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string>();
  const [selectedEdgeId, setSelectedEdgeId] = useState<string>();
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; nodeId: string }>();
  const runtimeRef = useRef<ApplicationMapRuntime | undefined>(undefined);
  const outlineRuntimeRef = useRef<ApplicationMapRuntime | undefined>(undefined);
  const flowNodesRef = useRef<MapFlowNode[]>([]);
  const flowNodeIndexRef = useRef<Map<string, number>>(new Map());
  const selectedNodeIdRef = useRef<string | undefined>(undefined);
  const selectedFeatureIdRef = useRef<string | undefined>(undefined);
  const selectedMenuItemIdRef = useRef<string | undefined>(undefined);
  const implementationExpandedRef = useRef(false);
  const planSessionRef = useRef<ApplicationMapPlanSession | undefined>(undefined);
  const lastFollowedPlanNodeRef = useRef<string | undefined>(undefined);
  const selectFeatureCallbackRef = useRef<(surfaceId: string, featureId: string) => void>(() => {});
  const flowSelectFeature = useCallback((surfaceId: string, featureId: string) => {
    selectFeatureCallbackRef.current(surfaceId, featureId);
  }, []);
  const selectMenuItemCallbackRef = useRef<(menuId: string, menuItemId: string) => void>(() => {});
  const flowSelectMenuItem = useCallback((menuId: string, menuItemId: string) => {
    selectMenuItemCallbackRef.current(menuId, menuItemId);
  }, []);
  const toggleCollapsedCallbackRef = useRef<(surfaceId: string) => void>(() => {});
  const flowToggleCollapsed = useCallback((surfaceId: string) => {
    toggleCollapsedCallbackRef.current(surfaceId);
  }, []);
  const retryPlanNodeCallbackRef = useRef<(surfaceId: string) => void>(() => {});
  const flowRetryPlanNode = useCallback((surfaceId: string) => {
    retryPlanNodeCallbackRef.current(surfaceId);
  }, []);
  const pendingPositionsRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const canvasViewportRef = useRef<Viewport>({ x: 0, y: 0, zoom: 1 });
  const nodeDraggingRef = useRef(false);
  const canvasInteractingRef = useRef(false);
  const zoomRef = useRef(1);
  const edgeLabelsVisibleRef = useRef(true);
  const nodeLodRef = useRef<ApplicationMapNodeLod>('full');
  const hoveredEdgeIdRef = useRef<string | undefined>(undefined);
  const selectedEdgeIdRef = useRef<string | undefined>(undefined);
  const reconnectingEdgeIdRef = useRef<string | undefined>(undefined);
  const connectionPinnedNodeIdsRef = useRef<Set<string>>(new Set());
  const edgeHoverFrameRef = useRef<number | undefined>(undefined);
  const pendingEdgePointerRef = useRef<{ clientX: number; clientY: number } | undefined>(undefined);
  const zoomFrameRef = useRef<number | undefined>(undefined);
  const pendingZoomRef = useRef(1);
  const positionCommitFrameRef = useRef<number | undefined>(undefined);
  const serverStateRef = useRef<ApplicationMapState | undefined>(undefined);
  const legacyStateRef = useRef<ApplicationMapStateV1 | undefined>(undefined);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const activeWriteRequestRef = useRef<object | undefined>(undefined);
  const remoteOperationEpochRef = useRef(0);
  const mountedRef = useRef(true);
  const stageRef = useRef<HTMLDivElement>(null);
  const zoomMenuRef = useRef<HTMLDivElement>(null);
  const flowRef = useRef<ReactFlowInstance<MapFlowNode, MapFlowEdge> | undefined>(undefined);
  const canvasEdgesRef = useRef<ApplicationMapCanvasEdgesHandle | null>(null);
  const edgeIndexRef = useRef<ApplicationMapEdgeSpatialIndex | undefined>(undefined);
  edgeIndexRef.current ??= new ApplicationMapEdgeSpatialIndex();
  const edgeIndex = edgeIndexRef.current;
  const nodeIndexRef = useRef<ApplicationMapNodeSpatialIndex | undefined>(undefined);
  nodeIndexRef.current ??= new ApplicationMapNodeSpatialIndex();
  const nodeIndex = nodeIndexRef.current;
  const apiNodeIdsRef = useRef<Set<string>>(new Set());
  const historyRef = useRef(new ApplicationMapPatchHistory());
  const layoutAbortRef = useRef<AbortController | undefined>(undefined);
  const historyAbortRef = useRef<AbortController | undefined>(undefined);
  const edgeIndexRebuildAbortRef = useRef<AbortController | undefined>(undefined);
  const deferredEdgePositionRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const scanAbortRef = useRef<AbortController | undefined>(undefined);
  const loadGenerationRef = useRef(0);
  const activeLoadRef = useRef<
    { generation: number; reason: 'initial' | 'manual' | 'remote' } | undefined
  >(undefined);
  const baselineDiffAbortRef = useRef<AbortController | undefined>(undefined);
  const baselineDiffIndexRef = useRef<ApplicationMapBaselineDiffIndex | undefined>(undefined);
  const baselineGraphRef = useRef<ApplicationMapGraph | undefined>(undefined);
  const pendingBaselineBatchesRef = useRef<
    Array<{ runtime: ApplicationMapRuntime; batch: ApplicationMapPatchBatch }>
  >([]);
  const onCanvasRuntimeReady = tab.onCanvasRuntimeReady;
  const requestInspectorTab = tab.requestInspectorTab;
  const hasRuntime = runtime !== undefined;

  const replaceFlowNodes = useCallback((next: MapFlowNode[]) => {
    flowNodesRef.current = next;
    flowNodeIndexRef.current = new Map(next.map((node, index) => [node.id, index]));
    setFlowNodes(next);
  }, []);

  const updateFlowSelection = useCallback(
    (previousId?: string, nextId?: string) => {
      if (previousId === nextId) return;
      const flowState = flowStore.getState();
      let changed = false;
      const updateAt = (nodeId: string | undefined, selected: boolean) => {
        if (!nodeId) return;
        const index = flowNodeIndexRef.current.get(nodeId);
        const existing = index === undefined ? undefined : flowNodesRef.current[index];
        if (index === undefined || !existing || existing.selected === selected) return;
        const nextNode = { ...existing, selected };
        // Keep the controlled array identity stable. React Flow's normal
        // selection reducer scans every node; updating its indexed runtime
        // means only the previous and next selection subscribers re-render.
        flowNodesRef.current[index] = nextNode;
        const internal = flowState.nodeLookup.get(nodeId);
        if (internal) {
          const baseZ = existing.zIndex ?? 0;
          flowState.nodeLookup.set(nodeId, {
            ...internal,
            selected,
            internals: {
              ...internal.internals,
              userNode: nextNode,
              z: baseZ + (selected && flowState.elevateNodesOnSelect ? 1_000 : 0),
            },
          });
        }
        changed = true;
      };
      updateAt(previousId, false);
      updateAt(nextId, true);
      if (changed) {
        flowStore.setState({
          nodes: flowNodesRef.current,
          nodeLookup: flowState.nodeLookup,
        });
      }
    },
    [flowStore],
  );

  const updateFlowFeatureSelection = useCallback(
    (surfaceId: string | undefined, featureId: string | undefined) => {
      if (!surfaceId) return;
      const index = flowNodeIndexRef.current.get(surfaceId);
      const existing = index === undefined ? undefined : flowNodesRef.current[index];
      if (index === undefined || !existing || existing.data.selectedFeatureId === featureId) return;
      const nextNode: MapFlowNode = {
        ...existing,
        data: {
          ...existing.data,
          ...(featureId ? { selectedFeatureId: featureId } : { selectedFeatureId: undefined }),
        },
      };
      flowNodesRef.current[index] = nextNode;
      const flowState = flowStore.getState();
      const internal = flowState.nodeLookup.get(surfaceId);
      if (internal) {
        flowState.nodeLookup.set(surfaceId, {
          ...internal,
          internals: { ...internal.internals, userNode: nextNode },
        });
      }
      flowStore.setState({ nodes: flowNodesRef.current, nodeLookup: flowState.nodeLookup });
    },
    [flowStore],
  );

  const updateFlowMenuItemSelection = useCallback(
    (menuId: string | undefined, menuItemId: string | undefined) => {
      if (!menuId) return;
      const index = flowNodeIndexRef.current.get(menuId);
      const existing = index === undefined ? undefined : flowNodesRef.current[index];
      if (index === undefined || !existing || existing.data.selectedMenuItemId === menuItemId)
        return;
      const nextNode: MapFlowNode = {
        ...existing,
        data: {
          ...existing.data,
          ...(menuItemId ? { selectedMenuItemId: menuItemId } : { selectedMenuItemId: undefined }),
        },
      };
      flowNodesRef.current[index] = nextNode;
      const flowState = flowStore.getState();
      const internal = flowState.nodeLookup.get(menuId);
      if (internal) {
        flowState.nodeLookup.set(menuId, {
          ...internal,
          internals: { ...internal.internals, userNode: nextNode },
        });
      }
      flowStore.setState({ nodes: flowNodesRef.current, nodeLookup: flowState.nodeLookup });
    },
    [flowStore],
  );

  const updateTransientFlowPositions = useCallback(
    (changes: NodeChange<MapFlowNode>[]) => {
      const flowState = flowStore.getState();
      let changed = false;
      for (const change of changes) {
        if (change.type !== 'position' || !change.position) continue;
        const index = flowNodeIndexRef.current.get(change.id);
        if (index === undefined) continue;
        const existing = flowNodesRef.current[index];
        if (!existing) continue;
        const nextNode: MapFlowNode = {
          ...existing,
          position: change.position,
          ...(change.dragging === undefined ? {} : { dragging: change.dragging }),
        };
        flowNodesRef.current[index] = nextNode;
        const internal = flowState.nodeLookup.get(change.id);
        if (internal) {
          flowState.nodeLookup.set(change.id, {
            ...internal,
            position: change.position,
            ...(change.dragging === undefined ? {} : { dragging: change.dragging }),
            internals: {
              ...internal.internals,
              positionAbsolute: change.positionAbsolute ?? change.position,
              userNode: nextNode,
            },
          });
        }
        changed = true;
      }
      if (changed) {
        flowStore.setState({
          nodes: flowNodesRef.current,
          nodeLookup: flowState.nodeLookup,
        });
      }
    },
    [flowStore],
  );

  const projectVisibleFlowNodes = useCallback(
    (
      nextRuntime: ApplicationMapRuntime,
      force = false,
      additionalNodeIds: readonly string[] = [],
    ) => {
      const transientPositions =
        nodeDraggingRef.current && !force ? pendingPositionsRef.current : undefined;

      const stage = stageRef.current;
      const width = Math.max(
        1,
        stage?.clientWidth || (typeof window === 'undefined' ? 0 : window.innerWidth) || 1280,
      );
      const height = Math.max(
        1,
        stage?.clientHeight || (typeof window === 'undefined' ? 0 : window.innerHeight) || 800,
      );
      const indexedNodes = nodeIndex.queryViewport(
        canvasViewportRef.current,
        { width, height },
        320,
      );
      const projectedNodes = indexedNodes.filter((node) =>
        isRuntimeNodeVisible(nextRuntime, node.id),
      );
      const projectedIds = new Set(projectedNodes.map((node) => node.id));
      const appendNode = (nodeId: string | undefined) => {
        if (!nodeId || projectedIds.has(nodeId) || !isRuntimeNodeVisible(nextRuntime, nodeId)) {
          return;
        }
        const node = nextRuntime.nodesById.get(nodeId);
        if (!node) return;
        projectedIds.add(nodeId);
        projectedNodes.push(node);
      };
      appendNode(selectedNodeIdRef.current);
      for (const nodeId of transientPositions?.keys() ?? []) appendNode(nodeId);
      for (const nodeId of connectionPinnedNodeIdsRef.current) appendNode(nodeId);
      for (const edgeId of [
        hoveredEdgeIdRef.current,
        selectedEdgeIdRef.current,
        reconnectingEdgeIdRef.current,
      ]) {
        const edge = edgeId ? nextRuntime.edgesById.get(edgeId) : undefined;
        if (edge) {
          appendNode(edge.source);
          appendNode(edge.target);
        }
      }
      for (const nodeId of additionalNodeIds) appendNode(nodeId);

      const current = flowNodesRef.current;
      let changed = false;
      const next = projectedNodes.map((indexedNode, nextIndex) => {
        const mapNode = nextRuntime.nodesById.get(indexedNode.id);
        if (!mapNode) return undefined;
        const currentIndex = flowNodeIndexRef.current.get(mapNode.id);
        const existing = currentIndex === undefined ? undefined : current[currentIndex];
        const selected = mapNode.id === selectedNodeIdRef.current;
        const selectedFeatureForNode = selected ? selectedFeatureIdRef.current : undefined;
        const selectedMenuItemForNode = selected ? selectedMenuItemIdRef.current : undefined;
        const apiCount = nextRuntime.apiCallCountByNodeId.get(mapNode.id) ?? 0;
        const boundApiCount = getBoundImplementationResourceCount(nextRuntime, mapNode);
        const planProgress = planSessionRef.current?.nodeStates[mapNode.id];
        const planNodeOrderIndex = planSessionRef.current?.nodeOrder.indexOf(mapNode.id);
        const planRevealIndex =
          planNodeOrderIndex !== undefined && planNodeOrderIndex >= 0
            ? planNodeOrderIndex
            : undefined;
        const transientPosition = transientPositions?.get(mapNode.id);
        const position = transientPosition ?? mapNode.position;
        if (
          existing &&
          existing.data.mapNode === mapNode &&
          existing.data.apiCount === apiCount &&
          existing.data.boundApiCount === boundApiCount &&
          existing.data.selectedFeatureId === selectedFeatureForNode &&
          existing.data.selectedMenuItemId === selectedMenuItemForNode &&
          existing.data.onSelectFeature === flowSelectFeature &&
          existing.data.onSelectMenuItem === flowSelectMenuItem &&
          existing.data.onToggleCollapsed === flowToggleCollapsed &&
          existing.data.planProgress === planProgress &&
          existing.data.planRevealIndex === planRevealIndex &&
          existing.data.onRetryPlanNode === flowRetryPlanNode &&
          existing.position.x === position.x &&
          existing.position.y === position.y &&
          existing.selected === selected &&
          (existing.dragging !== true || transientPosition !== undefined)
        ) {
          if (currentIndex !== nextIndex) changed = true;
          return existing;
        }
        changed = true;
        const nextNode = runtimeNodeToFlowNode(
          nextRuntime,
          mapNode,
          selectedNodeIdRef.current,
          selectedFeatureForNode,
          selectedMenuItemForNode,
          flowSelectFeature,
          flowSelectMenuItem,
          flowToggleCollapsed,
          planProgress,
          planRevealIndex,
          flowRetryPlanNode,
        );
        return transientPosition
          ? { ...nextNode, position: transientPosition, dragging: existing?.dragging ?? true }
          : nextNode;
      });
      const completeNext = next.filter((node): node is MapFlowNode => Boolean(node));
      if (completeNext.length !== projectedNodes.length) changed = true;
      if (implementationExpandedRef.current) {
        const surface = selectedNodeIdRef.current
          ? nextRuntime.nodesById.get(selectedNodeIdRef.current)
          : undefined;
        const feature =
          surface?.kind === 'surface'
            ? surface.features.find((item) => item.id === selectedFeatureIdRef.current)
            : undefined;
        const resourceIds = new Set(
          feature?.observed?.evidence
            ?.filter((item) => item.role === 'api' && item.refId)
            .map((item) => item.refId!) ?? [],
        );
        if (surface?.kind === 'surface') {
          for (const [index, resource] of nextRuntime.graphMeta.implementationResources
            .filter((item) => resourceIds.has(item.id))
            .entries()) {
            const transient = implementationResourceToFlowNode(surface, resource, index);
            const existingIndex = flowNodeIndexRef.current.get(transient.id);
            const existing = existingIndex === undefined ? undefined : current[existingIndex];
            completeNext.push(
              existing &&
                existing.data.implementationResource === resource &&
                existing.data.mapNode === surface &&
                existing.position.x === transient.position.x &&
                existing.position.y === transient.position.y
                ? existing
                : transient,
            );
          }
        }
      }
      if (completeNext.length !== current.length) changed = true;
      if (!changed) return false;
      replaceFlowNodes(completeNext);
      return true;
    },
    [
      flowRetryPlanNode,
      flowSelectFeature,
      flowSelectMenuItem,
      flowToggleCollapsed,
      nodeIndex,
      replaceFlowNodes,
    ],
  );

  const refreshInteractiveFlowEdges = useCallback(
    (nextRuntime?: ApplicationMapRuntime) => {
      const current = nextRuntime ?? runtimeRef.current;
      if (!current) {
        hoveredEdgeIdRef.current = undefined;
        selectedEdgeIdRef.current = undefined;
        setHoveredEdgeId(undefined);
        setSelectedEdgeId(undefined);
        setFlowEdges([]);
        return;
      }
      const isAvailable = (edgeId?: string) => {
        if (!edgeId) return false;
        const edge = current.edgesById.get(edgeId);
        return Boolean(
          edge &&
          isRuntimeNodeVisible(current, edge.source) &&
          isRuntimeNodeVisible(current, edge.target),
        );
      };
      if (!isAvailable(hoveredEdgeIdRef.current)) {
        hoveredEdgeIdRef.current = undefined;
        setHoveredEdgeId(undefined);
      }
      if (!isAvailable(selectedEdgeIdRef.current)) {
        selectedEdgeIdRef.current = undefined;
        setSelectedEdgeId(undefined);
      }
      const interactiveEdgeIds = [
        hoveredEdgeIdRef.current,
        selectedEdgeIdRef.current,
        reconnectingEdgeIdRef.current,
      ];
      const interactiveEdges = interactiveEdgeIds.flatMap((edgeId) => {
        const edge = edgeId ? current.edgesById.get(edgeId) : undefined;
        return edge ? [edge] : [];
      });
      projectVisibleFlowNodes(
        current,
        false,
        interactiveEdges.flatMap((edge) => [edge.source, edge.target]),
      );
      const nextEdges = toInteractiveFlowEdges(
        current,
        interactiveEdgeIds,
        selectedEdgeIdRef.current,
      ).filter(
        (edge) =>
          flowNodeIndexRef.current.has(edge.source) && flowNodeIndexRef.current.has(edge.target),
      );
      if (implementationExpandedRef.current) {
        const surface = selectedNodeIdRef.current
          ? current.nodesById.get(selectedNodeIdRef.current)
          : undefined;
        const feature =
          surface?.kind === 'surface'
            ? surface.features.find((item) => item.id === selectedFeatureIdRef.current)
            : undefined;
        const resourceIds = new Set([
          ...(feature?.implementationResourceIds ?? []),
          ...(feature?.observed?.evidence
            ?.filter((item) => item.role === 'api' && item.refId)
            .map((item) => item.refId!) ?? []),
        ]);
        if (surface?.kind === 'surface' && feature) {
          for (const resource of current.graphMeta.implementationResources) {
            if (resourceIds.has(resource.id)) {
              nextEdges.push(implementationResourceToFlowEdge(surface.id, feature.id, resource.id));
            }
          }
        }
      }
      setFlowEdges(nextEdges);
      canvasEdgesRef.current?.redraw();
    },
    [projectVisibleFlowNodes],
  );

  const applySelectedEdgeId = useCallback(
    (edgeId?: string) => {
      if (selectedEdgeIdRef.current === edgeId) return;
      selectedEdgeIdRef.current = edgeId;
      setSelectedEdgeId(edgeId);
      refreshInteractiveFlowEdges();
    },
    [refreshInteractiveFlowEdges],
  );

  const applyHoveredEdgeId = useCallback(
    (edgeId?: string) => {
      if (hoveredEdgeIdRef.current === edgeId) return;
      hoveredEdgeIdRef.current = edgeId;
      setHoveredEdgeId(edgeId);
      refreshInteractiveFlowEdges();
    },
    [refreshInteractiveFlowEdges],
  );

  const applySelectedNodeId = useCallback(
    (nodeId?: string) => {
      const previousId = selectedNodeIdRef.current;
      const hadExpandedImplementation = implementationExpandedRef.current;
      if (selectedFeatureIdRef.current) {
        selectedFeatureIdRef.current = undefined;
        implementationExpandedRef.current = false;
        setSelectedFeatureId(undefined);
        setImplementationExpandedState(false);
        updateFlowFeatureSelection(previousId, undefined);
      }
      if (selectedMenuItemIdRef.current) {
        selectedMenuItemIdRef.current = undefined;
        setSelectedMenuItemId(undefined);
        updateFlowMenuItemSelection(previousId, undefined);
      }
      selectedNodeIdRef.current = nodeId;
      setSelectedNodeId(nodeId);
      updateFlowSelection(previousId, nodeId);
      if (nodeId) applySelectedEdgeId(undefined);
      if (hadExpandedImplementation && runtimeRef.current) {
        refreshInteractiveFlowEdges(runtimeRef.current);
      }
    },
    [
      applySelectedEdgeId,
      refreshInteractiveFlowEdges,
      updateFlowFeatureSelection,
      updateFlowMenuItemSelection,
      updateFlowSelection,
    ],
  );

  const selectFeature = useCallback(
    (surfaceId: string, featureId: string) => {
      const current = runtimeRef.current;
      const surface = current?.nodesById.get(surfaceId);
      if (
        !current ||
        surface?.kind !== 'surface' ||
        !surface.features.some((item) => item.id === featureId)
      ) {
        return;
      }
      const previousSurfaceId = selectedNodeIdRef.current;
      const hadExpandedImplementation = implementationExpandedRef.current;
      if (previousSurfaceId !== surfaceId) {
        updateFlowSelection(previousSurfaceId, surfaceId);
        updateFlowFeatureSelection(previousSurfaceId, undefined);
        updateFlowMenuItemSelection(previousSurfaceId, undefined);
        selectedNodeIdRef.current = surfaceId;
        setSelectedNodeId(surfaceId);
      }
      selectedMenuItemIdRef.current = undefined;
      setSelectedMenuItemId(undefined);
      selectedFeatureIdRef.current = featureId;
      implementationExpandedRef.current = false;
      setSelectedFeatureId(featureId);
      setImplementationExpandedState(false);
      updateFlowFeatureSelection(surfaceId, featureId);
      applySelectedEdgeId(undefined);
      if (hadExpandedImplementation) refreshInteractiveFlowEdges(current);
      requestInspectorTab?.(APPLICATION_MAP_INSPECTOR_ID);
    },
    [
      applySelectedEdgeId,
      refreshInteractiveFlowEdges,
      requestInspectorTab,
      updateFlowFeatureSelection,
      updateFlowMenuItemSelection,
      updateFlowSelection,
    ],
  );
  selectFeatureCallbackRef.current = selectFeature;

  const selectMenuItem = useCallback(
    (menuId: string, menuItemId: string) => {
      const current = runtimeRef.current;
      const menu = current?.nodesById.get(menuId);
      if (!current || menu?.kind !== 'menu' || !menu.items.some((item) => item.id === menuItemId)) {
        return;
      }
      const previousNodeId = selectedNodeIdRef.current;
      const hadExpandedImplementation = implementationExpandedRef.current;
      if (previousNodeId !== menuId) {
        updateFlowSelection(previousNodeId, menuId);
        updateFlowFeatureSelection(previousNodeId, undefined);
        updateFlowMenuItemSelection(previousNodeId, undefined);
        selectedNodeIdRef.current = menuId;
        setSelectedNodeId(menuId);
      }
      selectedFeatureIdRef.current = undefined;
      selectedMenuItemIdRef.current = menuItemId;
      implementationExpandedRef.current = false;
      setSelectedFeatureId(undefined);
      setSelectedMenuItemId(menuItemId);
      setImplementationExpandedState(false);
      updateFlowMenuItemSelection(menuId, menuItemId);
      applySelectedEdgeId(undefined);
      if (hadExpandedImplementation) refreshInteractiveFlowEdges(current);
      requestInspectorTab?.(APPLICATION_MAP_INSPECTOR_ID);
    },
    [
      applySelectedEdgeId,
      refreshInteractiveFlowEdges,
      requestInspectorTab,
      updateFlowFeatureSelection,
      updateFlowMenuItemSelection,
      updateFlowSelection,
    ],
  );
  selectMenuItemCallbackRef.current = selectMenuItem;

  const markDirty = useCallback((next: boolean) => {
    dirtyRef.current = next;
    setDirty(next);
  }, []);

  const bumpHistory = useCallback(() => setHistoryVersion((value) => value + 1), []);

  const cancelPendingLayout = useCallback(() => {
    const pending = layoutAbortRef.current;
    if (!pending) return;
    layoutAbortRef.current = undefined;
    pending.abort();
    if (mountedRef.current) setLayouting(false);
  }, []);

  const cancelPendingHistory = useCallback(() => {
    const pending = historyAbortRef.current;
    if (!pending) return;
    historyAbortRef.current = undefined;
    pending.abort();
    if (mountedRef.current) setHistoryApplying(false);
  }, []);

  const invalidatePendingLoadForLocalInteraction = useCallback(() => {
    const activeLoad = activeLoadRef.current;
    if (!activeLoad) return;
    loadGenerationRef.current += 1;
    activeLoadRef.current = undefined;
    setLoading(false);
    if (activeLoad.reason === 'remote') setRemoteUpdateAvailable(true);
  }, []);

  const initializeBaselineDiff = useCallback(
    (nextRuntime: ApplicationMapRuntime, baselineGraph?: ApplicationMapGraph) => {
      baselineDiffAbortRef.current?.abort();
      baselineGraphRef.current = baselineGraph;
      baselineDiffIndexRef.current = undefined;
      pendingBaselineBatchesRef.current = [];
      setBaselineDiff(undefined);
      if (!baselineGraph) return;
      const controller = new AbortController();
      baselineDiffAbortRef.current = controller;
      void diffApplicationMapRuntimeAgainstGraphAsync(baselineGraph, nextRuntime, controller.signal)
        .then(async (diff) => {
          if (
            controller.signal.aborted ||
            !mountedRef.current ||
            baselineGraphRef.current !== baselineGraph
          ) {
            return;
          }
          const index = await ApplicationMapBaselineDiffIndex.createAsync(baselineGraph, diff, {
            signal: controller.signal,
            currentRuntime: nextRuntime,
          });
          // Commits made while the worker or cooperative index preparation is
          // running stay in the queue. Drain detached batches until a
          // synchronous empty check succeeds, then publish the tracker once.
          while (pendingBaselineBatchesRef.current.length > 0) {
            const pendingBatches = pendingBaselineBatchesRef.current;
            pendingBaselineBatchesRef.current = [];
            for (const pending of pendingBatches) {
              await index.applyAsync(pending.runtime, pending.batch, {
                signal: controller.signal,
              });
            }
          }
          if (
            controller.signal.aborted ||
            !mountedRef.current ||
            baselineGraphRef.current !== baselineGraph
          ) {
            return;
          }
          baselineDiffIndexRef.current = index;
          setBaselineDiff(index.snapshot());
        })
        .catch((nextError: unknown) => {
          if ((nextError as { name?: string }).name !== 'AbortError' && mountedRef.current) {
            setError(nextError instanceof Error ? nextError.message : String(nextError));
          }
        })
        .finally(() => {
          if (baselineDiffAbortRef.current === controller) {
            baselineDiffAbortRef.current = undefined;
          }
        });
    },
    [],
  );

  const replaceFlowFromRuntime = useCallback(
    (nextRuntime: ApplicationMapRuntime) => {
      const selected = selectedNodeIdRef.current;
      if (selected && !isRuntimeNodeVisible(nextRuntime, selected)) {
        selectedNodeIdRef.current = undefined;
        setSelectedNodeId(undefined);
      }
      const nextViewport = nextRuntime.graphMeta.viewport as Viewport;
      canvasViewportRef.current = nextViewport;
      canvasEdgesRef.current?.setTransientNodePositions(undefined);
      canvasEdgesRef.current?.setViewport(nextViewport);
      void flowRef.current?.setViewport(nextViewport);
      resetApplicationMapApiNodeIds(apiNodeIdsRef.current, nextRuntime);
      resetApplicationMapNodeSpatialIndex(nodeIndex, nextRuntime);
      projectVisibleFlowNodes(nextRuntime, true);
      hoveredEdgeIdRef.current = undefined;
      selectedEdgeIdRef.current = undefined;
      setHoveredEdgeId(undefined);
      setSelectedEdgeId(undefined);
      setFlowEdges([]);
      resetApplicationMapEdgeSpatialIndex(edgeIndex, nextRuntime);
      canvasEdgesRef.current?.redraw();
    },
    [edgeIndex, nodeIndex, projectVisibleFlowNodes],
  );

  const publishRuntime = useCallback(
    (nextRuntime: ApplicationMapRuntime) => {
      runtimeRef.current = nextRuntime;
      setRuntime(nextRuntime);
      markDirty(isApplicationMapRuntimeDirty(nextRuntime));
    },
    [markDirty],
  );

  const publishTransientEdgePositions = useCallback(() => {
    const deferred = deferredEdgePositionRef.current;
    const dragging = nodeDraggingRef.current ? pendingPositionsRef.current : undefined;
    if (deferred.size === 0) {
      canvasEdgesRef.current?.setTransientNodePositions(
        dragging && dragging.size > 0 ? dragging : undefined,
      );
      return;
    }
    if (!dragging || dragging.size === 0) {
      canvasEdgesRef.current?.setTransientNodePositions(deferred);
      return;
    }
    const combined = new Map(deferred);
    for (const [nodeId, position] of dragging) combined.set(nodeId, position);
    canvasEdgesRef.current?.setTransientNodePositions(combined);
  }, []);

  const cancelPendingEdgeIndexRebuild = useCallback(() => {
    const pending = edgeIndexRebuildAbortRef.current;
    if (!pending) return;
    edgeIndexRebuildAbortRef.current = undefined;
    pending.abort();
  }, []);

  const scheduleEdgeIndexRebuild = useCallback(
    (nextRuntime: ApplicationMapRuntime, batch: ApplicationMapPatchBatch) => {
      cancelPendingEdgeIndexRebuild();
      for (const patch of batch.patches) {
        if (patch.kind === 'position') {
          const node = nextRuntime.nodesById.get(patch.nodeId);
          if (node) deferredEdgePositionRef.current.set(node.id, node.position);
        } else if (patch.kind === 'node' && patch.action === 'upsert') {
          const indexed = edgeIndex.getNode(patch.node.id);
          const node = nextRuntime.nodesById.get(patch.node.id);
          if (
            indexed &&
            node &&
            (indexed.position.x !== node.position.x || indexed.position.y !== node.position.y)
          ) {
            deferredEdgePositionRef.current.set(node.id, node.position);
          }
        } else if (patch.kind === 'node' && patch.action === 'remove') {
          deferredEdgePositionRef.current.delete(patch.nodeId);
        }
      }
      publishTransientEdgePositions();

      const controller = new AbortController();
      edgeIndexRebuildAbortRef.current = controller;
      void prepareApplicationMapEdgeSpatialIndex(nextRuntime, edgeIndex.cellSize, {
        signal: controller.signal,
        chunkSize: 32,
        yieldControl: yieldApplicationMapEdgeIndexWork,
      })
        .then((preparedIndex) => {
          const latest = runtimeRef.current;
          if (
            controller.signal.aborted ||
            !mountedRef.current ||
            !isSameApplicationMapMutationSnapshot(latest, nextRuntime)
          ) {
            return;
          }
          edgeIndex.replaceWith(preparedIndex);
          deferredEdgePositionRef.current.clear();
          publishTransientEdgePositions();
          canvasEdgesRef.current?.redraw();
        })
        .catch((nextError: unknown) => {
          if ((nextError as { name?: string }).name !== 'AbortError' && mountedRef.current) {
            setError(nextError instanceof Error ? nextError.message : String(nextError));
          }
        })
        .finally(() => {
          if (edgeIndexRebuildAbortRef.current === controller) {
            edgeIndexRebuildAbortRef.current = undefined;
          }
        });
    },
    [cancelPendingEdgeIndexRebuild, edgeIndex, publishTransientEdgePositions],
  );

  const syncOrRebuildEdgeIndex = useCallback(
    (
      previousRuntime: ApplicationMapRuntime,
      nextRuntime: ApplicationMapRuntime,
      batch: ApplicationMapPatchBatch,
    ) => {
      const alreadyRebuilding = edgeIndexRebuildAbortRef.current !== undefined;
      if (
        !alreadyRebuilding &&
        syncApplicationMapPatchesToEdgeIndex(edgeIndex, previousRuntime, nextRuntime, batch)
      ) {
        return;
      }
      scheduleEdgeIndexRebuild(nextRuntime, batch);
    },
    [edgeIndex, scheduleEdgeIndexRebuild],
  );

  const adoptPreparedEdgeIndex = useCallback(
    (preparedIndex: ApplicationMapEdgeSpatialIndex) => {
      cancelPendingEdgeIndexRebuild();
      edgeIndex.replaceWith(preparedIndex);
      deferredEdgePositionRef.current.clear();
      publishTransientEdgePositions();
    },
    [cancelPendingEdgeIndexRebuild, edgeIndex, publishTransientEdgePositions],
  );

  const installRuntime = useCallback(
    (
      nextRuntime: ApplicationMapRuntime,
      resetHistory = true,
      nextBaselineGraph = baselineGraphRef.current,
    ) => {
      cancelPendingLayout();
      cancelPendingHistory();
      cancelPendingEdgeIndexRebuild();
      deferredEdgePositionRef.current.clear();
      pendingPositionsRef.current = new Map();
      outlineRuntimeRef.current = nextRuntime;
      publishRuntime(nextRuntime);
      replaceFlowFromRuntime(nextRuntime);
      initializeBaselineDiff(nextRuntime, nextBaselineGraph);
      if (resetHistory) {
        historyRef.current.clear();
        bumpHistory();
      }
    },
    [
      bumpHistory,
      cancelPendingEdgeIndexRebuild,
      cancelPendingHistory,
      cancelPendingLayout,
      initializeBaselineDiff,
      publishRuntime,
      replaceFlowFromRuntime,
    ],
  );

  const applyPlanSession = useCallback(
    (session: ApplicationMapPlanSession) => {
      if (!applicationId || session.applicationId !== applicationId) return;
      planSessionRef.current = session;
      setPlanSession(session);
      if (session.status === 'discarded') {
        const official = serverStateRef.current;
        if (official) {
          installRuntime(
            createApplicationMapRuntime(official.draft),
            true,
            official.baseline?.graph,
          );
        }
        return;
      }
      installRuntime(
        createApplicationMapRuntime(session.proposal),
        true,
        serverStateRef.current?.baseline?.graph,
      );
    },
    [applicationId, installRuntime],
  );

  const fitApplicationMap = useCallback((duration = 220) => {
    const current = runtimeRef.current;
    const instance = flowRef.current;
    if (!current || !instance) return;
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const nodeId of current.nodeOrder) {
      if (!isRuntimeNodeVisible(current, nodeId)) continue;
      const node = current.nodesById.get(nodeId);
      if (!node) continue;
      const size = getApplicationMapNodeSize(node);
      minX = Math.min(minX, node.position.x);
      minY = Math.min(minY, node.position.y);
      maxX = Math.max(maxX, node.position.x + size.width);
      maxY = Math.max(maxY, node.position.y + size.height);
    }
    if (!Number.isFinite(minX)) return;
    void instance.fitBounds(
      {
        x: minX,
        y: minY,
        width: Math.max(APPLICATION_MAP_NODE_WIDTH, maxX - minX),
        height: Math.max(APPLICATION_MAP_NODE_HEIGHT, maxY - minY),
      },
      { padding: 0.18, duration },
    );
  }, []);

  const syncFlowForBatch = useCallback(
    (
      _previousRuntime: ApplicationMapRuntime,
      nextRuntime: ApplicationMapRuntime,
      _batch: ApplicationMapPatchBatch,
    ) => {
      projectVisibleFlowNodes(nextRuntime, true);
    },
    [projectVisibleFlowNodes],
  );

  const commitRuntimeBatch = useCallback(
    (batch: ApplicationMapPatchBatch, options: { record?: boolean } = {}) => {
      const current = runtimeRef.current;
      if (!current || batch.patches.length === 0) return false;
      cancelPendingHistory();
      const record = options.record !== false;
      const result = record
        ? historyRef.current.commit(current, batch)
        : applyApplicationMapPatchBatch(current, batch);
      if (!result.changed) return false;
      invalidatePendingLoadForLocalInteraction();
      const appliedBatch = result.change?.forward ?? batch;
      if (patchBatchAffectsOutline(appliedBatch)) outlineRuntimeRef.current = result.runtime;
      syncApplicationMapApiNodeIds(apiNodeIdsRef.current, result.runtime, appliedBatch);
      syncOrRebuildEdgeIndex(current, result.runtime, appliedBatch);
      syncApplicationMapPatchesToNodeIndex(nodeIndex, current, result.runtime, appliedBatch);
      const selected = selectedNodeIdRef.current;
      if (selected && !isRuntimeNodeVisible(result.runtime, selected)) {
        applySelectedNodeId(undefined);
      }
      const baselineIndex = baselineDiffIndexRef.current;
      if (baselineIndex) {
        baselineIndex.apply(result.runtime, appliedBatch);
        setBaselineDiff(baselineIndex.snapshot());
      } else if (baselineGraphRef.current) {
        const baselineController = baselineDiffAbortRef.current;
        if (baselineController && !baselineController.signal.aborted) {
          pendingBaselineBatchesRef.current.push({ runtime: result.runtime, batch: appliedBatch });
        } else {
          initializeBaselineDiff(result.runtime, baselineGraphRef.current);
        }
      }
      syncFlowForBatch(current, result.runtime, appliedBatch);
      publishRuntime(result.runtime);
      refreshInteractiveFlowEdges(result.runtime);
      canvasEdgesRef.current?.redraw();
      if (record) bumpHistory();
      return true;
    },
    [
      bumpHistory,
      cancelPendingHistory,
      initializeBaselineDiff,
      invalidatePendingLoadForLocalInteraction,
      nodeIndex,
      applySelectedNodeId,
      publishRuntime,
      refreshInteractiveFlowEdges,
      syncOrRebuildEdgeIndex,
      syncFlowForBatch,
    ],
  );

  const loadServer = useCallback(
    async (reason: 'initial' | 'manual' | 'remote' = 'manual') => {
      const loadGeneration = ++loadGenerationRef.current;
      const runtimeAtLoadStart = runtimeRef.current;
      remoteOperationEpochRef.current += 1;
      activeWriteRequestRef.current = undefined;
      savingRef.current = false;
      setSaving(false);
      scanAbortRef.current?.abort();
      scanAbortRef.current = undefined;
      setScanning(false);
      cancelPendingLayout();
      cancelPendingHistory();
      if (!applicationId) {
        setLoading(false);
        setError('当前 Shell 没有 applicationId，无法打开应用地图。');
        return;
      }
      activeLoadRef.current = { generation: loadGeneration, reason };
      setLoading(true);
      setError(undefined);
      try {
        const nextState = await loadApplicationMap(pluginContext, applicationId);
        if (!mountedRef.current || loadGenerationRef.current !== loadGeneration) return;
        const latestRuntime = runtimeRef.current;
        const previewSession = planSessionRef.current;
        if (
          latestRuntime &&
          previewSession &&
          previewSession.applicationId === applicationId &&
          previewSession.status !== 'discarded' &&
          !isLegacyApplicationMapState(nextState)
        ) {
          legacyStateRef.current = undefined;
          setLegacyState(undefined);
          serverStateRef.current = nextState;
          setServerState(nextState);
          initializeBaselineDiff(latestRuntime, nextState.baseline?.graph);
          setConflict(false);
          setRemoteUpdateAvailable(nextState.revision !== previewSession.baseRevision);
          return;
        }
        if (
          (runtimeAtLoadStart &&
            !isSameApplicationMapMutationSnapshot(latestRuntime, runtimeAtLoadStart)) ||
          (!runtimeAtLoadStart && latestRuntime)
        ) {
          activeLoadRef.current = undefined;
          setRemoteUpdateAvailable(true);
          feedback.notifications?.info?.('加载期间本地地图已修改，已保留本地草稿');
          return;
        }
        if (isLegacyApplicationMapState(nextState)) {
          legacyStateRef.current = nextState;
          setLegacyState(nextState);
          serverStateRef.current = undefined;
          setServerState(undefined);
          runtimeRef.current = undefined;
          outlineRuntimeRef.current = undefined;
          setRuntime(undefined);
          replaceFlowNodes([]);
          nodeIndex.reset([]);
          edgeIndex.reset([], []);
          historyRef.current.clear();
          applySelectedNodeId(undefined);
          setBaselineDiff(undefined);
          setConflict(false);
          setRemoteUpdateAvailable(false);
          return;
        }
        legacyStateRef.current = undefined;
        setLegacyState(undefined);
        serverStateRef.current = nextState;
        setServerState(nextState);
        installRuntime(
          createApplicationMapRuntime(nextState.draft),
          true,
          nextState.baseline?.graph,
        );
        setConflict(false);
        setRemoteUpdateAvailable(false);
        if (reason !== 'initial') feedback.notifications?.success?.('已加载服务器上的最新应用地图');
      } catch (nextError) {
        if (!mountedRef.current || loadGenerationRef.current !== loadGeneration) return;
        setError(nextError instanceof Error ? nextError.message : String(nextError));
      } finally {
        if (mountedRef.current && loadGenerationRef.current === loadGeneration) {
          if (activeLoadRef.current?.generation === loadGeneration) {
            activeLoadRef.current = undefined;
          }
          setLoading(false);
        }
      }
    },
    [
      applicationId,
      cancelPendingHistory,
      cancelPendingLayout,
      feedback.notifications,
      applySelectedNodeId,
      edgeIndex,
      initializeBaselineDiff,
      installRuntime,
      nodeIndex,
      pluginContext,
      replaceFlowNodes,
    ],
  );

  const loadServerRef = useRef(loadServer);
  loadServerRef.current = loadServer;

  useEffect(() => {
    mountedRef.current = true;
    void loadServerRef.current('initial');
    return () => {
      mountedRef.current = false;
      loadGenerationRef.current += 1;
      remoteOperationEpochRef.current += 1;
      activeLoadRef.current = undefined;
      activeWriteRequestRef.current = undefined;
      savingRef.current = false;
      scanAbortRef.current?.abort();
      clearApplicationMapEditorSnapshot(applicationId);
    };
  }, [applicationId]);

  useEffect(() => {
    if (!applicationId) return undefined;
    const syncPublishedPlan = (updatedApplicationId: string) => {
      if (updatedApplicationId !== applicationId) return;
      const session = getPublishedApplicationMapPlanSession(applicationId);
      if (session) applyPlanSession(session);
    };
    syncPublishedPlan(applicationId);
    return subscribePublishedApplicationMapPlanSession(syncPublishedPlan);
  }, [applicationId, applyPlanSession]);

  const save = useCallback(async (): Promise<ApplicationMapState | undefined> => {
    if (planSessionRef.current && planSessionRef.current.status !== 'discarded') {
      feedback.notifications?.info?.('AI 规划仍在临时方案中，请先暂存并确认后再写入正式地图');
      return undefined;
    }
    const currentRuntime = runtimeRef.current;
    const currentState = serverStateRef.current;
    if (
      !applicationId ||
      applicationIdRef.current !== applicationId ||
      !currentRuntime ||
      !currentState ||
      activeLoadRef.current ||
      savingRef.current ||
      layoutAbortRef.current ||
      historyAbortRef.current ||
      conflict
    )
      return undefined;
    const savingVersion = currentRuntime.mutationVersion;
    const savingViewport = { ...canvasViewportRef.current };
    const savingGraph = applicationMapRuntimeToGraphWithViewport(currentRuntime, savingViewport);
    const operationEpoch = remoteOperationEpochRef.current;
    const writeRequest = {};
    activeWriteRequestRef.current = writeRequest;
    savingRef.current = true;
    setSaving(true);
    setError(undefined);
    try {
      const nextState = await saveApplicationMapDraft(
        pluginContext,
        applicationId,
        currentState.revision,
        savingGraph,
      );
      if (
        !mountedRef.current ||
        activeWriteRequestRef.current !== writeRequest ||
        remoteOperationEpochRef.current !== operationEpoch ||
        applicationIdRef.current !== applicationId
      ) {
        return undefined;
      }
      serverStateRef.current = nextState;
      setServerState(nextState);
      const latest = runtimeRef.current;
      if (latest && latest.mutationVersion >= savingVersion) {
        publishRuntime(
          withPersistedApplicationMapViewport(
            markApplicationMapRuntimeSaved(latest, savingVersion),
            savingViewport,
          ),
        );
      }
      setConflict(false);
      return nextState;
    } catch (nextError) {
      if (
        !mountedRef.current ||
        activeWriteRequestRef.current !== writeRequest ||
        remoteOperationEpochRef.current !== operationEpoch ||
        applicationIdRef.current !== applicationId
      ) {
        return undefined;
      }
      if (isApplicationMapRevisionConflict(nextError)) {
        setConflict(true);
        setError('服务器地图已更新，自动保存已暂停。本地草稿不会被覆盖。');
      } else {
        setError(nextError instanceof Error ? nextError.message : String(nextError));
      }
      return undefined;
    } finally {
      if (activeWriteRequestRef.current === writeRequest) {
        activeWriteRequestRef.current = undefined;
        savingRef.current = false;
        if (mountedRef.current) setSaving(false);
      }
    }
  }, [applicationId, conflict, feedback.notifications, pluginContext, publishRuntime]);

  useEffect(() => {
    if (
      !dirty ||
      conflict ||
      saving ||
      loading ||
      interacting ||
      layouting ||
      historyApplying ||
      (planSession && planSession.status !== 'discarded')
    )
      return undefined;
    const timer = window.setTimeout(() => void save(), 1000);
    return () => window.clearTimeout(timer);
  }, [
    conflict,
    dirty,
    historyApplying,
    interacting,
    layouting,
    loading,
    planSession,
    runtime?.mutationVersion,
    save,
    saving,
  ]);

  const scan = useCallback(async () => {
    if (!applicationId || !runtimeRef.current || scanning) return;
    invalidatePendingLoadForLocalInteraction();
    cancelPendingLayout();
    cancelPendingHistory();
    scanAbortRef.current?.abort();
    const controller = new AbortController();
    scanAbortRef.current = controller;
    setScanning(true);
    setError(undefined);
    try {
      const rawGraph = await scanApplicationMap(pluginContext, {
        applicationId,
        applicationName:
          applicationName ?? runtimeRef.current.graphMeta.name.replace(/\s*·\s*应用地图$/, ''),
        layout: false,
      });
      const scanned = await layoutApplicationMapGraphAsync(
        rawGraph,
        'horizontal',
        controller.signal,
      );
      if (controller.signal.aborted || !mountedRef.current) return;
      const currentRuntime = runtimeRef.current;
      if (!currentRuntime) return;
      const currentGraph = applicationMapRuntimeToGraphWithViewport(
        currentRuntime,
        canvasViewportRef.current,
      );
      const next =
        currentRuntime.nodeOrder.length === 0
          ? scanned
          : mergeObservedApplicationMap(currentGraph, scanned);
      installRuntime(createDirtyBoundaryRuntime(currentRuntime, next));
      feedback.notifications?.success?.(
        `扫描完成：${next.nodes.length} 个节点，${next.diagnostics.length} 条诊断`,
      );
      requestAnimationFrame(() => fitApplicationMap(260));
    } catch (nextError) {
      if ((nextError as { name?: string }).name !== 'AbortError' && mountedRef.current) {
        setError(nextError instanceof Error ? nextError.message : String(nextError));
      }
    } finally {
      if (scanAbortRef.current === controller) {
        scanAbortRef.current = undefined;
        if (mountedRef.current) setScanning(false);
      }
    }
  }, [
    applicationId,
    applicationName,
    cancelPendingHistory,
    cancelPendingLayout,
    feedback.notifications,
    fitApplicationMap,
    installRuntime,
    invalidatePendingLoadForLocalInteraction,
    pluginContext,
    scanning,
  ]);

  const rebuildLegacy = useCallback(async () => {
    const legacy = legacyStateRef.current;
    if (!applicationId || !legacy || scanning || savingRef.current) return;
    const accepted = await feedback.dialogs?.confirm?.(
      '重新扫描会创建全新的 v2 地图，旧地图的人工说明、布局和基线不会迁移。建议先导出旧版 JSON。是否继续？',
    );
    if (accepted === false) return;
    const controller = new AbortController();
    scanAbortRef.current?.abort();
    scanAbortRef.current = controller;
    setScanning(true);
    setError(undefined);
    try {
      const rawGraph = await scanApplicationMap(pluginContext, {
        applicationId,
        applicationName: applicationName ?? legacy.draft.name.replace(/\s*·\s*应用地图$/, ''),
        layout: false,
      });
      const rebuilt = await layoutApplicationMapGraphAsync(
        rawGraph,
        'horizontal',
        controller.signal,
      );
      if (controller.signal.aborted || !mountedRef.current) return;
      const nextState = await saveApplicationMapDraft(
        pluginContext,
        applicationId,
        legacy.revision,
        rebuilt,
        true,
      );
      if (controller.signal.aborted || !mountedRef.current) return;
      legacyStateRef.current = undefined;
      setLegacyState(undefined);
      serverStateRef.current = nextState;
      setServerState(nextState);
      installRuntime(createApplicationMapRuntime(nextState.draft), true, nextState.baseline?.graph);
      feedback.notifications?.success?.(
        `v2 地图重建完成：${rebuilt.nodes.length} 个界面节点，${rebuilt.nodes.reduce(
          (count, node) => count + (node.kind === 'surface' ? node.features.length : 0),
          0,
        )} 个功能点`,
      );
      requestAnimationFrame(() => fitApplicationMap(260));
    } catch (nextError) {
      if ((nextError as { name?: string }).name !== 'AbortError' && mountedRef.current) {
        if (isApplicationMapRevisionConflict(nextError)) setConflict(true);
        setError(nextError instanceof Error ? nextError.message : String(nextError));
      }
    } finally {
      if (scanAbortRef.current === controller) {
        scanAbortRef.current = undefined;
        if (mountedRef.current) setScanning(false);
      }
    }
  }, [
    applicationId,
    applicationName,
    feedback.dialogs,
    feedback.notifications,
    fitApplicationMap,
    installRuntime,
    pluginContext,
    scanning,
  ]);

  const addNode = useCallback(
    (
      kind: ApplicationMapNodeKind,
      position?: { x: number; y: number },
      parentId?: string,
      surfaceKind?: ApplicationMapSurfaceKind,
      pageType?: string,
    ) => {
      const current = runtimeRef.current;
      if (!current) return;
      const parent = parentId ? current.nodesById.get(parentId) : undefined;
      const id = createId(kind);
      const baseNode = {
        id,
        title: titleFor(kind, pageType),
        position:
          position ??
          (parent
            ? { x: parent.position.x + 330, y: parent.position.y + 60 }
            : {
                x: 120 + (current.nodeOrder.length % 4) * 50,
                y: 120 + (current.nodeOrder.length % 6) * 80,
              }),
        descriptionMarkdown: '',
        syncStatus: 'planned' as const,
      };
      const newNode: ApplicationMapNodeContract =
        kind === 'surface'
          ? {
              ...baseNode,
              kind: 'surface',
              surfaceKind: surfaceKind ?? 'page',
              ...(pageType ? { pageType } : {}),
              features: [],
            }
          : kind === 'menu'
            ? { ...baseNode, kind: 'menu', items: [] }
            : { ...baseNode, kind };
      const patches: ApplicationMapPatch[] = [createNodeUpsertPatch(newNode)];
      if (parent) {
        const relation = relationFor(parent, newNode);
        const selectedMenuItemId = selectedMenuItemIdRef.current;
        const sourceMenuItemId =
          parent.kind === 'menu' &&
          selectedMenuItemId &&
          parent.items.some((item) => item.id === selectedMenuItemId)
            ? selectedMenuItemId
            : undefined;
        if (parent.kind !== 'menu' || sourceMenuItemId) {
          patches.push(
            createEdgeUpsertPatch({
              id: createId('edge'),
              source: parent.id,
              target: id,
              relation,
              ...(sourceMenuItemId ? { sourceMenuItemId } : {}),
              origin: 'manual',
            }),
          );
        }
      }
      commitRuntimeBatch(createApplicationMapPatchBatch(patches, 'add node'));
      applySelectedNodeId(id);
      requestInspectorTab?.(APPLICATION_MAP_INSPECTOR_ID);
      setContextMenu(undefined);
    },
    [applySelectedNodeId, commitRuntimeBatch, requestInspectorTab],
  );

  const addFeature = useCallback(
    (surfaceId: string) => {
      const current = runtimeRef.current;
      const surface = current?.nodesById.get(surfaceId);
      if (!current || surface?.kind !== 'surface') return;
      const feature = createEmptyApplicationMapFeaturePoint(createId('feature'));
      commitRuntimeBatch(
        createApplicationMapPatchBatch(
          [createFeatureUpsertPatch(surfaceId, feature)],
          'add feature',
        ),
      );
      selectFeature(surfaceId, feature.id);
    },
    [commitRuntimeBatch, selectFeature],
  );

  const updateFeature = useCallback(
    (
      surfaceId: string,
      featureId: string,
      updater: (feature: ApplicationMapFeaturePoint) => ApplicationMapFeaturePoint,
    ) => {
      const surface = runtimeRef.current?.nodesById.get(surfaceId);
      if (surface?.kind !== 'surface') return;
      const index = surface.features.findIndex((item) => item.id === featureId);
      if (index < 0) return;
      const nextFeature = updater(surface.features[index]!);
      commitRuntimeBatch(
        createApplicationMapPatchBatch(
          [createFeatureUpsertPatch(surfaceId, nextFeature, index)],
          'update feature',
        ),
      );
    },
    [commitRuntimeBatch],
  );

  const moveFeature = useCallback(
    (surfaceId: string, featureId: string, targetIndex: number) => {
      const surface = runtimeRef.current?.nodesById.get(surfaceId);
      if (surface?.kind !== 'surface') return;
      const from = surface.features.findIndex((item) => item.id === featureId);
      const to = Math.max(0, Math.min(surface.features.length - 1, Math.trunc(targetIndex)));
      if (from < 0 || to < 0 || to >= surface.features.length) return;
      const feature = surface.features[from];
      if (!feature) return;
      commitRuntimeBatch(
        createApplicationMapPatchBatch(
          [createFeatureUpsertPatch(surfaceId, feature, to)],
          'move feature',
        ),
      );
    },
    [commitRuntimeBatch],
  );

  const deleteFeature = useCallback(
    (surfaceId: string, featureId: string) => {
      const current = runtimeRef.current;
      const surface = current?.nodesById.get(surfaceId);
      if (!current || surface?.kind !== 'surface') return;
      const feature = surface.features.find((item) => item.id === featureId);
      if (!feature) return;
      const patches: ApplicationMapPatch[] = [createFeatureRemovePatch(surfaceId, featureId)];
      if (feature.origin === 'scan' && feature.binding?.sourceKey) {
        patches.push(
          createGraphMetaPatch({
            ignoredSourceKeys: Array.from(
              new Set([...current.graphMeta.ignoredSourceKeys, feature.binding.sourceKey]),
            ),
          }),
        );
      }
      commitRuntimeBatch(createApplicationMapPatchBatch(patches, 'delete feature'));
      if (selectedFeatureIdRef.current === featureId) {
        selectedFeatureIdRef.current = undefined;
        implementationExpandedRef.current = false;
        setSelectedFeatureId(undefined);
        setImplementationExpandedState(false);
        updateFlowFeatureSelection(surfaceId, undefined);
        if (runtimeRef.current) refreshInteractiveFlowEdges(runtimeRef.current);
      }
    },
    [commitRuntimeBatch, refreshInteractiveFlowEdges, updateFlowFeatureSelection],
  );

  const addMenuItem = useCallback(
    (menuId: string, parentItemId?: string) => {
      const menu = runtimeRef.current?.nodesById.get(menuId);
      if (menu?.kind !== 'menu') return;
      if (parentItemId && !menu.items.some((item) => item.id === parentItemId)) return;
      const item = createEmptyApplicationMapMenuItem(createId('menu-item'));
      if (parentItemId) item.parentItemId = parentItemId;
      commitRuntimeBatch(
        createApplicationMapPatchBatch([createMenuItemUpsertPatch(menuId, item)], 'add menu item'),
      );
      selectMenuItem(menuId, item.id);
    },
    [commitRuntimeBatch, selectMenuItem],
  );

  const updateMenuItem = useCallback(
    (
      menuId: string,
      menuItemId: string,
      updater: (item: ApplicationMapMenuItem) => ApplicationMapMenuItem,
    ) => {
      const menu = runtimeRef.current?.nodesById.get(menuId);
      if (menu?.kind !== 'menu') return;
      const index = menu.items.findIndex((item) => item.id === menuItemId);
      if (index < 0) return;
      commitRuntimeBatch(
        createApplicationMapPatchBatch(
          [createMenuItemUpsertPatch(menuId, updater(menu.items[index]!), index)],
          'update menu item',
        ),
      );
    },
    [commitRuntimeBatch],
  );

  const moveMenuItem = useCallback(
    (menuId: string, menuItemId: string, targetIndex: number, parentItemId?: string) => {
      const menu = runtimeRef.current?.nodesById.get(menuId);
      if (menu?.kind !== 'menu') return;
      const from = menu.items.findIndex((item) => item.id === menuItemId);
      const to = Math.max(0, Math.min(menu.items.length - 1, Math.trunc(targetIndex)));
      const item = menu.items[from];
      if (!item || to < 0) return;
      const nextItem = { ...item };
      if (parentItemId) nextItem.parentItemId = parentItemId;
      else delete nextItem.parentItemId;
      commitRuntimeBatch(
        createApplicationMapPatchBatch(
          [createMenuItemUpsertPatch(menuId, nextItem, to)],
          'move menu item',
        ),
      );
    },
    [commitRuntimeBatch],
  );

  const deleteMenuItem = useCallback(
    (menuId: string, menuItemId: string) => {
      const current = runtimeRef.current;
      const menu = current?.nodesById.get(menuId);
      if (!current || menu?.kind !== 'menu') return;
      const item = menu.items.find((candidate) => candidate.id === menuItemId);
      if (!item) return;
      const patches: ApplicationMapPatch[] = [createMenuItemRemovePatch(menuId, menuItemId)];
      if (item.origin === 'scan' && item.binding?.sourceKey) {
        patches.push(
          createGraphMetaPatch({
            ignoredSourceKeys: Array.from(
              new Set([...current.graphMeta.ignoredSourceKeys, item.binding.sourceKey]),
            ),
          }),
        );
      }
      commitRuntimeBatch(createApplicationMapPatchBatch(patches, 'delete menu item'));
      if (selectedMenuItemIdRef.current === menuItemId) {
        selectedMenuItemIdRef.current = undefined;
        setSelectedMenuItemId(undefined);
        updateFlowMenuItemSelection(menuId, undefined);
      }
    },
    [commitRuntimeBatch, updateFlowMenuItemSelection],
  );

  const deleteNode = useCallback(
    (nodeId: string) => {
      const current = runtimeRef.current;
      const node = current?.nodesById.get(nodeId);
      if (!current || !node || node.kind === 'application') return;
      const patches: ApplicationMapPatch[] = [];
      if (node.observed && node.binding?.sourceKey) {
        patches.push(
          createGraphMetaPatch({
            ignoredSourceKeys: Array.from(
              new Set([...current.graphMeta.ignoredSourceKeys, node.binding.sourceKey]),
            ),
          }),
        );
      }
      patches.push(
        createGraphMetaPatch({
          diagnostics: current.graphMeta.diagnostics.filter((item) => item.nodeId !== nodeId),
        }),
        createNodeRemovePatch(nodeId),
      );
      commitRuntimeBatch(createApplicationMapPatchBatch(patches, 'delete node'));
      if (selectedNodeIdRef.current === nodeId) applySelectedNodeId(undefined);
    },
    [applySelectedNodeId, commitRuntimeBatch],
  );

  const acceptObservedNode = useCallback(
    (nodeId: string) => {
      const current = runtimeRef.current;
      const node = current?.nodesById.get(nodeId);
      if (!current || !node?.observed || !['unreviewed', 'drift'].includes(node.syncStatus)) {
        return;
      }
      const incidentEdgeIds = new Set([
        ...(current.incomingEdgeIdsByNodeId.get(nodeId) ?? []),
        ...(current.outgoingEdgeIdsByNodeId.get(nodeId) ?? []),
      ]);
      const patches: ApplicationMapPatch[] = [
        createNodeUpsertPatch({ ...node, syncStatus: 'in-sync' as const }),
      ];
      for (const edgeId of incidentEdgeIds) {
        const edge = current.edgesById.get(edgeId);
        if (edge?.origin === 'scan' && ['unreviewed', 'drift'].includes(edge.syncStatus ?? '')) {
          patches.push(createEdgeUpsertPatch({ ...edge, syncStatus: 'in-sync' as const }));
        }
      }
      commitRuntimeBatch(createApplicationMapPatchBatch(patches, 'accept observed node'));
    },
    [commitRuntimeBatch],
  );

  const duplicateNode = useCallback(
    (nodeId: string) => {
      const current = runtimeRef.current;
      const source = current?.nodesById.get(nodeId);
      if (!current || !source) return;
      const id = createId(source.kind);
      const copy = cloneApplicationMapValue(source);
      copy.id = id;
      copy.title = `${copy.title} 副本`;
      copy.position = { x: copy.position.x + 36, y: copy.position.y + 132 };
      delete copy.binding;
      delete copy.observed;
      copy.syncStatus = 'planned';
      if (copy.kind === 'surface') {
        copy.features = copy.features.map((feature) => {
          const duplicate = cloneApplicationMapValue(feature);
          duplicate.id = createId('feature');
          duplicate.origin = 'manual';
          duplicate.syncStatus = 'planned';
          delete duplicate.binding;
          delete duplicate.observed;
          return duplicate;
        });
      } else if (copy.kind === 'menu') {
        const duplicateIdBySourceId = new Map(
          copy.items.map((item) => [item.id, createId('menu-item')]),
        );
        copy.items = copy.items.map((item) => {
          const duplicate = cloneApplicationMapValue(item);
          duplicate.id = duplicateIdBySourceId.get(item.id)!;
          duplicate.origin = 'manual';
          duplicate.syncStatus = 'planned';
          if (item.parentItemId) {
            duplicate.parentItemId = duplicateIdBySourceId.get(item.parentItemId);
          }
          delete duplicate.binding;
          delete duplicate.observed;
          return duplicate;
        });
      }
      commitRuntimeBatch(
        createApplicationMapPatchBatch([createNodeUpsertPatch(copy)], 'duplicate node'),
      );
      applySelectedNodeId(id);
    },
    [applySelectedNodeId, commitRuntimeBatch],
  );

  const updateNode = useCallback(
    (nodeId: string, updater: (node: ApplicationMapNodeContract) => ApplicationMapNodeContract) => {
      const current = runtimeRef.current;
      const node = current?.nodesById.get(nodeId);
      if (!node) return;
      commitRuntimeBatch(
        createApplicationMapPatchBatch([createNodeUpsertPatch(updater(node))], 'update node'),
      );
    },
    [commitRuntimeBatch],
  );
  toggleCollapsedCallbackRef.current = (surfaceId) => {
    updateNode(surfaceId, (node) =>
      node.kind === 'surface' ? { ...node, collapsed: node.collapsed !== true } : node,
    );
  };

  const selectNode = useCallback(
    (nodeId?: string) => {
      applySelectedNodeId(nodeId);
      if (nodeId) requestInspectorTab?.(APPLICATION_MAP_INSPECTOR_ID);
    },
    [applySelectedNodeId, requestInspectorTab],
  );

  const focusNode = useCallback((nodeId: string) => {
    const node = runtimeRef.current?.nodesById.get(nodeId);
    if (!node) return;
    const size = getApplicationMapNodeSize(node);
    const currentZoom = flowRef.current?.getZoom() ?? zoomRef.current;
    void flowRef.current?.setCenter(
      node.position.x + size.width / 2,
      node.position.y + size.height / 2,
      { zoom: Math.min(1.2, Math.max(0.75, currentZoom)), duration: 260 },
    );
  }, []);

  useEffect(() => {
    if (!followGeneration || !planSession) {
      lastFollowedPlanNodeRef.current = undefined;
      return;
    }
    const generatingNodeId = Object.entries(planSession.nodeStates).find(
      ([, progress]) => progress.status === 'generating',
    )?.[0];
    if (!generatingNodeId) {
      lastFollowedPlanNodeRef.current = undefined;
      return;
    }
    if (lastFollowedPlanNodeRef.current === generatingNodeId) return;
    lastFollowedPlanNodeRef.current = generatingNodeId;
    focusNode(generatingNodeId);
  }, [focusNode, followGeneration, planSession]);

  const scheduleViewportUiUpdate = useCallback(
    (viewport: Viewport) => {
      canvasViewportRef.current = viewport;
      pendingZoomRef.current = viewport.zoom;
      zoomRef.current = viewport.zoom;
      const nextNodeLod: ApplicationMapNodeLod =
        viewport.zoom < NODE_LOW_DETAIL_ZOOM
          ? 'low'
          : viewport.zoom < NODE_FULL_DETAIL_ZOOM
            ? 'medium'
            : 'full';
      if (nextNodeLod !== nodeLodRef.current) {
        nodeLodRef.current = nextNodeLod;
        setNodeLod(nextNodeLod);
      }
      const nextLabelsVisible = viewport.zoom >= EDGE_LABEL_DETAIL_ZOOM;
      if (nextLabelsVisible !== edgeLabelsVisibleRef.current) {
        edgeLabelsVisibleRef.current = nextLabelsVisible;
        setEdgeLabelsVisible(nextLabelsVisible);
      }
      if (zoomFrameRef.current !== undefined) return;
      zoomFrameRef.current = window.requestAnimationFrame(() => {
        zoomFrameRef.current = undefined;
        setZoom(pendingZoomRef.current);
        const current = runtimeRef.current;
        if (current && projectVisibleFlowNodes(current)) {
          refreshInteractiveFlowEdges(current);
        }
      });
    },
    [projectVisibleFlowNodes, refreshInteractiveFlowEdges],
  );

  const applyHistoryStep = useCallback(
    (direction: 'undo' | 'redo') => {
      if (historyAbortRef.current) return;
      cancelPendingLayout();
      const current = runtimeRef.current;
      if (!current) return;
      const history = historyRef.current;
      const entry = direction === 'undo' ? history.peekUndo() : history.peekRedo();
      if (!entry) return;
      invalidatePendingLoadForLocalInteraction();
      const batch = direction === 'undo' ? entry.inverse : entry.forward;

      if (
        batch.label !== 'auto layout' ||
        batch.patches.length < COOPERATIVE_LAYOUT_HISTORY_PATCH_THRESHOLD
      ) {
        const result = direction === 'undo' ? history.undo(current) : history.redo(current);
        if (!result) return;
        if (patchBatchAffectsOutline(batch)) outlineRuntimeRef.current = result.runtime;
        syncApplicationMapApiNodeIds(apiNodeIdsRef.current, result.runtime, batch);
        syncOrRebuildEdgeIndex(current, result.runtime, batch);
        syncApplicationMapPatchesToNodeIndex(nodeIndex, current, result.runtime, batch);
        const selected = selectedNodeIdRef.current;
        if (selected && !isRuntimeNodeVisible(result.runtime, selected)) {
          applySelectedNodeId(undefined);
        }
        const baselineIndex = baselineDiffIndexRef.current;
        if (baselineIndex) {
          baselineIndex.apply(result.runtime, batch);
          setBaselineDiff(baselineIndex.snapshot());
        } else if (baselineGraphRef.current) {
          const baselineController = baselineDiffAbortRef.current;
          if (baselineController && !baselineController.signal.aborted) {
            pendingBaselineBatchesRef.current.push({ runtime: result.runtime, batch });
          } else {
            initializeBaselineDiff(result.runtime, baselineGraphRef.current);
          }
        }
        syncFlowForBatch(current, result.runtime, batch);
        publishRuntime(result.runtime);
        refreshInteractiveFlowEdges(result.runtime);
        canvasEdgesRef.current?.redraw();
        bumpHistory();
        return;
      }

      const controller = new AbortController();
      historyAbortRef.current = controller;
      setHistoryApplying(true);
      const baselineGraphAtPreparation = baselineGraphRef.current;
      const baselineIndexAtPreparation = baselineDiffIndexRef.current;
      void prepareApplicationMapLayoutHistoryStep(current, batch, {
        currentNodeIndex: nodeIndex,
        currentEdgeIndex: edgeIndex,
        currentBaselineDiffIndex: baselineIndexAtPreparation,
        signal: controller.signal,
      })
        .then(async (prepared) => {
          const latestAfterPreparation = runtimeRef.current;
          if (
            controller.signal.aborted ||
            !mountedRef.current ||
            !isSameApplicationMapMutationSnapshot(latestAfterPreparation, current) ||
            baselineGraphRef.current !== baselineGraphAtPreparation ||
            (direction === 'undo' ? history.peekUndo() : history.peekRedo()) !== entry
          ) {
            return;
          }

          // The initial baseline worker may finish while history is prepared.
          // Fork whichever tracker is current so the final publication remains atomic.
          const baselineIndexAtAdoption = baselineDiffIndexRef.current;
          const preparedBaselineIndex =
            baselineIndexAtAdoption === baselineIndexAtPreparation
              ? prepared.baselineDiffIndex
              : baselineIndexAtAdoption
                ? await baselineIndexAtAdoption.forkAndApplyAsync(
                    prepared.result.runtime,
                    prepared.result.change.forward,
                    { signal: controller.signal },
                  )
                : undefined;

          const latestAtAdoption = runtimeRef.current;
          if (
            controller.signal.aborted ||
            !mountedRef.current ||
            !isSameApplicationMapMutationSnapshot(latestAtAdoption, current) ||
            baselineGraphRef.current !== baselineGraphAtPreparation ||
            baselineDiffIndexRef.current !== baselineIndexAtAdoption ||
            (direction === 'undo' ? history.peekUndo() : history.peekRedo()) !== entry ||
            !history.adoptPreparedStep(entry, direction)
          ) {
            return;
          }

          const committedRuntime = mergeApplicationMapPersistenceState(
            prepared.result.runtime,
            latestAtAdoption,
          );

          nodeIndex.replaceWith(prepared.nodeIndex);
          adoptPreparedEdgeIndex(prepared.edgeIndex);
          if (preparedBaselineIndex) {
            baselineDiffIndexRef.current = preparedBaselineIndex;
            setBaselineDiff(preparedBaselineIndex.snapshot());
          } else if (baselineGraphRef.current) {
            const baselineController = baselineDiffAbortRef.current;
            if (baselineController && !baselineController.signal.aborted) {
              pendingBaselineBatchesRef.current.push({
                runtime: committedRuntime,
                batch: prepared.result.change.forward,
              });
            } else {
              initializeBaselineDiff(committedRuntime, baselineGraphRef.current);
            }
          }
          syncFlowForBatch(latestAtAdoption, committedRuntime, prepared.result.change.forward);
          publishRuntime(committedRuntime);
          refreshInteractiveFlowEdges(committedRuntime);
          canvasEdgesRef.current?.redraw();
          bumpHistory();
        })
        .catch((nextError: unknown) => {
          if ((nextError as { name?: string }).name !== 'AbortError' && mountedRef.current) {
            setError(nextError instanceof Error ? nextError.message : String(nextError));
          }
        })
        .finally(() => {
          if (historyAbortRef.current === controller) {
            historyAbortRef.current = undefined;
            if (mountedRef.current) setHistoryApplying(false);
          }
        });
    },
    [
      applySelectedNodeId,
      adoptPreparedEdgeIndex,
      bumpHistory,
      cancelPendingLayout,
      edgeIndex,
      initializeBaselineDiff,
      invalidatePendingLoadForLocalInteraction,
      nodeIndex,
      publishRuntime,
      refreshInteractiveFlowEdges,
      syncOrRebuildEdgeIndex,
      syncFlowForBatch,
    ],
  );

  const undo = useCallback(() => applyHistoryStep('undo'), [applyHistoryStep]);

  const redo = useCallback(() => applyHistoryStep('redo'), [applyHistoryStep]);

  const autoLayout = useCallback(
    (direction?: 'horizontal' | 'vertical') => {
      const current = runtimeRef.current;
      if (!current) return;
      invalidatePendingLoadForLocalInteraction();
      const nextDirection = direction ?? current.graphMeta.layoutDirection;
      cancelPendingLayout();
      cancelPendingHistory();
      const controller = new AbortController();
      layoutAbortRef.current = controller;
      setLayouting(true);
      const sourceRuntime = current;
      void prepareApplicationMapRuntimeLayoutTopology(current, { signal: controller.signal })
        .then((topology) =>
          calculateApplicationMapTopologyAsync(topology, nextDirection, controller.signal),
        )
        .then(async (layout) => {
          if (controller.signal.aborted || !mountedRef.current) return;
          if (!isSameApplicationMapMutationSnapshot(runtimeRef.current, sourceRuntime)) {
            feedback.notifications?.info?.('地图在布局期间发生了变化，请重新执行自动布局');
            return;
          }
          const baselineIndexAtPreparation = baselineDiffIndexRef.current;
          const baselineGraphAtPreparation = baselineGraphRef.current;
          const prepared = await prepareApplicationMapLayoutCommit(sourceRuntime, layout, {
            currentNodeIndex: nodeIndex,
            currentEdgeIndex: edgeIndex,
            currentBaselineDiffIndex: baselineIndexAtPreparation,
            signal: controller.signal,
          });
          if (controller.signal.aborted || !mountedRef.current) return;
          const latestAtCommit = runtimeRef.current;
          if (!isSameApplicationMapMutationSnapshot(latestAtCommit, sourceRuntime)) {
            feedback.notifications?.info?.('地图在布局期间发生了变化，请重新执行自动布局');
            return;
          }

          const committedRuntime = prepared.result.changed
            ? mergeApplicationMapPersistenceState(prepared.result.runtime, latestAtCommit)
            : latestAtCommit;

          if (prepared.result.changed && 'historyEntry' in prepared) {
            historyRef.current.recordPrepared(prepared.historyEntry);
            nodeIndex.replaceWith(prepared.nodeIndex);
            adoptPreparedEdgeIndex(prepared.edgeIndex);
            const canAdoptPreparedBaseline =
              prepared.baselineDiffIndex !== undefined &&
              baselineDiffIndexRef.current === baselineIndexAtPreparation &&
              baselineGraphRef.current === baselineGraphAtPreparation;
            if (canAdoptPreparedBaseline) {
              baselineDiffIndexRef.current = prepared.baselineDiffIndex;
              setBaselineDiff(prepared.baselineDiffIndex!.snapshot());
            }
            syncFlowForBatch(sourceRuntime, committedRuntime, prepared.result.change.forward);
            publishRuntime(committedRuntime);
            refreshInteractiveFlowEdges(committedRuntime);
            canvasEdgesRef.current?.redraw();
            bumpHistory();
            if (!canAdoptPreparedBaseline && baselineGraphRef.current) {
              initializeBaselineDiff(committedRuntime, baselineGraphRef.current);
            }
          }
          const bounds = prepared.result.bounds;
          if (bounds) {
            requestAnimationFrame(() => {
              if (
                !mountedRef.current ||
                !isSameApplicationMapMutationSnapshot(runtimeRef.current, committedRuntime)
              )
                return;
              void flowRef.current?.fitBounds(bounds, { padding: 0.18, duration: 260 });
            });
          }
        })
        .catch((nextError: unknown) => {
          if ((nextError as { name?: string }).name !== 'AbortError' && mountedRef.current) {
            setError(nextError instanceof Error ? nextError.message : String(nextError));
          }
        })
        .finally(() => {
          if (layoutAbortRef.current === controller) {
            layoutAbortRef.current = undefined;
            if (mountedRef.current) setLayouting(false);
          }
        });
    },
    [
      bumpHistory,
      adoptPreparedEdgeIndex,
      cancelPendingHistory,
      cancelPendingLayout,
      edgeIndex,
      feedback.notifications,
      initializeBaselineDiff,
      invalidatePendingLoadForLocalInteraction,
      nodeIndex,
      publishRuntime,
      refreshInteractiveFlowEdges,
      syncFlowForBatch,
    ],
  );

  const setImplementationExpanded = useCallback(
    (expanded: boolean) => {
      const next = Boolean(selectedFeatureIdRef.current) && expanded;
      implementationExpandedRef.current = next;
      setImplementationExpandedState(next);
      const current = runtimeRef.current;
      if (current) refreshInteractiveFlowEdges(current);
    },
    [refreshInteractiveFlowEdges],
  );

  const exportDraft = useCallback(() => {
    if (!runtimeRef.current || !applicationId) return;
    downloadJson(
      applicationMapRuntimeToGraphWithViewport(runtimeRef.current, canvasViewportRef.current),
      `${applicationId}-application-map.local.json`,
    );
  }, [applicationId]);

  const confirmBaseline = useCallback(async () => {
    if (
      !applicationId ||
      applicationIdRef.current !== applicationId ||
      activeLoadRef.current ||
      conflict ||
      savingRef.current ||
      layoutAbortRef.current ||
      historyAbortRef.current
    )
      return;
    const confirmationEpoch = remoteOperationEpochRef.current;
    const accepted = await feedback.dialogs?.confirm?.(
      '确认当前草稿为新的应用地图基线？生成页面、菜单和接口时会以它作为软约束。',
    );
    if (
      accepted === false ||
      remoteOperationEpochRef.current !== confirmationEpoch ||
      applicationIdRef.current !== applicationId
    )
      return;
    const savedState = dirtyRef.current ? await save() : serverStateRef.current;
    if (!savedState) return;
    const operationEpoch = remoteOperationEpochRef.current;
    const writeRequest = {};
    activeWriteRequestRef.current = writeRequest;
    savingRef.current = true;
    setSaving(true);
    try {
      const nextState = await confirmApplicationMapBaseline(
        pluginContext,
        applicationId,
        savedState.revision,
      );
      if (
        !mountedRef.current ||
        activeWriteRequestRef.current !== writeRequest ||
        remoteOperationEpochRef.current !== operationEpoch ||
        applicationIdRef.current !== applicationId
      ) {
        return;
      }
      serverStateRef.current = nextState;
      setServerState(nextState);
      if (!dirtyRef.current) {
        installRuntime(
          createApplicationMapRuntime(nextState.draft),
          true,
          nextState.baseline?.graph,
        );
      } else if (runtimeRef.current) {
        initializeBaselineDiff(runtimeRef.current, nextState.baseline?.graph);
      }
      feedback.notifications?.success?.(`已确认基线 v${nextState.baseline?.version ?? 1}`);
    } catch (nextError) {
      if (
        !mountedRef.current ||
        activeWriteRequestRef.current !== writeRequest ||
        remoteOperationEpochRef.current !== operationEpoch ||
        applicationIdRef.current !== applicationId
      ) {
        return;
      }
      if (isApplicationMapRevisionConflict(nextError)) setConflict(true);
      setError(nextError instanceof Error ? nextError.message : String(nextError));
    } finally {
      if (activeWriteRequestRef.current === writeRequest) {
        activeWriteRequestRef.current = undefined;
        savingRef.current = false;
        if (mountedRef.current) setSaving(false);
      }
    }
  }, [
    applicationId,
    conflict,
    feedback.dialogs,
    feedback.notifications,
    initializeBaselineDiff,
    installRuntime,
    pluginContext,
    save,
  ]);

  const restoreBaseline = useCallback(() => {
    const baseline = serverStateRef.current?.baseline;
    const current = runtimeRef.current;
    if (!baseline || !current) return;
    invalidatePendingLoadForLocalInteraction();
    installRuntime(createDirtyBoundaryRuntime(current, baseline.graph), true, baseline.graph);
    feedback.notifications?.info?.(`已将基线 v${baseline.version} 恢复到本地草稿，保存后生效`);
  }, [feedback.notifications, installRuntime, invalidatePendingLoadForLocalInteraction]);

  const askAi = useCallback(
    async (scope: 'application' | 'selection') => {
      const current = runtimeRef.current;
      if (!applicationId || !current) return;
      const selected = selectedNodeId ? current.nodesById.get(selectedNodeId) : undefined;
      const feature =
        selected?.kind === 'surface' && selectedFeatureId
          ? selected.features.find((item) => item.id === selectedFeatureId)
          : undefined;
      const menuItem =
        selected?.kind === 'menu' && selectedMenuItemId
          ? selected.items.find((item) => item.id === selectedMenuItemId)
          : undefined;
      const implementationResourceIds = [
        ...new Set([
          ...(feature?.implementationResourceIds ?? []),
          ...(feature?.observed?.evidence ?? [])
            .filter((item) => item.role === 'api' && item.refId)
            .map((item) => item.refId!),
        ]),
      ];
      const prompt = [
        `请使用 Locode application_map_plan_* 工具渐进式规划应用 ${applicationId} 的网站地图。`,
        `当前地图 revision=${serverStateRef.current?.revision ?? 0}，基线版本=${serverStateRef.current?.baseline?.version ?? '无'}。`,
        scope === 'selection' && selected
          ? `从节点 ${selected.id}（${selected.title}）继续，只读取该节点和一层上下文，并限定在这个分支。`
          : '从需求和现有扫描事实形成骨架，然后按菜单树与界面逐节点串行补充菜单层级、页面类型、功能点、说明和待实现接口。',
        '扫描证据保持只读；不要生成 binding/observed。每个节点使用独立幂等 patch 和 proposal revision。',
        '完成后只执行 plan_stage，不要直接提交或确认基线；请用中文提示我回到网站地图点击“确认写入地图”。',
      ].join('\n');
      try {
        await commandAccess.execute('workbench.openAuxiliaryPanel', {
          panelId: 'locode-ai-agents',
        });
        const result = await commandAccess.execute('locode.aiAgents.compose', {
          prompt,
          applicationId,
          applicationMapRevision: serverStateRef.current?.revision ?? 0,
          taskId: createId('application-map-plan-task'),
          taskKind: 'application-map-plan',
          mode: scope === 'selection' ? 'continue' : 'document',
          selectedNodeIds: selected ? [selected.id] : [],
          selectedFeatureIds: feature ? [feature.id] : [],
          selectedMenuItemIds: menuItem ? [menuItem.id] : [],
          implementationResourceIds,
          context: {
            selectedTitle: selected?.title,
            selectedPageType: selected?.kind === 'surface' ? selected.pageType : undefined,
          },
        });
        if (result === undefined) throw new Error('AI Agents 命令不可用');
      } catch {
        await navigator.clipboard?.writeText(prompt);
        feedback.notifications?.warning?.('AI Agents 当前不可用，规划提示词已复制到剪贴板');
      }
    },
    [
      applicationId,
      commandAccess,
      feedback.notifications,
      selectedFeatureId,
      selectedMenuItemId,
      selectedNodeId,
    ],
  );

  const realize = useCallback(
    async (scope: 'page' | 'api' | 'all') => {
      const current = runtimeRef.current;
      const selected = selectedNodeId ? current?.nodesById.get(selectedNodeId) : undefined;
      if (!applicationId || selected?.kind !== 'surface') {
        feedback.notifications?.warning?.('请先选择一个页面节点');
        return;
      }
      const feature = selectedFeatureId
        ? selected.features.find((item) => item.id === selectedFeatureId)
        : undefined;
      const features = feature ? [feature] : selected.features;
      const resourceIds = [
        ...new Set(
          features.flatMap((item) => [
            ...(item.implementationResourceIds ?? []),
            ...(item.observed?.evidence ?? [])
              .filter((evidence) => evidence.role === 'api' && evidence.refId)
              .map((evidence) => evidence.refId!),
          ]),
        ),
      ];
      const action = scope === 'page' ? '生成页面' : scope === 'api' ? '生成接口' : '一键实现节点';
      const prompt = [
        `请为网站地图节点 ${selected.id}（${selected.title}）执行“${action}”。`,
        scope === 'all'
          ? '先逐个生成并校验所有缺失 API；任一 API 失败就暂停，不要继续页面。API 全部通过后再生成页面。'
          : scope === 'api'
            ? '只生成缺失接口，不修改页面。'
            : '只生成页面；使用已绑定接口，不伪造缺失接口。',
        '所有产物必须依次 validate、diff、stage，携带 applicationMapNodeId；接口还要携带 applicationMapResourceId。等待统一评审确认后再 commit。',
      ].join('\n');
      await commandAccess.execute('workbench.openAuxiliaryPanel', { panelId: 'locode-ai-agents' });
      await commandAccess.execute('locode.aiAgents.compose', {
        prompt,
        taskId: createId('application-map-realize-task'),
        taskKind: 'application-map-realize',
        mode: scope,
        applicationId,
        applicationMapRevision: serverStateRef.current?.revision ?? 0,
        selectedNodeIds: [selected.id],
        selectedFeatureIds: features.map((item) => item.id),
        implementationResourceIds: resourceIds,
      });
    },
    [applicationId, commandAccess, feedback.notifications, selectedFeatureId, selectedNodeId],
  );

  const controlPlan = useCallback(
    async (action: 'pause' | 'resume' | 'discard') => {
      const result = await commandAccess.execute('locode.applicationMapPlan.control', { action });
      if (result === undefined) feedback.notifications?.warning?.('AI Agents 当前不可用');
    },
    [commandAccess, feedback.notifications],
  );

  const prepareStagedPlanCommit = useCallback(async () => {
    const session = planSessionRef.current;
    if (!session || session.status !== 'staged' || session.stageId || planCommitting) return;
    setPlanCommitting(true);
    setError(undefined);
    try {
      const result = (await commandAccess.execute('locode.applicationMapPlan.prepareCommit')) as
        | { accepted?: boolean }
        | undefined;
      if (!result?.accepted) throw new Error('无法恢复方案确认入口，请重新发起 AI 规划');
      feedback.notifications?.info?.('临时方案已恢复，可以确认写入地图');
    } catch (nextError) {
      const message = nextError instanceof Error ? nextError.message : String(nextError);
      setError(message);
      feedback.notifications?.error?.(message);
    } finally {
      setPlanCommitting(false);
    }
  }, [commandAccess, feedback.notifications, planCommitting]);

  const commitStagedPlan = useCallback(async () => {
    const session = planSessionRef.current;
    if (!session?.stageId || session.status !== 'staged' || planCommitting) return;
    const confirmed = await feedback.dialogs?.confirm?.(
      `确认将 AI 规划方案写入正式网站地图吗？\n\n当前 revision ${session.baseRevision} 将提交为下一版；基线不会自动确认。`,
    );
    if (!confirmed) return;
    setPlanCommitting(true);
    setError(undefined);
    try {
      const result = (await commandAccess.execute('locode.applicationMapPlan.commit', {
        stageId: session.stageId,
      })) as { accepted?: boolean; reason?: string } | undefined;
      if (!result?.accepted) {
        throw new Error(
          result?.reason === 'stage-mismatch'
            ? '待提交方案已变化，请刷新后重试'
            : 'AI 规划服务中没有可提交的临时方案',
        );
      }
      feedback.notifications?.success?.('AI 网站地图方案已写入，正在刷新画布');
    } catch (nextError) {
      const message = nextError instanceof Error ? nextError.message : String(nextError);
      setError(message);
      feedback.notifications?.error?.(message);
    } finally {
      setPlanCommitting(false);
    }
  }, [commandAccess, feedback.dialogs, feedback.notifications, planCommitting]);

  retryPlanNodeCallbackRef.current = (surfaceId) => {
    applySelectedNodeId(surfaceId);
    const session = planSessionRef.current;
    if (!session || session.activeNodeId !== surfaceId) {
      void askAi('selection');
      return;
    }
    void controlPlan('resume');
  };

  const controller = useMemo<ApplicationMapEditorController>(
    () => ({
      addNode,
      addFeature,
      addMenuItem,
      deleteFeature,
      deleteMenuItem,
      updateFeature,
      updateMenuItem,
      moveFeature,
      moveMenuItem,
      deleteNode,
      duplicateNode,
      updateNode,
      acceptObservedNode,
      selectNode,
      selectFeature,
      selectMenuItem,
      focusNode,
      scan,
      save,
      confirmBaseline,
      restoreBaseline,
      autoLayout,
      setImplementationExpanded,
      undo,
      redo,
      exportDraft,
      askAi,
      realize,
      applyPlanSession,
      controlPlan,
      rebuildLegacy,
    }),
    [
      addNode,
      addFeature,
      addMenuItem,
      acceptObservedNode,
      askAi,
      applyPlanSession,
      autoLayout,
      confirmBaseline,
      controlPlan,
      deleteNode,
      deleteFeature,
      deleteMenuItem,
      duplicateNode,
      exportDraft,
      focusNode,
      redo,
      rebuildLegacy,
      realize,
      restoreBaseline,
      save,
      scan,
      selectNode,
      selectFeature,
      selectMenuItem,
      setImplementationExpanded,
      undo,
      updateNode,
      updateFeature,
      updateMenuItem,
      moveFeature,
      moveMenuItem,
    ],
  );

  const planProgressValues = Object.values(planSession?.nodeStates ?? {});
  const planCompletedCount = planProgressValues.filter(
    (progress) => progress.status === 'completed',
  ).length;
  const planTotalCount = planProgressValues.length;
  const planSurfaceCount =
    planSession?.proposal.nodes.filter((node) => node.kind === 'surface').length ?? 0;
  const planFeatureCount =
    planSession?.proposal.nodes.reduce(
      (count, node) => count + (node.kind === 'surface' ? node.features.length : 0),
      0,
    ) ?? 0;
  const planMenuItemCount =
    planSession?.proposal.nodes.reduce(
      (count, node) => count + (node.kind === 'menu' ? node.items.length : 0),
      0,
    ) ?? 0;
  const planIsOpen = Boolean(planSession && !['discarded', 'staged'].includes(planSession.status));
  const planPreviewVisible = Boolean(planSession && planSession.status !== 'discarded');
  const statusText = loading
    ? '加载中'
    : planSession && !['discarded'].includes(planSession.status)
      ? `AI 方案 ${planSession.status} · ${planCompletedCount}/${planTotalCount}`
      : conflict
        ? '保存冲突'
        : saving
          ? '保存中'
          : historyApplying
            ? '正在应用历史'
            : dirty
              ? '有未保存修改'
              : serverState
                ? `已保存 · r${serverState.revision}`
                : '未加载';

  useEffect(() => {
    let materializedGraph: ApplicationMapGraph | undefined;
    setApplicationMapEditorSnapshot({
      applicationId,
      state: serverState,
      legacyState,
      runtime,
      outlineRuntime: outlineRuntimeRef.current,
      baselineDiff,
      get graph() {
        if (!runtime) return undefined;
        materializedGraph ??= applicationMapRuntimeToGraph(runtime);
        return materializedGraph;
      },
      selectedNodeId,
      selectedFeatureId,
      selectedMenuItemId,
      implementationExpanded,
      planSession,
      loading,
      scanning,
      saving,
      dirty,
      conflict,
      remoteUpdateAvailable,
      canUndo: !historyApplying && historyRef.current.canUndo,
      canRedo: !historyApplying && historyRef.current.canRedo,
      statusText,
      controller,
    });
  }, [
    applicationId,
    baselineDiff,
    conflict,
    controller,
    dirty,
    historyVersion,
    historyApplying,
    loading,
    planSession,
    implementationExpanded,
    legacyState,
    remoteUpdateAvailable,
    runtime,
    saving,
    scanning,
    selectedNodeId,
    selectedFeatureId,
    selectedMenuItemId,
    serverState,
    statusText,
  ]);

  useEffect(() => {
    const handleRemoteUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ applicationId?: string }>).detail;
      if (detail?.applicationId && detail.applicationId !== applicationId) return;
      if (planSessionRef.current?.status === 'staged') {
        if (applicationId) clearPublishedApplicationMapPlanSession(applicationId);
        planSessionRef.current = undefined;
        setPlanSession(undefined);
        dirtyRef.current = false;
        void loadServerRef.current('remote');
        return;
      }
      if (dirtyRef.current || planSessionRef.current?.status === 'active') {
        setRemoteUpdateAvailable(true);
        if (planSessionRef.current?.status === 'active') {
          void controlPlan('pause');
        }
      } else {
        void loadServerRef.current('remote');
      }
    };
    window.addEventListener('application-map-updated', handleRemoteUpdate);
    return () => window.removeEventListener('application-map-updated', handleRemoteUpdate);
  }, [applicationId, controlPlan]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void save();
        return;
      }
      if (isTextInput(event.target)) return;
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (mod && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
      } else if (mod && event.key.toLowerCase() === 'd' && selectedNodeId) {
        event.preventDefault();
        duplicateNode(selectedNodeId);
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedNodeId) {
        event.preventDefault();
        deleteNode(selectedNodeId);
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        const edgeId = selectedEdgeIdRef.current;
        if (!edgeId || !runtimeRef.current?.edgesById.has(edgeId)) return;
        event.preventDefault();
        commitRuntimeBatch(
          createApplicationMapPatchBatch([createEdgeRemovePatch(edgeId)], 'delete edge'),
        );
        applySelectedEdgeId(undefined);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    applySelectedEdgeId,
    commitRuntimeBatch,
    deleteNode,
    duplicateNode,
    redo,
    save,
    selectedNodeId,
    undo,
  ]);

  useEffect(() => {
    const canvasRuntime: CanvasRendererHostRuntime = {
      zoomIn: () => void flowRef.current?.zoomIn({ duration: 140 }),
      zoomOut: () => void flowRef.current?.zoomOut({ duration: 140 }),
      resetZoom: () => void flowRef.current?.zoomTo(1, { duration: 140 }),
      fitCanvas: () => fitApplicationMap(),
      centerCanvas: () => void flowRef.current?.setCenter(0, 0, { zoom: 1, duration: 220 }),
      focusSelection: () => {
        const nodeId = selectedNodeIdRef.current;
        if (nodeId) focusNode(nodeId);
      },
      getScale: () => flowRef.current?.getZoom() ?? zoomRef.current,
      exportImage: async (fileName) => exportElementAsPng(stageRef.current, fileName),
    };
    onCanvasRuntimeReady?.(canvasRuntime);
    return () => onCanvasRuntimeReady?.(null);
  }, [fitApplicationMap, focusNode, onCanvasRuntimeReady]);

  useEffect(() => {
    if (!hasRuntime) return undefined;
    const stage = stageRef.current;
    if (!stage) return undefined;
    const refreshProjection = () => {
      const current = runtimeRef.current;
      if (current && projectVisibleFlowNodes(current)) refreshInteractiveFlowEdges(current);
    };
    refreshProjection();
    const observer =
      typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(refreshProjection);
    observer?.observe(stage);
    window.addEventListener('resize', refreshProjection);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', refreshProjection);
    };
  }, [hasRuntime, projectVisibleFlowNodes, refreshInteractiveFlowEdges]);

  useEffect(
    () => () => {
      if (zoomFrameRef.current !== undefined) window.cancelAnimationFrame(zoomFrameRef.current);
      if (edgeHoverFrameRef.current !== undefined) {
        window.cancelAnimationFrame(edgeHoverFrameRef.current);
      }
      if (positionCommitFrameRef.current !== undefined) {
        window.cancelAnimationFrame(positionCommitFrameRef.current);
      }
      layoutAbortRef.current?.abort();
      historyAbortRef.current?.abort();
      edgeIndexRebuildAbortRef.current?.abort();
      scanAbortRef.current?.abort();
      baselineDiffAbortRef.current?.abort();
    },
    [],
  );

  const commitPendingNodePositions = useCallback(() => {
    const current = runtimeRef.current;
    const pendingPositions = pendingPositionsRef.current;
    pendingPositionsRef.current = new Map();
    if (!current || pendingPositions.size === 0) return;

    const positionPatches = Array.from(pendingPositions, ([nodeId, position]) => {
      const node = current.nodesById.get(nodeId);
      return node && (node.position.x !== position.x || node.position.y !== position.y)
        ? createNodePositionPatch(nodeId, position)
        : undefined;
    }).filter((patch): patch is NonNullable<typeof patch> => Boolean(patch));
    if (positionPatches.length === 0) return;
    commitRuntimeBatch(createApplicationMapPatchBatch(positionPatches, 'move nodes'));
  }, [commitRuntimeBatch]);

  const handleNodesChange = useCallback(
    (changes: NodeChange<MapFlowNode>[]) => {
      const current = runtimeRef.current;
      if (!current || changes.length === 0) return;

      const removedIds = new Set(
        changes.flatMap((change) =>
          change.type === 'remove' && !change.id.startsWith(IMPLEMENTATION_NODE_PREFIX)
            ? [change.id]
            : [],
        ),
      );
      if (removedIds.size > 0) {
        const patches = Array.from(removedIds).flatMap((nodeId) => {
          const node = current.nodesById.get(nodeId);
          return node && node.kind !== 'application' ? [createNodeRemovePatch(nodeId)] : [];
        });
        commitRuntimeBatch(createApplicationMapPatchBatch(patches, 'delete nodes'));
        return;
      }

      updateTransientFlowPositions(changes);

      let hasPositionChange = false;
      for (const change of changes) {
        if (change.type === 'position' && change.position) {
          pendingPositionsRef.current.set(change.id, change.position);
          hasPositionChange = true;
        }
      }
      if (hasPositionChange) {
        publishTransientEdgePositions();
      }
      if (
        hasPositionChange &&
        !nodeDraggingRef.current &&
        positionCommitFrameRef.current === undefined
      ) {
        positionCommitFrameRef.current = window.requestAnimationFrame(() => {
          positionCommitFrameRef.current = undefined;
          commitPendingNodePositions();
        });
      }
    },
    [
      commitPendingNodePositions,
      commitRuntimeBatch,
      publishTransientEdgePositions,
      updateTransientFlowPositions,
    ],
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      const current = runtimeRef.current;
      if (!current || !connection.source || !connection.target) return;
      const source = current.nodesById.get(connection.source);
      const target = current.nodesById.get(connection.target);
      if (!source || !target) return;
      commitRuntimeBatch(
        createApplicationMapPatchBatch(
          [
            createEdgeUpsertPatch({
              id: createId('edge'),
              source: source.id,
              target: target.id,
              relation: relationFor(source, target),
              origin: 'manual',
              ...(connection.sourceHandle?.startsWith('feature:')
                ? { sourceFeatureId: connection.sourceHandle.slice('feature:'.length) }
                : {}),
              ...(connection.sourceHandle?.startsWith('menu-item:')
                ? { sourceMenuItemId: connection.sourceHandle.slice('menu-item:'.length) }
                : {}),
            }),
          ],
          'connect nodes',
        ),
      );
    },
    [commitRuntimeBatch],
  );

  const handleConnectStart: OnConnectStart = useCallback(
    (_event, params) => {
      connectionPinnedNodeIdsRef.current = new Set(params.nodeId ? [params.nodeId] : []);
      const current = runtimeRef.current;
      if (current) projectVisibleFlowNodes(current, true);
    },
    [projectVisibleFlowNodes],
  );

  const handleConnectEnd: OnConnectEnd = useCallback(() => {
    connectionPinnedNodeIdsRef.current = new Set();
    const current = runtimeRef.current;
    if (current && projectVisibleFlowNodes(current, true)) refreshInteractiveFlowEdges(current);
  }, [projectVisibleFlowNodes, refreshInteractiveFlowEdges]);

  const handleReconnect: OnReconnect<MapFlowEdge> = useCallback(
    (oldEdge, connection) => {
      const current = runtimeRef.current;
      if (!current || !connection.source || !connection.target) return;
      const source = current.nodesById.get(connection.source);
      const target = current.nodesById.get(connection.target);
      if (!source || !target || source.id === target.id) return;
      const edge = current.edgesById.get(oldEdge.id);
      const sourceFeatureId = connection.sourceHandle?.startsWith('feature:')
        ? connection.sourceHandle.slice('feature:'.length)
        : undefined;
      const sourceMenuItemId = connection.sourceHandle?.startsWith('menu-item:')
        ? connection.sourceHandle.slice('menu-item:'.length)
        : undefined;
      if (
        !edge ||
        (edge.source === source.id &&
          edge.target === target.id &&
          edge.sourceFeatureId === sourceFeatureId &&
          edge.sourceMenuItemId === sourceMenuItemId)
      )
        return;
      commitRuntimeBatch(
        createApplicationMapPatchBatch(
          [
            createEdgeUpsertPatch({
              ...edge,
              source: source.id,
              target: target.id,
              relation: relationFor(source, target),
              sourceFeatureId,
              sourceMenuItemId,
            }),
          ],
          'reconnect nodes',
        ),
      );
    },
    [commitRuntimeBatch],
  );

  const handleReconnectStart = useCallback(
    (_event: React.MouseEvent, edge: MapFlowEdge) => {
      reconnectingEdgeIdRef.current = edge.id;
      connectionPinnedNodeIdsRef.current = new Set([edge.source, edge.target]);
      const current = runtimeRef.current;
      if (current) {
        projectVisibleFlowNodes(current, true, [edge.source, edge.target]);
        refreshInteractiveFlowEdges(current);
      }
    },
    [projectVisibleFlowNodes, refreshInteractiveFlowEdges],
  );

  const handleReconnectEnd = useCallback(() => {
    reconnectingEdgeIdRef.current = undefined;
    connectionPinnedNodeIdsRef.current = new Set();
    const current = runtimeRef.current;
    if (!current) return;
    projectVisibleFlowNodes(current, true);
    refreshInteractiveFlowEdges(current);
  }, [projectVisibleFlowNodes, refreshInteractiveFlowEdges]);

  const isValidConnection = useCallback<
    NonNullable<ReactFlowProps<MapFlowNode, MapFlowEdge>['isValidConnection']>
  >((connection) => {
    if (!connection.source || !connection.target || connection.source === connection.target) {
      return false;
    }
    const current = runtimeRef.current;
    if (!current) return false;
    const source = current.nodesById.get(connection.source);
    const target = current.nodesById.get(connection.target);
    if (!source || !target) return false;
    if (connection.sourceHandle?.startsWith('feature:')) {
      const featureId = connection.sourceHandle.slice('feature:'.length);
      return source.kind === 'surface' && source.features.some((item) => item.id === featureId);
    }
    if (connection.sourceHandle?.startsWith('menu-item:')) {
      const menuItemId = connection.sourceHandle.slice('menu-item:'.length);
      return source.kind === 'menu' && source.items.some((item) => item.id === menuItemId);
    }
    return source.kind !== 'surface' && source.kind !== 'menu';
  }, []);

  const handleEdgesDelete = useCallback(
    (edges: MapFlowEdge[]) => {
      const current = runtimeRef.current;
      if (!current || edges.length === 0) return;
      commitRuntimeBatch(
        createApplicationMapPatchBatch(
          edges.map((edge) => createEdgeRemovePatch(edge.id)),
          'delete edges',
        ),
      );
    },
    [commitRuntimeBatch],
  );

  const handleDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const raw = event.dataTransfer.getData(APPLICATION_MAP_DRAG_MIME);
      if (!raw) return;
      try {
        const item = JSON.parse(raw) as ApplicationMapPaletteItem;
        const position = flowRef.current?.screenToFlowPosition({
          x: event.clientX,
          y: event.clientY,
        });
        addNode(item.kind, position, undefined, item.surfaceKind, item.pageType);
      } catch {
        // Ignore invalid external drag payloads.
      }
    },
    [addNode],
  );

  const handleFlowInit = useCallback(
    (instance: ReactFlowInstance<MapFlowNode, MapFlowEdge>) => {
      flowRef.current = instance;
      const viewport = instance.getViewport();
      canvasViewportRef.current = viewport;
      canvasEdgesRef.current?.setViewport(viewport);
      scheduleViewportUiUpdate(viewport);
    },
    [scheduleViewportUiUpdate],
  );

  const handleNodeClick = useCallback(
    (_event: React.MouseEvent, node: MapFlowNode) => {
      if (!node.id.startsWith(IMPLEMENTATION_NODE_PREFIX)) selectNode(node.id);
    },
    [selectNode],
  );

  const handlePaneClick = useCallback(() => {
    const edgeId = hoveredEdgeIdRef.current;
    selectNode(undefined);
    applySelectedEdgeId(edgeId);
    setContextMenu(undefined);
  }, [applySelectedEdgeId, selectNode]);

  const handleEdgeClick = useCallback(
    (_event: React.MouseEvent, edge: MapFlowEdge) => {
      selectNode(undefined);
      applySelectedEdgeId(edge.id);
      setContextMenu(undefined);
    },
    [applySelectedEdgeId, selectNode],
  );

  const handleStagePointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('.react-flow__edge, .react-flow__edgeupdater')) {
        pendingEdgePointerRef.current = undefined;
        if (edgeHoverFrameRef.current !== undefined) {
          window.cancelAnimationFrame(edgeHoverFrameRef.current);
          edgeHoverFrameRef.current = undefined;
        }
        return;
      }
      const overNodeOrHandle = Boolean(
        target?.closest(
          '.react-flow__node, .react-flow__handle, .canvas-tool-rail, .canvas-zoom-hud',
        ),
      );
      pendingEdgePointerRef.current =
        nodeDraggingRef.current || canvasInteractingRef.current || overNodeOrHandle
          ? undefined
          : { clientX: event.clientX, clientY: event.clientY };
      if (edgeHoverFrameRef.current !== undefined) return;
      edgeHoverFrameRef.current = window.requestAnimationFrame(() => {
        edgeHoverFrameRef.current = undefined;
        const pointer = pendingEdgePointerRef.current;
        const edgeId = pointer
          ? canvasEdgesRef.current?.hitTestClientPoint(
              pointer.clientX,
              pointer.clientY,
              hoveredEdgeIdRef.current ? 18 : 12,
            )
          : undefined;
        applyHoveredEdgeId(edgeId);
      });
    },
    [applyHoveredEdgeId],
  );

  const handleStagePointerLeave = useCallback(() => {
    pendingEdgePointerRef.current = undefined;
    applyHoveredEdgeId(undefined);
  }, [applyHoveredEdgeId]);

  const handleNodeContextMenu = useCallback(
    (event: React.MouseEvent, node: MapFlowNode) => {
      event.preventDefault();
      if (node.id.startsWith(IMPLEMENTATION_NODE_PREFIX)) return;
      selectNode(node.id);
      setContextMenu({ x: event.clientX, y: event.clientY, nodeId: node.id });
    },
    [selectNode],
  );

  const handleNodeDragStart: OnNodeDrag<MapFlowNode> = useCallback(
    (_event, node) => {
      applySelectedNodeId(node.id);
      if (positionCommitFrameRef.current !== undefined) {
        window.cancelAnimationFrame(positionCommitFrameRef.current);
        positionCommitFrameRef.current = undefined;
      }
      pendingPositionsRef.current = new Map();
      invalidatePendingLoadForLocalInteraction();
      nodeDraggingRef.current = true;
      canvasInteractingRef.current = true;
      setInteracting(true);
    },
    [applySelectedNodeId, invalidatePendingLoadForLocalInteraction],
  );

  const handleNodeDragStop = useCallback(() => {
    nodeDraggingRef.current = false;
    canvasInteractingRef.current = false;
    setInteracting(false);
    commitPendingNodePositions();
    publishTransientEdgePositions();
  }, [commitPendingNodePositions, publishTransientEdgePositions]);

  const handleMoveStart = useCallback(() => {
    invalidatePendingLoadForLocalInteraction();
    canvasInteractingRef.current = true;
    setInteracting(true);
  }, [invalidatePendingLoadForLocalInteraction]);

  const handleMove = useCallback(
    (_event: MouseEvent | TouchEvent | null, viewport: Viewport) => {
      canvasViewportRef.current = viewport;
      canvasEdgesRef.current?.setViewport(viewport);
      scheduleViewportUiUpdate(viewport);
    },
    [scheduleViewportUiUpdate],
  );

  const handleMoveEnd = useCallback(
    (_event: MouseEvent | TouchEvent | null, viewport: Viewport) => {
      canvasViewportRef.current = viewport;
      canvasEdgesRef.current?.setViewport(viewport);
      if (nodeDraggingRef.current) {
        return;
      }
      canvasInteractingRef.current = false;
      setInteracting(false);
    },
    [],
  );

  const handleDragOver = useCallback((event: React.DragEvent) => {
    if (event.dataTransfer.types.includes(APPLICATION_MAP_DRAG_MIME)) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }
  }, []);

  if (!applicationId) {
    return (
      <div className="application-map-workspace__blocking">
        网站地图仅在有 applicationId 的 PC Shell 中启用。
      </div>
    );
  }

  if (loading && !runtime) {
    return (
      <div className="application-map-workspace__blocking">
        <LoaderCircle className="is-spinning" /> 正在加载应用地图…
      </div>
    );
  }

  if (legacyState) {
    return (
      <section className="application-map-legacy">
        <div className="application-map-legacy__card">
          <AlertTriangle size={28} />
          <h2>检测到旧版应用地图</h2>
          <p>
            当前服务器保存的是 schema v1 技术资源图。v2 使用“界面 → 功能点 → 实现资源”模型，
            不会自动迁移旧版的人工说明、位置和基线。
          </p>
          {error ? (
            <div className="application-map-banner application-map-banner--danger">{error}</div>
          ) : null}
          <div className="application-map-legacy__actions">
            <button
              type="button"
              onClick={() => downloadJson(legacyState, `${applicationId}-application-map-v1.json`)}
            >
              <Download size={14} /> 导出旧版 JSON
            </button>
            <button
              type="button"
              className="is-primary"
              disabled={scanning}
              onClick={() => void rebuildLegacy()}
            >
              {scanning ? (
                <LoaderCircle size={14} className="is-spinning" />
              ) : (
                <ScanSearch size={14} />
              )}
              重新扫描并重建 v2
            </button>
          </div>
          <small>只有扫描与保存全部成功后，服务器上的 v1 才会被替换。</small>
        </div>
      </section>
    );
  }

  return (
    <section className="application-map-workspace">
      <header className="application-map-toolbar">
        <div className="application-map-toolbar__identity">
          <LayoutDashboard size={16} />
          <div>
            <strong>{runtime?.graphMeta.name ?? '应用网站地图'}</strong>
            <span>{statusText}</span>
          </div>
        </div>
        <div className="application-map-toolbar__actions">
          <button
            type="button"
            disabled={scanning || historyApplying}
            onClick={() => void scan()}
            title="扫描现有应用"
          >
            <ScanSearch size={14} /> 扫描
          </button>
          <button type="button" onClick={() => void askAi('application')} title="使用 AI 规划应用">
            <Bot size={14} /> AI 规划
          </button>
          {planSession && !['discarded'].includes(planSession.status) ? (
            <span className="application-map-toolbar__plan-progress" title="AI 逐节点生成进度">
              {planCompletedCount}/{planTotalCount}
            </span>
          ) : null}
          {planIsOpen ? (
            <>
              <button
                type="button"
                className={followGeneration ? 'is-active' : undefined}
                onClick={() => setFollowGeneration((value) => !value)}
                title={followGeneration ? '关闭跟随生成' : '跟随当前生成节点'}
                aria-pressed={followGeneration}
              >
                <Focus size={14} /> 跟随
              </button>
              <button
                type="button"
                onClick={() =>
                  void controlPlan(planSession?.status === 'paused' ? 'resume' : 'pause')
                }
                title={planSession?.status === 'paused' ? '继续 AI 规划' : '暂停 AI 规划'}
              >
                {planSession?.status === 'paused' ? <Play size={14} /> : <Pause size={14} />}
                {planSession?.status === 'paused' ? '继续' : '暂停'}
              </button>
            </>
          ) : null}
          <i />
          <button
            type="button"
            disabled={historyApplying || !historyRef.current.canUndo}
            onClick={undo}
            title="撤销"
          >
            <Undo2 size={14} />
          </button>
          <button
            type="button"
            disabled={historyApplying || !historyRef.current.canRedo}
            onClick={redo}
            title="重做"
          >
            <Redo2 size={14} />
          </button>
          <button
            type="button"
            disabled={!selectedFeatureId}
            className={implementationExpanded ? 'is-active' : undefined}
            onClick={() => setImplementationExpanded(!implementationExpanded)}
            title="展开当前功能点的实现依赖"
          >
            <Braces size={14} /> 实现
          </button>
          <button
            type="button"
            disabled={layouting || historyApplying}
            onClick={() => autoLayout()}
            title="自动布局"
          >
            {layouting || historyApplying ? (
              <LoaderCircle size={14} className="is-spinning" />
            ) : (
              <GitCompareArrows size={14} />
            )}{' '}
            布局
          </button>
          <button
            type="button"
            disabled={layouting || historyApplying}
            title="切换布局方向"
            onClick={() =>
              autoLayout(
                runtime?.graphMeta.layoutDirection === 'horizontal' ? 'vertical' : 'horizontal',
              )
            }
          >
            {runtime?.graphMeta.layoutDirection === 'horizontal' ? (
              <ArrowRightLeft size={14} />
            ) : (
              <ArrowDownToLine size={14} />
            )}
          </button>
          <i />
          <button
            type="button"
            disabled={
              !dirty ||
              loading ||
              saving ||
              layouting ||
              conflict ||
              historyApplying ||
              planPreviewVisible
            }
            onClick={() => void save()}
            title="保存 Ctrl+S"
          >
            {saving ? <LoaderCircle size={14} className="is-spinning" /> : <Save size={14} />} 保存
          </button>
          <button
            type="button"
            disabled={
              loading || saving || layouting || conflict || historyApplying || planPreviewVisible
            }
            onClick={() => void confirmBaseline()}
            title="确认基线"
          >
            <CheckCircle2 size={14} /> 确认基线
          </button>
          <button
            type="button"
            disabled={!serverState?.baseline || historyApplying}
            onClick={restoreBaseline}
            title="恢复最近基线"
          >
            <RotateCcw size={14} />
          </button>
          <button
            type="button"
            title="导出 PNG"
            onClick={() =>
              void exportElementAsPng(stageRef.current, `${applicationId}-application-map.png`)
            }
          >
            <Download size={14} />
          </button>
        </div>
      </header>

      {error || conflict || remoteUpdateAvailable ? (
        <div
          className={`application-map-banner${conflict ? ' application-map-banner--danger' : ''}`}
        >
          <AlertTriangle size={15} />
          <span>
            {error ?? (remoteUpdateAvailable ? '服务器地图已更新，本地修改尚未保存。' : '')}
          </span>
          {conflict || remoteUpdateAvailable ? (
            <>
              <button type="button" onClick={exportDraft}>
                <Download size={13} /> 导出本地副本
              </button>
              <button type="button" onClick={() => void loadServer('manual')}>
                <RefreshCw size={13} /> 加载服务器版本
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      {planSession?.status === 'staged' ? (
        <div className="application-map-plan-ready" role="status">
          <CheckCircle2 size={17} />
          <span>
            <strong>AI 规划已完成，正在预览临时方案</strong>
            <small>
              {planSurfaceCount} 个界面 · {planMenuItemCount} 个菜单项 · {planFeatureCount} 个功能点
              · 正式地图仍为 r{serverState?.revision ?? planSession.baseRevision}
            </small>
          </span>
          {planSession.stageId ? (
            <button
              type="button"
              className="is-primary"
              disabled={planCommitting || remoteUpdateAvailable}
              onClick={() => void commitStagedPlan()}
            >
              {planCommitting ? (
                <LoaderCircle size={14} className="is-spinning" />
              ) : (
                <CheckCircle2 size={14} />
              )}
              {planCommitting ? '正在写入' : '确认写入地图'}
            </button>
          ) : (
            <button
              type="button"
              className="is-primary"
              disabled={planCommitting || remoteUpdateAvailable}
              onClick={() => void prepareStagedPlanCommit()}
            >
              {planCommitting ? (
                <LoaderCircle size={14} className="is-spinning" />
              ) : (
                <RefreshCw size={14} />
              )}
              {planCommitting ? '正在恢复' : '恢复确认入口'}
            </button>
          )}
          <button
            type="button"
            disabled={planCommitting}
            onClick={() => void controlPlan('discard')}
          >
            <Trash2 size={14} /> 放弃方案
          </button>
        </div>
      ) : null}

      <div
        ref={stageRef}
        className={`application-map-stage application-map-stage--lod-${nodeLod}${
          interacting ? ' application-map-stage--interacting' : ''
        }`}
        onPointerMove={handleStagePointerMove}
        onPointerLeave={handleStagePointerLeave}
      >
        <ApplicationMapCanvasEdges
          ref={canvasEdgesRef}
          index={edgeIndex}
          labelsVisible={edgeLabelsVisible}
          hoveredEdgeId={hoveredEdgeId}
          selectedEdgeId={selectedEdgeId}
        />
        <ApplicationMapEdgeLabelsProvider visible={edgeLabelsVisible}>
          <ReactFlow<MapFlowNode, MapFlowEdge>
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onInit={handleFlowInit}
            onNodesChange={handleNodesChange}
            onEdgesDelete={handleEdgesDelete}
            onConnect={handleConnect}
            onConnectStart={handleConnectStart}
            onConnectEnd={handleConnectEnd}
            onReconnect={handleReconnect}
            onReconnectStart={handleReconnectStart}
            onReconnectEnd={handleReconnectEnd}
            isValidConnection={isValidConnection}
            onNodeClick={handleNodeClick}
            onEdgeClick={handleEdgeClick}
            onPaneClick={handlePaneClick}
            onNodeContextMenu={handleNodeContextMenu}
            onNodeDragStart={handleNodeDragStart}
            onNodeDragStop={handleNodeDragStop}
            onMoveStart={handleMoveStart}
            onMove={handleMove}
            onMoveEnd={handleMoveEnd}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            defaultViewport={(runtime?.graphMeta.viewport ?? { x: 0, y: 0, zoom: 1 }) as Viewport}
            fitView={runtime?.nodeOrder.length === 0}
            minZoom={0.15}
            maxZoom={2}
            snapToGrid
            snapGrid={SNAP_GRID}
            panOnDrag={activeTool === 'pan' ? true : AUXILIARY_PAN_BUTTONS}
            elementsSelectable={false}
            selectionOnDrag={false}
            selectNodesOnDrag={false}
            nodesDraggable={activeTool === 'select'}
            edgesReconnectable
            connectionRadius={32}
            reconnectRadius={24}
            connectionLineComponent={ApplicationMapConnectionLine}
            connectionLineStyle={CONNECTION_LINE_STYLE}
            onlyRenderVisibleElements
            deleteKeyCode={null}
            defaultEdgeOptions={DEFAULT_EDGE_OPTIONS}
            proOptions={PRO_OPTIONS}
          >
            <Background variant={BackgroundVariant.Lines} gap={24} size={1} color="#d8e2ef" />
            <Controls showInteractive={false} position="bottom-left" />
          </ReactFlow>
        </ApplicationMapEdgeLabelsProvider>

        <CanvasToolRail
          activeTool={activeTool}
          spacePanActive={false}
          focusSelectionDisabled={!selectedNodeId}
          onSelectTool={() => setActiveTool('select')}
          onPanTool={() => setActiveTool('pan')}
          onFit={fitApplicationMap}
          onCenter={() => void flowRef.current?.setCenter(0, 0, { zoom: 1, duration: 220 })}
          onFocusSelection={() => selectedNodeId && focusNode(selectedNodeId)}
          actions={[
            {
              id: 'fit',
              title: '适应画布',
              icon: <Focus size={14} />,
              onClick: fitApplicationMap,
            },
            {
              id: 'add',
              title:
                selectedNodeId && runtime?.nodesById.get(selectedNodeId)?.kind === 'surface'
                  ? '为当前界面添加功能点'
                  : '添加页面',
              icon: <Plus size={14} />,
              onClick: () => {
                const selected = selectedNodeId
                  ? runtime?.nodesById.get(selectedNodeId)
                  : undefined;
                if (selected?.kind === 'surface') addFeature(selected.id);
                else addNode('surface', undefined, selectedNodeId, 'page');
              },
            },
          ]}
        />
        <CanvasZoomHud
          scale={zoom}
          menuOpen={zoomMenuOpen}
          menuRef={zoomMenuRef}
          showMinimap={false}
          onZoomOut={() => void flowRef.current?.zoomOut({ duration: 140 })}
          onZoomIn={() => void flowRef.current?.zoomIn({ duration: 140 })}
          onToggleMenu={() => setZoomMenuOpen((value) => !value)}
          onSelectScale={(scale) => {
            setZoomMenuOpen(false);
            void flowRef.current?.zoomTo(scale, { duration: 160 });
          }}
          onFit={fitApplicationMap}
        />
      </div>

      {contextMenu ? (
        <div
          className="application-map-context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <strong>新增子节点</strong>
          {runtime?.nodesById.get(contextMenu.nodeId)?.kind === 'surface' ? (
            <button
              type="button"
              onClick={() => {
                addFeature(contextMenu.nodeId);
                setContextMenu(undefined);
              }}
            >
              <Plus size={13} /> 新增功能点
            </button>
          ) : null}
          {APPLICATION_MAP_PALETTE.filter((item) => item.kind !== 'entry').map((item) => (
            <button
              key={`${item.kind}:${item.surfaceKind ?? ''}:${item.pageType ?? ''}`}
              type="button"
              onClick={() =>
                addNode(item.kind, undefined, contextMenu.nodeId, item.surfaceKind, item.pageType)
              }
            >
              <Plus size={13} /> {item.label}
            </button>
          ))}
          <i />
          <button type="button" onClick={() => duplicateNode(contextMenu.nodeId)}>
            <Copy size={13} /> 复制节点
          </button>
          <button type="button" onClick={() => deleteNode(contextMenu.nodeId)}>
            <Trash2 size={13} /> 删除节点
          </button>
        </div>
      ) : null}
    </section>
  );
}

export function ApplicationMapWorkspace(props: ApplicationMapWorkspaceProps) {
  return (
    <ReactFlowProvider>
      <ApplicationMapWorkspaceInner {...props} />
    </ReactFlowProvider>
  );
}
