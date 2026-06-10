import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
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
import { createFlowCanvasNode } from '../flow-document';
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
import { exportFlowCanvasImage } from '../flow-export';
import type {
  FlowCanvasCallbacks,
  FlowCanvasEdge,
  FlowCanvasNode,
  FlowCanvasProps,
  FlowEdgeAddNodePayload,
  FlowEdgeContextMenuState,
  FlowEdgeMenuAction,
  FlowNodeContextMenuState,
  FlowNodeMenuAction,
  FlowNodeSelectorState,
  FlowNodeType,
  FlowViewport,
} from '../types';
import { FlowCanvasProvider } from './FlowCanvasContext';
import { FlowEdge } from './FlowEdge';
import { FlowEdgeContextMenu } from './FlowEdgeContextMenu';
import { FlowNodeContextMenu } from './FlowNodeContextMenu';
import { FlowNodeView } from './FlowNode';
import { FlowNodeSelectorPanel } from './FlowNodeSelectorPanel';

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
};

const FLOW_EDGE_TYPES = {
  flowEdge: FlowEdge,
};

const DEFAULT_EDGE_OPTIONS = {
  type: 'flowEdge',
  markerEnd: {
    type: MarkerType.ArrowClosed,
  },
  style: {
    strokeWidth: 2,
  },
};

const SHORT_ID_SPACE = 36 ** 6;
const FLOW_NODE_WIDTH = 136;
const FLOW_NODE_HEIGHT = 58;
const FLOW_INSERT_PANEL_WIDTH = 360;
const FLOW_INSERT_PANEL_HEIGHT = 440;
const FLOW_CONTEXT_MENU_WIDTH = 200;
const FLOW_CONTEXT_MENU_HEIGHT = 188;
const FIT_VIEW_MAX_ZOOM = 1;

const DEFAULT_FLOW_EDGE_PROPERTIES = {
  label: '',
  limitType: 'I',
  canIgnore: 'F',
};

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

