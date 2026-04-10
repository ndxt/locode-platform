import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow,
  type Connection,
  type OnEdgesChange,
  type OnNodesChange,
  type ReactFlowInstance,
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  getPluginFeedbackAccess,
  type CanvasRendererRenderContext,
} from '@shenbi/editor-plugin-api';
import {
  CanvasToolRail,
  CanvasZoomHud,
  type CanvasToolMode,
} from '@shenbi/editor-ui';
import {
  Download,
  Focus,
  GitCompareArrows,
  LayoutDashboard,
  LocateFixed,
  PlusSquare,
  Upload,
} from 'lucide-react';
import {
  applyPullToDocument,
  applyPushToRemoteSnapshot,
  buildDisplayNodes,
  compareDatabaseSchemas,
  createMockRemoteSnapshot,
  getRemoteProjectionNodeId,
  isCurrentMockRemoteSnapshot,
} from '../compare';
import { RelationEdge } from '../edges/RelationEdge';
import {
  ALL_DATABASE_GROUP_ID,
  getVisibleDatabaseGraph,
  normalizeDatabaseDocument,
} from '../document';
import { TableNode } from '../nodes/TableNode';
import { DiffOverviewDrawer } from '../panels/DiffOverviewDrawer';
import { TableManager } from '../panels/TableManager';
import { isMockDatabaseDocument, rehydrateMockDatabaseDocument } from '../mock-data';
import { useDatabaseErStore } from '../store';
import type {
  ColumnDef,
  DatabaseCompareResult,
  DatabaseERDocument,
  RelationEdge as TypedRelationEdge,
  SchemaStatus,
  TableNode as TypedTableNode,
} from '../types';
import { buildErMinimapModel } from './er-minimap';
import '../styles/er.css';

export interface ERCanvasRendererProps {
  context: CanvasRendererRenderContext;
}

const ER_NODE_TYPES = {
  table: TableNode,
};

const ER_EDGE_TYPES = {
  relation: RelationEdge,
};

const DEFAULT_COMPARE_FILTERS: SchemaStatus[] = ['synced', 'remote_only', 'local_only', 'different'];

function getNonSelectionChanges<T extends { type: string }>(changes: readonly T[]): T[] {
  return changes.filter((change) => change.type !== 'select');
}

function mergeRuntimeNodes(
  nextNodes: TypedTableNode[],
  previousNodes: TypedTableNode[],
): TypedTableNode[] {
  const previousNodeMap = new Map(previousNodes.map((node) => [node.id, node]));
  return nextNodes.map((node) => {
    const previousNode = previousNodeMap.get(node.id);
    if (!previousNode) {
      return node;
    }

    return {
      ...node,
      ...(node.data.isRemoteProjection ? { position: previousNode.position } : {}),
      ...(previousNode.width ? { width: previousNode.width } : {}),
      ...(previousNode.height ? { height: previousNode.height } : {}),
      ...(previousNode.measured ? { measured: previousNode.measured } : {}),
      ...(previousNode.dragging ? { dragging: previousNode.dragging } : {}),
      ...(previousNode.selected ? { selected: previousNode.selected } : {}),
    };
  });
}

function hasPersistentNodeChanges(changes: readonly { type: string }[]) {
  return changes.some((change) => change.type !== 'select' && change.type !== 'dimensions');
}

function hasPersistentEdgeChanges(changes: readonly { type: string }[]) {
  return changes.some((change) => change.type !== 'select');
}

function syncRemoteProjectionPositions(
  compareResult: DatabaseCompareResult,
  nextCanvasNodes: TypedTableNode[],
): DatabaseCompareResult {
  const projectionNodeMap = new Map(
    nextCanvasNodes
      .filter((node) => node.data.isRemoteProjection)
      .map((node) => [node.data.tableName, node.position]),
  );

  if (projectionNodeMap.size === 0) {
    return compareResult;
  }

  return {
    ...compareResult,
    remoteSnapshot: {
      ...compareResult.remoteSnapshot,
      tables: compareResult.remoteSnapshot.tables.map((table) => {
        const position = projectionNodeMap.get(table.tableName);
        if (!position) {
          return table;
        }
        return {
          ...table,
          position: { ...position },
        };
      }),
    },
  };
}

function scopeCompareResult(compareResult: DatabaseCompareResult, tableName?: string): DatabaseCompareResult {
  if (!tableName) {
    return compareResult;
  }
  const tables = compareResult.tables.filter((table) => table.tableName === tableName);
  const pushPreview = compareResult.pushPreview.filter((line) => line.includes(tableName));
  const pullPreview = compareResult.pullPreview.filter((line) => line.includes(tableName));
  return {
    ...compareResult,
    tables,
    pushPreview,
    pullPreview,
  };
}