function canConnect(
  connection: { source?: string | null; target?: string | null },
  nodes: FlowCanvasNode[],
  edges: FlowCanvasEdge[],
) {
  if (!connection.source || !connection.target || connection.source === connection.target) {
    return false;
  }
  const sourceNode = nodes.find((node) => node.id === connection.source);
  const targetNode = nodes.find((node) => node.id === connection.target);
  if (
    !sourceNode ||
    !targetNode ||
    sourceNode.data.nodeType === 'end' ||
    targetNode.data.nodeType === 'start'
  ) {
    return false;
  }
  return !edges.some(
    (edge) => edge.source === connection.source && edge.target === connection.target,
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
  type: FlowNodeType,
  nodes: FlowCanvasNode[],
  replaceNodeId?: string | undefined,
): boolean {
  return type !== 'start' || !hasStartNode(nodes, replaceNodeId);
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
  nodes,
  edges,
  readOnly,
  focusNodeRequest,
  selectedElement,
  initialViewport,
  activeCanvasTool: externalActiveTool,
  onActiveCanvasToolChange,
  onCanvasRuntimeReady,
  onCanvasExportReady,
  onNodesChange,
  onEdgesChange,
  onGraphChange,
  onSelectElement,
}: FlowCanvasProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<ReactFlowInstance<FlowCanvasNode, FlowCanvasEdge> | null>(null);
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const pendingPositionGraphRef = useRef<{
    nodes: FlowCanvasNode[];
    edges: FlowCanvasEdge[];
  } | null>(null);
  const [localActiveTool, setLocalActiveTool] = useState<CanvasToolMode>('select');
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const [isViewportPanning, setIsViewportPanning] = useState(false);
  const [zoom, setZoom] = useState(
    initialViewport ? Math.min(initialViewport.zoom, FIT_VIEW_MAX_ZOOM) : 1,
  );
  const [viewport, setViewport] = useState<FlowViewport>(
    initialViewport
      ? { ...initialViewport, zoom: Math.min(initialViewport.zoom, FIT_VIEW_MAX_ZOOM) }
      : { x: 0, y: 0, zoom: 1 },
  );
  const [viewportSize, setViewportSize] = useState({ width: 1, height: 1 });
  const [showZoomMenu, setShowZoomMenu] = useState(false);
  const [selectorPanel, setSelectorPanel] = useState<FlowNodeSelectorState | null>(null);
  const [contextMenu, setContextMenu] = useState<FlowNodeContextMenuState | null>(null);
  const [edgeContextMenu, setEdgeContextMenu] = useState<FlowEdgeContextMenuState | null>(null);
  const zoomMenuRef = useRef<HTMLDivElement>(null);
  const activeTool = externalActiveTool ?? localActiveTool;
  const setActiveTool = onActiveCanvasToolChange ?? setLocalActiveTool;
  const effectivePan = isSpacePressed || activeTool === 'pan';
  const flowAssetGroups = useMemo(() => buildFlowPaletteAssets(), []);

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  useEffect(() => {
    edgesRef.current = edges;
  }, [edges]);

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
        nodes,
        viewport,
        viewportWidth: viewportSize.width,
        viewportHeight: viewportSize.height,
      }),
    [nodes, viewport, viewportSize.height, viewportSize.width],
  );

  const emitGraphChange = useCallback(
    (nextNodes: FlowCanvasNode[], nextEdges: FlowCanvasEdge[]) => {
      onGraphChange(nextNodes, nextEdges);
    },
    [onGraphChange],
  );

  const flushPendingPositionGraph = useCallback(() => {
    const pending = pendingPositionGraphRef.current;
    if (!pending) {
      return;
    }
    pendingPositionGraphRef.current = null;
    emitGraphChange(pending.nodes, pending.edges);
  }, [emitGraphChange]);

  const handleNodesChange = useCallback(
    (changes: NodeChange<FlowCanvasNode>[]) => {
      if (readOnly) {
        return;
      }
      const filteredChanges = changes.filter((change) => {
        return (
          change.type !== 'remove' ||
          Boolean(nodesRef.current.find((item) => item.id === change.id))
        );
      });
      const nextNodes = applyNodeChanges(filteredChanges, nodesRef.current);
      nodesRef.current = nextNodes;
      onNodesChange(nextNodes);

      const persistentChanges = getPersistentNodeChanges(filteredChanges);
      if (persistentChanges.length === 0) {
        return;
      }
      if (isOnlyPositionChanges(filteredChanges)) {
        pendingPositionGraphRef.current = {
          nodes: nextNodes,
          edges: edgesRef.current,
        };
        return;
      }
      emitGraphChange(nextNodes, edgesRef.current);
    },
    [emitGraphChange, onNodesChange, readOnly],
  );

  const handleEdgesChange = useCallback(
    (changes: EdgeChange<FlowCanvasEdge>[]) => {
      if (readOnly) {
        return;
      }
      const nextEdges = applyEdgeChanges(changes, edgesRef.current);
      edgesRef.current = nextEdges;
      onEdgesChange(nextEdges);
      if (getPersistentEdgeChanges(changes).length > 0) {
        emitGraphChange(nodesRef.current, nextEdges);
      }
    },
    [emitGraphChange, onEdgesChange, readOnly],
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (readOnly || !canConnect(connection, nodesRef.current, edgesRef.current)) {
        return;
      }
      const edgeIds = new Set(edgesRef.current.map((edge) => edge.id));
      const edgeId = createShortId(edgeIds, 'edge');
      const sourceNode = nodesRef.current.find((node) => node.id === connection.source);
      const sourceEdges = edgesRef.current.filter((edge) => edge.source === connection.source);
      const nextEdges = addEdge(
        createFlowEdge({
          id: edgeId,
          source: connection.source!,
          target: connection.target!,
          sourceHandle:
            sourceNode?.data.nodeType === 'branch'
              ? buildFlowBranchRouteHandleId(edgeId)
              : connection.sourceHandle,
          targetHandle: connection.targetHandle,
          properties: buildFlowBranchEdgeDefaults(sourceNode?.data.nodeType, sourceEdges),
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
      const nodeIds = new Set(nodesRef.current.map((node) => node.id));
      const nextNode = createFlowCanvasNode({
        id: createShortId(nodeIds, type),
        type: type as FlowNodeType,
        position,
      });
      const nextNodes = [...nodesRef.current, nextNode];
      nodesRef.current = nextNodes;
      onNodesChange(nextNodes);
      onSelectElement({ kind: 'node', id: nextNode.id });
      emitGraphChange(nextNodes, edgesRef.current);
    },
    [emitGraphChange, onNodesChange, onSelectElement, readOnly],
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

  const handleDeleteNode = useCallback(
    (nodeId: string) => {
      if (readOnly) {
        return;
      }
      const targetNode = nodesRef.current.find((node) => node.id === nodeId);
      if (!targetNode) {
        return;
      }
      const nextNodes = nodesRef.current.filter((node) => node.id !== nodeId);
      const nextEdges = edgesRef.current.filter(
        (edge) => edge.source !== nodeId && edge.target !== nodeId,
      );
      nodesRef.current = nextNodes;
      edgesRef.current = nextEdges;
      onNodesChange(nextNodes);
      onEdgesChange(nextEdges);
      onSelectElement({ kind: 'document' });
      emitGraphChange(nextNodes, nextEdges);
    },
    [emitGraphChange, onEdgesChange, onNodesChange, onSelectElement, readOnly],
  );

  const handleDuplicateNode = useCallback(
    (nodeId: string) => {
      if (readOnly) {
        return;
      }
      const sourceNode = nodesRef.current.find((node) => node.id === nodeId);
      if (!sourceNode) {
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
      });
      const nextNodes = [...nodesRef.current, nextNode];
      nodesRef.current = nextNodes;
      onNodesChange(nextNodes);
      onSelectElement({ kind: 'node', id: nextNode.id });
      emitGraphChange(nextNodes, edgesRef.current);
    },
    [emitGraphChange, onNodesChange, onSelectElement, readOnly],
  );

  const handleReplaceNode = useCallback(
    (nodeId: string, type: FlowNodeType) => {
      if (readOnly) {
        return;
      }
      const sourceNode = nodesRef.current.find((node) => node.id === nodeId);
      if (!sourceNode || sourceNode.data.nodeType === 'start') {
        return;
      }
      if (!canCreateNodeType(type, nodesRef.current, nodeId)) {
        return;
      }
      const nextNode = createFlowCanvasNode({
        id: sourceNode.id,
        type,
        position: sourceNode.position,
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
      const newNode = createFlowCanvasNode({
        id: createShortId(nodeIds, type),
        type,
        position: {
          x: Math.round(insertFlowPosition.x - FLOW_NODE_WIDTH / 2),
          y: Math.round(insertFlowPosition.y - FLOW_NODE_HEIGHT / 2),
        },
      });

      const shiftedNodes = new Map<string, FlowCanvasNode>();
      const targetBelowSource = targetNode.position.y >= sourceNode.position.y;
      if (targetBelowSource) {
        const minTargetY = newNode.position.y + FLOW_NODE_HEIGHT + 88;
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
        targetHandle: originalEdge.targetHandle,
        properties: originalEdge.data?.properties,
      });
      const secondEdge = createFlowEdge({
        id: secondEdgeId,
        source: newNode.id,
        target: originalEdge.target,
        sourceHandle: type === 'branch' ? buildFlowBranchRouteHandleId(secondEdgeId) : undefined,
      });

      const nextNodes = [
        ...nodesRef.current.map((node) => shiftedNodes.get(node.id) ?? node),
        newNode,
      ];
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
      emitGraphChange(nextNodes, nextEdges);
      setSelectorPanel(null);
    },
    [
      emitGraphChange,
      handleReplaceNode,
      onEdgesChange,
      onNodesChange,
      onSelectElement,
      readOnly,
      selectorPanel,
    ],
  );

  const handleNodeMenuAction = useCallback(
    (nodeId: string, action: FlowNodeMenuAction) => {
      const node = nodesRef.current.find((item) => item.id === nodeId);
      if (!node) {
        return;
      }
      switch (action) {
        case 'delete':
          handleDeleteNode(nodeId);
          break;
        case 'duplicate':
          handleDuplicateNode(nodeId);
          break;
        case 'change': {
          const screenPosition = instanceRef.current?.flowToScreenPosition({
            x: node.position.x + FLOW_NODE_WIDTH + 24,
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
    [handleDeleteNode, handleDuplicateNode, onSelectElement],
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

  const canvasCallbacks = useMemo<FlowCanvasCallbacks>(
    () => ({
      onAddNodeFromEdge: readOnly ? undefined : handleAddNodeFromEdge,
      onSelectEdge: (edgeId: string) => {
        onSelectElement({ kind: 'edge', id: edgeId });
      },
    }),
    [handleAddNodeFromEdge, onSelectElement, readOnly],
  );

  const renderedNodes = useMemo(
    () =>
      attachFlowBranchSourceHandles(nodes, edges).map(
        (node) =>
          ({
            ...node,
            selected: selectedElement.kind === 'node' && selectedElement.id === node.id,
          }) as FlowCanvasNode,
      ),
    [edges, nodes, selectedElement],
  );

  const renderedEdges = useMemo(
    () =>
      edges.map(
        (edge) =>
          ({
            ...edge,
            selected: selectedElement.kind === 'edge' && selectedElement.id === edge.id,
          }) as FlowCanvasEdge,
      ),
    [edges, selectedElement],
  );

  const handleNodeClick = useCallback(
    (node: FlowCanvasNode) => {
      setContextMenu(null);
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
    void instanceRef.current?.fitView({
      padding: 0.25,
      duration: 180,
      maxZoom: FIT_VIEW_MAX_ZOOM,
    });
    setShowZoomMenu(false);
  }, []);

  const focusNodeById = useCallback((nodeId: string) => {
    if (!nodesRef.current.some((node) => node.id === nodeId)) {
      return;
    }
    void instanceRef.current?.fitView({
      nodes: [{ id: nodeId }],
      padding: 0.35,
      duration: 180,
      maxZoom: FIT_VIEW_MAX_ZOOM,
    });
  }, []);

  const handleFocusSelection = useCallback(() => {
    if (selectedElement.kind !== 'node') {
      return;
    }
    focusNodeById(selectedElement.id);
  }, [focusNodeById, selectedElement]);

  const handleExportImage = useCallback((fileName: string) => {
    return exportFlowCanvasImage({
      wrapper: wrapperRef.current,
      instance: instanceRef.current,
      fileName,
    });
  }, []);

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
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isEditableKeyboardTarget(event.target)) {
        return;
      }
      if (event.code === 'Space') {
        setIsSpacePressed(true);
      }
      const key = getKeyboardKey(event);
      if (key === 'v') {
        setActiveTool('select');
      }
      if (key === 'h') {
        setActiveTool('pan');
      }
    };
    const handleKeyUp = (event: KeyboardEvent) => {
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
  }, [setActiveTool]);

  useEffect(() => {
    if (!onCanvasRuntimeReady) {
      return undefined;
    }
    const runtime: CanvasRendererHostRuntime = {
      zoomIn: handleZoomIn,
      zoomOut: handleZoomOut,
      fitCanvas: handleFit,
      centerCanvas: handleFit,
      focusSelection: handleFocusSelection,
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

  return (
    <div
      ref={wrapperRef}
      className={`flow-canvas${effectivePan ? ' flow-canvas--pan' : ''}${isViewportPanning ? ' flow-canvas--panning' : ''}`}
    >
      <div className="canvas-toolbar-layer">
        <CanvasToolRail
          activeTool={activeTool}
          spacePanActive={isSpacePressed}
          focusSelectionDisabled={selectedElement.kind !== 'node'}
          onSelectTool={() => setActiveTool('select')}
          onPanTool={() => setActiveTool('pan')}
          onFit={handleFit}
          onCenter={handleFit}
          onFocusSelection={handleFocusSelection}
        />
        <CanvasZoomHud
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
            if (initialViewport) {
              const nextViewport = {
                ...initialViewport,
                zoom: Math.min(initialViewport.zoom, FIT_VIEW_MAX_ZOOM),
              };
              setViewport(nextViewport);
              void instance.setViewport(nextViewport, { duration: 0 });
            } else {
              window.setTimeout(() => {
                void instance.fitView({
                  padding: 0.25,
                  duration: 0,
                  maxZoom: FIT_VIEW_MAX_ZOOM,
                });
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
          onNodeClick={(_, node) => handleNodeClick(node)}
          onNodeContextMenu={(event, node) => {
            event.preventDefault();
            event.stopPropagation();
            setEdgeContextMenu(null);
            setSelectorPanel(null);
            if (!readOnly) {
              setContextMenu({
                nodeId: node.id,
                nodeType: node.data.nodeType,
                position: clampContextMenuPosition({
                  x: event.clientX,
                  y: event.clientY,
                }),
              });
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
          onNodeDragStop={flushPendingPositionGraph}
          isValidConnection={(connection) =>
            canConnect(connection, nodesRef.current, edgesRef.current)
          }
          nodesDraggable={!readOnly && !effectivePan}
          nodesConnectable={!readOnly}
          edgesFocusable={!readOnly}
          elementsSelectable={!effectivePan}
          panOnDrag={effectivePan ? [0, 1] : [1]}
          selectionOnDrag={!effectivePan}
          deleteKeyCode={readOnly ? null : ['Backspace', 'Delete']}
          multiSelectionKeyCode="Shift"
          fitView={false}
          snapToGrid
          snapGrid={[16, 16]}
          minZoom={0.2}
          maxZoom={2}
          proOptions={{ hideAttribution: true }}
        ></ReactFlow>
      </FlowCanvasProvider>
      {contextMenu ? (
        <FlowNodeContextMenu
          nodeId={contextMenu.nodeId}
          nodeType={contextMenu.nodeType}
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
  return (
    <ReactFlowProvider>
      <FlowCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