function autoLayout(nodes: TypedTableNode[]): TypedTableNode[] {
  const gapX = 320;
  const gapY = 260;
  const cols = 3;
  return nodes.map((node, index) => ({
    ...node,
    position: {
      x: (index % cols) * gapX + 50,
      y: Math.floor(index / cols) * gapY + 50,
    },
  }));
}

function isEditableTarget(target: EventTarget | null) {
  const element = target instanceof HTMLElement ? target : document.activeElement;
  return element instanceof HTMLElement
    && (element.tagName === 'INPUT'
      || element.tagName === 'TEXTAREA'
      || element.isContentEditable);
}

export function ERCanvasRenderer({ context }: ERCanvasRendererProps) {
  const fileId = context.file.id ?? '';
  const hasFileId = fileId.length > 0;
  const fallbackName = context.file.name ?? '未命名数据库';
  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const reactFlowInstance = useRef<ReactFlowInstance<TypedTableNode, TypedRelationEdge> | null>(null);
  const runtimeReadyRef = useRef(context.canvasHost.interaction?.onRuntimeReady);
  const viewportRef = useRef({ x: 0, y: 0, zoom: 1 });
  const zoomMenuRef = useRef<HTMLDivElement>(null);
  const pendingCompareFitRef = useRef(false);
  const autoDiffFileIdRef = useRef<string | null>(null);
  const mockHydratedFileIdRef = useRef<string | null>(null);

  const [viewport, setViewport] = useState({ x: 0, y: 0, zoom: 1 });
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const [activeTool, setActiveTool] = useState<CanvasToolMode>('select');
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const [isViewportPanning, setIsViewportPanning] = useState(false);
  const [showZoomMenu, setShowZoomMenu] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [pendingConnection, setPendingConnection] = useState<Connection | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [hoveredColumn, setHoveredColumn] = useState<{ nodeId: string; columnName: string } | null>(null);
  const [isNodeDragging, setIsNodeDragging] = useState(false);
  const feedbackAccess = useMemo(
    () => (context.environment.pluginContext ? getPluginFeedbackAccess(context.environment.pluginContext) : undefined),
    [context.environment.pluginContext],
  );

  const currentDocument = useDatabaseErStore((state) => (
    hasFileId ? state.documentsByFileId[fileId] : undefined
  ));
  const compareResult = useDatabaseErStore((state) => (
    hasFileId ? state.compareResultsByFileId[fileId] : undefined
  ));
  const comparePanelOpen = useDatabaseErStore((state) => (
    hasFileId ? Boolean(state.comparePanelOpenByFileId[fileId]) : false
  ));
  const compareFilters = useDatabaseErStore((state) => (
    hasFileId ? (state.compareFiltersByFileId[fileId] ?? DEFAULT_COMPARE_FILTERS) : DEFAULT_COMPARE_FILTERS
  ));
  const focusedCompareTable = useDatabaseErStore((state) => (
    hasFileId ? state.focusedCompareTableByFileId[fileId] : undefined
  ));
  const selectedGroupId = useDatabaseErStore((state) => (
    hasFileId ? (state.selectedGroupByFileId[fileId] ?? ALL_DATABASE_GROUP_ID) : ALL_DATABASE_GROUP_ID
  ));
  const setDocument = useDatabaseErStore((state) => state.setDocument);
  const setActiveDatabaseId = useDatabaseErStore((state) => state.setActiveDatabaseId);
  const setCompareResult = useDatabaseErStore((state) => state.setCompareResult);
  const setComparePanelOpen = useDatabaseErStore((state) => state.setComparePanelOpen);
  const setCompareFilters = useDatabaseErStore((state) => state.setCompareFilters);
  const setFocusedCompareTable = useDatabaseErStore((state) => state.setFocusedCompareTable);

  useEffect(() => {
    setActiveDatabaseId(hasFileId ? fileId : undefined);
  }, [fileId, hasFileId, setActiveDatabaseId]);

  useEffect(() => {
    if (!hasFileId) {
      return;
    }
    setDocument(fileId, normalizeDatabaseDocument(context.content, fallbackName));
  }, [context.content, fallbackName, fileId, hasFileId, setDocument]);

  useEffect(() => {
    if (!hasFileId || !currentDocument || mockHydratedFileIdRef.current === fileId) {
      return;
    }

    mockHydratedFileIdRef.current = fileId;

    if (!isMockDatabaseDocument(currentDocument)) {
      return;
    }

    const nextDocument = rehydrateMockDatabaseDocument(currentDocument);
    const remoteSnapshot = createMockRemoteSnapshot(nextDocument);
    setDocument(fileId, nextDocument);
    setCompareResult(fileId, compareDatabaseSchemas(nextDocument, remoteSnapshot));
    setFocusedCompareTable(fileId, undefined);
    autoDiffFileIdRef.current = fileId;
    context.document?.replaceDocument?.(nextDocument as unknown as Record<string, unknown>);
  }, [
    context.document,
    currentDocument,
    fileId,
    hasFileId,
    setCompareResult,
    setDocument,
    setFocusedCompareTable,
  ]);

  useEffect(() => {
    if (
      !hasFileId
      || !currentDocument
      || autoDiffFileIdRef.current === fileId
    ) {
      return;
    }

    autoDiffFileIdRef.current = fileId;
    const currentRemoteSnapshot = compareResult?.remoteSnapshot;
    const remoteSnapshot = currentRemoteSnapshot && isCurrentMockRemoteSnapshot(currentDocument, currentRemoteSnapshot)
      ? currentRemoteSnapshot
      : createMockRemoteSnapshot(currentDocument);
    setCompareResult(fileId, compareDatabaseSchemas(currentDocument, remoteSnapshot));
    setFocusedCompareTable(fileId, undefined);
  }, [
    compareResult?.remoteSnapshot,
    currentDocument,
    fileId,
    hasFileId,
    setCompareResult,
    setFocusedCompareTable,
  ]);

  useEffect(() => {
    runtimeReadyRef.current = context.canvasHost.interaction?.onRuntimeReady;
  }, [context.canvasHost.interaction]);

  useEffect(() => {
    runtimeReadyRef.current?.({});
    context.document?.reportUndoRedoState({ canUndo: false, canRedo: false });
    return () => {
      runtimeReadyRef.current?.(null);
    };
  }, [context.document]);

  const document = currentDocument ?? normalizeDatabaseDocument(context.content, fallbackName);
  const editableVisibleGraph = useMemo(
    () => getVisibleDatabaseGraph(document, selectedGroupId),
    [document, selectedGroupId],
  );
  const displayDocument = useMemo<DatabaseERDocument>(() => ({
    ...document,
    nodes: buildDisplayNodes(document, compareResult),
  }), [compareResult, document]);
  const visibleGraph = useMemo(
    () => getVisibleDatabaseGraph(displayDocument, selectedGroupId),
    [displayDocument, selectedGroupId],
  );
  const visibleNodeIds = useMemo(
    () => new Set(visibleGraph.nodes.map((node) => node.id)),
    [visibleGraph.nodes],
  );
  const emphasizedEdgeIds = useMemo(() => {
    const edgeIds = new Set<string>();
    if (hoveredEdgeId) {
      edgeIds.add(hoveredEdgeId);
    }
    if (hoveredColumn) {
      const sourceHandleId = `source-${hoveredColumn.columnName}`;
      const targetHandleId = `target-${hoveredColumn.columnName}`;
      for (const edge of visibleGraph.edges) {
        if (
          (edge.source === hoveredColumn.nodeId && edge.sourceHandle === sourceHandleId)
          || (edge.target === hoveredColumn.nodeId && edge.targetHandle === targetHandleId)
        ) {
          edgeIds.add(edge.id);
        }
      }
    }
    return edgeIds;
  }, [hoveredColumn, hoveredEdgeId, visibleGraph.edges]);
  const hasHoverFocus = emphasizedEdgeIds.size > 0;
  const selectedGroupName = useMemo(() => (
    selectedGroupId === ALL_DATABASE_GROUP_ID
      ? '全部'
      : document.groups.find((group) => group.id === selectedGroupId)?.name ?? '未分组'
  ), [document.groups, selectedGroupId]);
  const effectivePan = isSpacePressed || activeTool === 'pan';
  const minimapModel = useMemo(() => buildErMinimapModel({
    nodes: visibleGraph.nodes,
    viewport,
    viewportWidth: viewportSize.width,
    viewportHeight: viewportSize.height,
  }), [viewport, viewportSize.height, viewportSize.width, visibleGraph.nodes]);

  useEffect(() => {
    viewportRef.current = viewport;
    setZoom(viewport.zoom);
  }, [viewport]);

  useEffect(() => {
    if (selectedNodeId && !visibleGraph.nodes.some((node) => node.id === selectedNodeId)) {
      setSelectedNodeId(null);
    }
  }, [selectedNodeId, visibleGraph.nodes]);

  useEffect(() => {
    if (!pendingCompareFitRef.current || visibleGraph.nodes.length === 0) {
      return;
    }

    pendingCompareFitRef.current = false;
    void reactFlowInstance.current?.fitView({
      nodes: visibleGraph.nodes.map((node) => ({ id: node.id })),
      padding: 0.2,
      duration: 220,
      minZoom: 0.35,
      maxZoom: 1.1,
    });
  }, [visibleGraph.nodes]);

  const replaceDocument = useCallback((
    nextDocument: DatabaseERDocument,
    options?: { markDirty?: boolean },
  ) => {
    if (!hasFileId) {
      return;
    }
    setDocument(fileId, nextDocument);
    context.document?.replaceDocument?.(nextDocument as unknown as Record<string, unknown>);
    if (options?.markDirty ?? true) {
      context.document?.markDirty(true);
    }
  }, [context.document, fileId, hasFileId, setDocument]);

  const runDiff = useCallback((tableName?: string, options?: { openPanel?: boolean }) => {
    if (!hasFileId) {
      return undefined;
    }
    const currentRemoteSnapshot = compareResult?.remoteSnapshot;
    const remoteSnapshot = currentRemoteSnapshot && isCurrentMockRemoteSnapshot(document, currentRemoteSnapshot)
      ? currentRemoteSnapshot
      : createMockRemoteSnapshot(document);
    const nextResult = compareDatabaseSchemas(document, remoteSnapshot);
    setCompareResult(fileId, nextResult);
    if (options?.openPanel) {
      setComparePanelOpen(fileId, true);
    }
    setFocusedCompareTable(fileId, tableName);
    if (!tableName) {
      pendingCompareFitRef.current = true;
    }
    return nextResult;
  }, [
    compareResult?.remoteSnapshot,
    document,
    fileId,
    hasFileId,
    setComparePanelOpen,
    setCompareResult,
    setFocusedCompareTable,
  ]);

  const focusTableOnCanvas = useCallback((tableName: string) => {
    if (!hasFileId) {
      return;
    }
    const localNode = document.nodes.find((node) => node.data.tableName === tableName);
    const targetNodeId = localNode?.id ?? getRemoteProjectionNodeId(tableName);
    setSelectedNodeId(targetNodeId);
    setFocusedCompareTable(fileId, tableName);
    void reactFlowInstance.current?.fitView({
      nodes: [{ id: targetNodeId }],
      padding: 0.3,
      duration: 180,
      minZoom: 0.4,
      maxZoom: 1.25,
    });
  }, [document.nodes, fileId, hasFileId, setFocusedCompareTable]);

  const executePull = useCallback((tableName?: string) => {
    if (!hasFileId) {
      return;
    }
    const baseResult = runDiff(tableName, { openPanel: false });
    if (!baseResult) {
      return;
    }
    const scopedResult = scopeCompareResult(baseResult, tableName);
    const nextDocument = applyPullToDocument(document, scopedResult);
    replaceDocument(nextDocument);
    const refreshedResult = compareDatabaseSchemas(nextDocument, baseResult.remoteSnapshot);
    setCompareResult(fileId, refreshedResult);
    setFocusedCompareTable(fileId, comparePanelOpen ? tableName : undefined);
    feedbackAccess?.notifications?.success?.(tableName ? `已同步表「${tableName}」` : '已从真实库同步 ER 结构');
  }, [
    comparePanelOpen,
    document,
    feedbackAccess,
    fileId,
    hasFileId,
    replaceDocument,
    runDiff,
    setCompareResult,
    setFocusedCompareTable,
  ]);

  const executePush = useCallback((tableName?: string) => {
    if (!hasFileId) {
      return;
    }
    const baseResult = runDiff(tableName, { openPanel: false });
    if (!baseResult) {
      return;
    }
    const scopedResult = scopeCompareResult(baseResult, tableName);
    const nextRemoteSnapshot = applyPushToRemoteSnapshot(document, baseResult.remoteSnapshot, scopedResult);
    const refreshedResult = compareDatabaseSchemas(document, nextRemoteSnapshot);
    setCompareResult(fileId, refreshedResult);
    setFocusedCompareTable(fileId, comparePanelOpen ? tableName : undefined);
    feedbackAccess?.notifications?.success?.(tableName ? `已发布表「${tableName}」` : '已将 ER 变更发布到真实库');
  }, [
    comparePanelOpen,
    document,
    feedbackAccess,
    fileId,
    hasFileId,
    runDiff,
    setCompareResult,
    setFocusedCompareTable,
  ]);

  const interactiveNodes = useMemo<TypedTableNode[]>(() => visibleGraph.nodes.map((node): TypedTableNode => ({
    ...node,
      data: {
        ...node.data,
        highlightedColumnName: hoveredColumn?.nodeId === node.id ? hoveredColumn.columnName : null,
        onHoverColumn: (columnName: string | null) => {
          setHoveredColumn(columnName ? { nodeId: node.id, columnName } : null);
        },
        onEditTable: () => {
          setSelectedNodeId(node.id);
        },
        onDiffTable: () => {
          runDiff(node.data.tableName, { openPanel: true });
        },
      onPullTable: () => {
        executePull(node.data.tableName);
      },
      onPushTable: () => {
        executePush(node.data.tableName);
      },
    },
  })), [executePull, executePush, hoveredColumn, runDiff, visibleGraph.nodes]);
  const interactiveEdges = useMemo<TypedRelationEdge[]>(() => visibleGraph.edges.map((edge): TypedRelationEdge => ({
    ...edge,
    data: {
      ...edge.data,
      isEmphasized: emphasizedEdgeIds.has(edge.id),
      isDimmed: hasHoverFocus && !emphasizedEdgeIds.has(edge.id),
    },
  })), [emphasizedEdgeIds, hasHoverFocus, visibleGraph.edges]);
  const [canvasNodes, setCanvasNodes] = useState<TypedTableNode[]>(interactiveNodes);
  const selectedVisibleNodes = useMemo(() => (
    selectedNodeId && visibleNodeIds.has(selectedNodeId)
      ? canvasNodes.filter((node) => node.id === selectedNodeId)
      : []
  ), [canvasNodes, selectedNodeId, visibleNodeIds]);

  useEffect(() => {
    setCanvasNodes((previousNodes) => mergeRuntimeNodes(interactiveNodes, previousNodes));
  }, [interactiveNodes]);

  useEffect(() => {
    const instance = reactFlowInstance.current;
    if (!instance || !document.viewport) {
      return;
    }

    const current = viewportRef.current;
    if (
      current.x === document.viewport.x
      && current.y === document.viewport.y
      && current.zoom === document.viewport.zoom
    ) {
      return;
    }

    void instance.setViewport(document.viewport, { duration: 0 });
    setViewport(document.viewport);
  }, [document.viewport, fileId]);

  useEffect(() => {
    const element = reactFlowWrapper.current;
    if (!element) {
      return;
    }

    const updateSize = () => {
      setViewportSize({
        width: element.clientWidth,
        height: element.clientHeight,
      });
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!showZoomMenu) {
      return;
    }

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('.canvas-zoom-hud')) {
        setShowZoomMenu(false);
      }
    };

    globalThis.document.addEventListener('mousedown', handleClickOutside);
    return () => {
      globalThis.document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showZoomMenu]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target)) {
        return;
      }

      if (event.code === 'Space') {
        event.preventDefault();
        if (!event.repeat) {
          setIsSpacePressed(true);
        }
        return;
      }

      if (event.code === 'KeyV') {
        setActiveTool('select');
        return;
      }

      if (event.code === 'KeyH') {
        setActiveTool('pan');
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        if (!isEditableTarget(event.target)) {
          event.preventDefault();
        }
        setIsSpacePressed(false);
      }
    };

    const handleBlur = () => {
      setIsSpacePressed(false);
      setIsViewportPanning(false);
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('keyup', handleKeyUp, true);
    window.addEventListener('blur', handleBlur, true);

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('keyup', handleKeyUp, true);
      window.removeEventListener('blur', handleBlur, true);
    };
  }, []);

  const onNodesChange: OnNodesChange<TypedTableNode> = useCallback((changes) => {
    const nonSelectionChanges = getNonSelectionChanges(changes);
    if (nonSelectionChanges.length === 0) {
      return;
    }
    const nextCanvasNodes = applyNodeChanges(nonSelectionChanges, canvasNodes) as TypedTableNode[];
    setCanvasNodes(nextCanvasNodes);

    const documentNodeIds = new Set(document.nodes.map((node: TypedTableNode) => node.id));
    const nextVisibleNodeMap = new Map(
      nextCanvasNodes
        .filter((node: TypedTableNode) => documentNodeIds.has(node.id))
        .map((node: TypedTableNode) => [node.id, node]),
    );
    const nextDocument = {
      ...document,
      nodes: document.nodes.map((node: TypedTableNode) => nextVisibleNodeMap.get(node.id) ?? node),
    };

    setDocument(fileId, nextDocument);
    if (compareResult) {
      setCompareResult(fileId, syncRemoteProjectionPositions(compareResult, nextCanvasNodes));
    }
    if (hasPersistentNodeChanges(nonSelectionChanges)) {
      context.document?.replaceDocument?.(nextDocument as unknown as Record<string, unknown>);
      context.document?.markDirty(true);
    }
  }, [canvasNodes, compareResult, context.document, document, fileId, setCompareResult, setDocument]);

  const onEdgesChange: OnEdgesChange<TypedRelationEdge> = useCallback((changes) => {
    const nonSelectionChanges = getNonSelectionChanges(changes);
    if (nonSelectionChanges.length === 0) {
      return;
    }
    const nextVisibleEdges = applyEdgeChanges(nonSelectionChanges, editableVisibleGraph.edges) as TypedRelationEdge[];
    const nextVisibleEdgeMap = new Map(nextVisibleEdges.map((edge: TypedRelationEdge) => [edge.id, edge]));
    const nextDocument = {
      ...document,
      edges: document.edges
        .filter((edge: TypedRelationEdge) => (
          nextVisibleEdgeMap.has(edge.id)
          || !editableVisibleGraph.edges.some((item: TypedRelationEdge) => item.id === edge.id)
        ))
        .map((edge: TypedRelationEdge) => nextVisibleEdgeMap.get(edge.id) ?? edge),
    };

    setDocument(fileId, nextDocument);
    if (hasPersistentEdgeChanges(nonSelectionChanges)) {
      context.document?.replaceDocument?.(nextDocument as unknown as Record<string, unknown>);
      context.document?.markDirty(true);
    }
  }, [context.document, document, editableVisibleGraph.edges, fileId, replaceDocument, setDocument]);

  const onConnect = useCallback((connection: Connection) => {
    setPendingConnection(connection);
  }, []);

  const confirmConnection = (relationType: '1:1' | '1:N' | 'N:1' | 'N:N') => {
    if (!pendingConnection) {
      return;
    }
    replaceDocument({
      ...document,
      edges: addEdge(
        {
          ...pendingConnection,
          id: `relation_${Date.now()}`,
          type: 'relation',
          data: { relationType },
        },
        document.edges,
      ) as TypedRelationEdge[],
    });
    setPendingConnection(null);
  };

  const handleZoomIn = useCallback(() => {
    reactFlowInstance.current?.zoomIn();
  }, []);

  const handleZoomOut = useCallback(() => {
    reactFlowInstance.current?.zoomOut();
  }, []);

  const handleZoomTo = useCallback((nextScale: number) => {
    reactFlowInstance.current?.zoomTo(nextScale);
    setShowZoomMenu(false);
  }, []);

  const handleFitCurrentView = useCallback(() => {
    if (visibleGraph.nodes.length === 0) {
      setShowZoomMenu(false);
      return;
    }
    void reactFlowInstance.current?.fitView({
      nodes: visibleGraph.nodes.map((node) => ({ id: node.id })),
      padding: 0.2,
      duration: 200,
    });
    setShowZoomMenu(false);
  }, [visibleGraph.nodes]);

  const handleCenterCurrentView = useCallback(() => {
    handleFitCurrentView();
  }, [handleFitCurrentView]);

  const handleFocusSelection = useCallback(() => {
    if (selectedVisibleNodes.length === 0) {
      return;
    }
    void reactFlowInstance.current?.fitView({
      nodes: selectedVisibleNodes.map((node) => ({ id: node.id })),
      padding: 0.3,
      duration: 200,
      minZoom: 0.5,
      maxZoom: 1.4,
    });
  }, [selectedVisibleNodes]);

  const handleCreateNewTable = () => {
    const nextTableId = `table_${Date.now()}`;
    replaceDocument({
      ...document,
      nodes: [
        ...document.nodes,
        {
          id: nextTableId,
          type: 'table',
          position: { x: viewport.x * -1 + 240, y: viewport.y * -1 + 180 },
          data: {
            tableName: 'NEW_TABLE',
            ...(selectedGroupId === ALL_DATABASE_GROUP_ID ? {} : { groupId: selectedGroupId }),
            columns: [
              { name: 'ID', type: 'INT', isPrimaryKey: true, syncState: 'added', comment: '主键' },
            ],
            syncState: 'added',
          },
        },
      ],
    });
    setSelectedNodeId(nextTableId);
  };

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    const tableName = event.dataTransfer.getData('application/shenbi-table-name');
    const droppedTableName = tableName || 'NEW_TABLE';
    if (
      !reactFlowWrapper.current
      || document.nodes.some((node: TypedTableNode) => node.data.tableName === droppedTableName)
    ) {
      return;
    }

    const position = reactFlowInstance.current?.screenToFlowPosition({
      x: event.clientX,
      y: event.clientY,
    }) ?? { x: 160, y: 160 };

    replaceDocument({
      ...document,
      nodes: [
        ...document.nodes,
        {
          id: `table_${Date.now()}`,
          type: 'table',
          position,
          data: {
            tableName: droppedTableName,
            ...(selectedGroupId === ALL_DATABASE_GROUP_ID ? {} : { groupId: selectedGroupId }),
            columns: [{ name: 'ID', type: 'INT', isPrimaryKey: true, syncState: 'added' }],
            syncState: 'added',
          },
        },
      ],
    });
  }, [document, replaceDocument, selectedGroupId]);

  const handleUpdateColumns = useCallback((nodeId: string, nextColumns: ColumnDef[]) => {
    replaceDocument({
      ...document,
      nodes: document.nodes.map((node: TypedTableNode) => (
        node.id === nodeId
          ? {
              ...node,
              data: {
                ...node.data,
                columns: nextColumns,
              },
            }
          : node
      )),
    });
  }, [document, replaceDocument]);

  const handleUpdateTableName = useCallback((nodeId: string, name: string) => {
    replaceDocument({
      ...document,
      nodes: document.nodes.map((node: TypedTableNode) => (
        node.id === nodeId
          ? {
              ...node,
              data: {
                ...node.data,
                tableName: name.toUpperCase(),
              },
            }
          : node
      )),
    });
  }, [document, replaceDocument]);

  const handleAutoLayout = () => {
    const nextVisibleNodes = autoLayout(editableVisibleGraph.nodes);
    const nextVisibleNodeMap = new Map(
      nextVisibleNodes.map((node: TypedTableNode) => [node.id, node.position]),
    );
    replaceDocument({
      ...document,
      nodes: document.nodes.map((node: TypedTableNode) => (
        visibleNodeIds.has(node.id)
          ? {
              ...node,
              position: nextVisibleNodeMap.get(node.id) ?? node.position,
            }
          : node
      )),
    });
  };

  const railActions = useMemo(() => ([
    {
      id: 'auto-layout',
      title: '自动布局',
      icon: <LayoutDashboard size={14} />,
      disabled: visibleGraph.nodes.length === 0,
      onClick: handleAutoLayout,
    },
    {
      id: 'fit',
      title: 'Fit View (Shift+1)',
      icon: <Focus size={14} />,
      onClick: handleFitCurrentView,
    },
    {
      id: 'center',
      title: 'Center Stage (Shift+2)',
      icon: <LocateFixed size={14} />,
      onClick: handleCenterCurrentView,
    },
    {
      id: 'focus-selection',
      title: 'Focus Selected Node (Shift+3)',
      icon: <span className="canvas-tool-rail__focus-dot" aria-hidden="true" />,
      disabled: selectedVisibleNodes.length === 0,
      onClick: handleFocusSelection,
    },
  ]), [
    handleAutoLayout,
    handleCenterCurrentView,
    handleFitCurrentView,
    handleFocusSelection,
    selectedVisibleNodes.length,
    editableVisibleGraph.nodes.length,
  ]);

  const selectedNode = useMemo(() => (
    selectedNodeId
      ? displayDocument.nodes.find((node: TypedTableNode) => node.id === selectedNodeId) ?? null
      : null
  ), [displayDocument.nodes, selectedNodeId]);

  const pushPreviewCount = compareResult?.pushPreview.length ?? 0;
  const pullPreviewCount = compareResult?.pullPreview.length ?? 0;
  const activeDiffCount = compareResult?.tables.filter((table) => table.status !== 'synced').length ?? 0;

  return (
    <div
      ref={reactFlowWrapper}
      className={`er-canvas${isViewportPanning ? ' er-canvas--panning' : effectivePan ? ' canvas-cursor-grab' : ''}${isNodeDragging ? ' er-canvas--node-dragging' : ''}`}
    >
      <div className="canvas-toolbar-layer">
        <CanvasToolRail
          activeTool={activeTool}
          spacePanActive={isSpacePressed}
          focusSelectionDisabled={selectedVisibleNodes.length === 0}
          onSelectTool={() => setActiveTool('select')}
          onPanTool={() => setActiveTool('pan')}
          onFit={handleFitCurrentView}
          onCenter={handleCenterCurrentView}
          onFocusSelection={handleFocusSelection}
          actions={railActions}
        />
        <div className="er-canvas__toolbar er-canvas__toolbar--left">
          <button type="button" className="er-canvas__primary-button" onClick={handleCreateNewTable}>
            <PlusSquare size={16} />
            <span>新建表</span>
          </button>
          <button type="button" className="er-canvas__secondary-button" onClick={() => runDiff(undefined, { openPanel: true })}>
            <GitCompareArrows size={16} />
            <span>Diff</span>
          </button>
          <button type="button" className="er-canvas__secondary-button" onClick={() => executePull()}>
            <Download size={16} />
            <span>同步</span>
          </button>
          <button
            type="button"
            className={`er-canvas__sync-button${pushPreviewCount > 0 ? ' er-canvas__sync-button--active' : ''}`}
            onClick={() => executePush()}
          >
            <Upload size={16} />
            <span>发布{pushPreviewCount > 0 ? ` (${pushPreviewCount})` : ''}</span>
          </button>
        </div>
        <div className="er-canvas__toolbar er-canvas__toolbar--right">
          <span className="er-canvas__group-label">当前分组：{selectedGroupName}</span>
          {compareResult ? (
            <span className="er-canvas__pending-badge">
              {activeDiffCount} 项差异 / {pullPreviewCount} 项可同步 / {pushPreviewCount} 项可发布
            </span>
          ) : null}
        </div>
      </div>

      <ReactFlow
        className="canvas-grid"
        nodes={canvasNodes}
        edges={interactiveEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeDragStart={() => {
          setIsNodeDragging(true);
          if (comparePanelOpen) {
            setComparePanelOpen(fileId, false);
          }
        }}
        onNodeDragStop={() => {
          setIsNodeDragging(false);
        }}
        onDragOver={onDragOver}
        onDrop={onDrop}
        nodeTypes={ER_NODE_TYPES}
        edgeTypes={ER_EDGE_TYPES}
        onInit={(instance) => {
          reactFlowInstance.current = instance;
          requestAnimationFrame(() => {
            if (document.viewport) {
              void instance.setViewport(document.viewport, { duration: 0 });
              setViewport(document.viewport);
            } else if (visibleGraph.nodes.length > 0) {
              void instance.fitView({
                nodes: visibleGraph.nodes.map((node) => ({ id: node.id })),
                padding: 0.2,
                duration: 0,
              });
              setViewport(instance.toObject().viewport);
            }
          });
        }}
        onSelectionChange={({ nodes }) => {
          if (nodes.length === 1 && nodes[0]) {
            setSelectedNodeId(nodes[0].id);
          } else if (nodes.length === 0) {
            setSelectedNodeId(null);
          }
        }}
        onEdgeMouseEnter={(_, edge) => {
          setHoveredEdgeId(edge.id);
        }}
        onEdgeMouseLeave={() => {
          setHoveredEdgeId(null);
        }}
        onMove={(_, nextViewport) => {
          setViewport((current) => (
            current.x === nextViewport.x
              && current.y === nextViewport.y
              && current.zoom === nextViewport.zoom
              ? current
              : nextViewport
          ));
        }}
        onMoveStart={() => {
          if (effectivePan) {
            setIsViewportPanning(true);
          }
        }}
        onMoveEnd={(_, nextViewport) => {
          setIsViewportPanning(false);
          replaceDocument({
            ...document,
            viewport: nextViewport,
          }, { markDirty: false });
        }}
        snapToGrid
        snapGrid={[16, 16]}
        deleteKeyCode={['Backspace', 'Delete']}
        multiSelectionKeyCode="Shift"
        proOptions={{ hideAttribution: true }}
        nodesDraggable={!effectivePan}
        elementsSelectable={!effectivePan}
        selectionOnDrag={!effectivePan}
        selectNodesOnDrag={!effectivePan}
        panOnDrag={effectivePan ? [0, 1] : [1]}
      >
        <CanvasZoomHud
          className="nopan"
          scale={zoom}
          minimapModel={minimapModel}
          menuOpen={showZoomMenu}
          menuRef={zoomMenuRef}
          onZoomIn={handleZoomIn}
          onZoomOut={handleZoomOut}
          onToggleMenu={() => setShowZoomMenu((prev) => !prev)}
          onSelectScale={handleZoomTo}
          onFit={handleFitCurrentView}
        />
      </ReactFlow>

      {pendingConnection && (
        <div
          style={{
            position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0,0,0,0.3)', zIndex: 1001,
            display: 'flex', justifyContent: 'center', alignItems: 'center',
          }}
          onClick={() => setPendingConnection(null)}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            style={{
              background: 'var(--color-surface)', borderRadius: '8px',
              padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px',
              boxShadow: '0 10px 30px rgba(0,0,0,0.3)', minWidth: '240px',
            }}
          >
            <h3 style={{ margin: 0, fontSize: '15px' }}>选择关系类型</h3>
            <p style={{ margin: 0, fontSize: '12px', color: 'var(--color-text-muted)' }}>
              {pendingConnection.source} → {pendingConnection.target}
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              {(['1:1', '1:N', 'N:1', 'N:N'] as const).map((relationType) => (
                <button
                  key={relationType}
                  onClick={() => confirmConnection(relationType)}
                  style={{
                    padding: '10px', border: '1px solid var(--color-border)',
                    borderRadius: '6px', background: 'var(--color-surface-sunken)',
                    color: 'var(--color-text)', cursor: 'pointer',
                    fontWeight: 600, fontSize: '14px',
                  }}
                >
                  {relationType}
                </button>
              ))}
            </div>
            <button
              onClick={() => setPendingConnection(null)}
              style={{
                padding: '6px', background: 'transparent', border: 'none',
                color: 'var(--color-text-muted)', cursor: 'pointer', fontSize: '12px',
              }}
            >
              取消
            </button>
          </div>
        </div>
      )}

      <DiffOverviewDrawer
        compareResult={compareResult}
        open={comparePanelOpen}
        focusedTableName={focusedCompareTable}
        filters={compareFilters}
        onClose={() => {
          setComparePanelOpen(fileId, false);
          setFocusedCompareTable(fileId, undefined);
        }}
        onFiltersChange={(filters) => setCompareFilters(fileId, filters)}
        onFocusTable={focusTableOnCanvas}
        onDiffTable={(tableName) => {
          runDiff(tableName, { openPanel: true });
          focusTableOnCanvas(tableName);
        }}
        onPullTable={(tableName) => {
          executePull(tableName);
          focusTableOnCanvas(tableName);
        }}
        onPushTable={(tableName) => {
          executePush(tableName);
          focusTableOnCanvas(tableName);
        }}
        onPullAll={() => executePull()}
        onPushAll={() => executePush()}
      />

      {selectedNode ? (
        <TableManager
          key={selectedNode.id}
          node={selectedNode}
          onClose={() => setSelectedNodeId(null)}
          onUpdateColumns={handleUpdateColumns}
          onUpdateTableName={handleUpdateTableName}
        />
      ) : null}
    </div>
  );
}
