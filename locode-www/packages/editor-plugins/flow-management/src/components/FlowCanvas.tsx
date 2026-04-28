import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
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
import { buildFlowMinimapModel } from '../flow-minimap';
import { hasFlowNodeDragPayload, readFlowNodeDragPayload } from '../palette';
import type { FlowCanvasEdge, FlowCanvasNode, FlowNodeType, FlowViewport } from '../types';
import { FlowNodeView } from './FlowNode';

const FLOW_NODE_TYPES = {
  flowNode: FlowNodeView,
};

const DEFAULT_EDGE_OPTIONS = {
  type: 'smoothstep',
  markerEnd: {
    type: MarkerType.ArrowClosed,
  },
  style: {
    strokeWidth: 2,
  },
};

const SHORT_ID_SPACE = 36 ** 6;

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

export interface FlowCanvasProps {
  nodes: FlowCanvasNode[];
  edges: FlowCanvasEdge[];
  readOnly?: boolean | undefined;
  focusNodeRequest?: { nodeId: string; token: number } | undefined;
  selectedElement:
    | { kind: 'node'; id: string }
    | { kind: 'edge'; id: string }
    | { kind: 'document' };
  initialViewport?: FlowViewport | undefined;
  activeCanvasTool?: CanvasToolMode | undefined;
  onActiveCanvasToolChange?: ((mode: CanvasToolMode) => void) | undefined;
  onCanvasRuntimeReady?: ((runtime: CanvasRendererHostRuntime | null) => void) | undefined;
  onNodesChange: (nodes: FlowCanvasNode[]) => void;
  onEdgesChange: (edges: FlowCanvasEdge[]) => void;
  onGraphChange: (nodes: FlowCanvasNode[], edges: FlowCanvasEdge[]) => void;
  onSelectElement: (
    selection: { kind: 'node'; id: string } | { kind: 'edge'; id: string } | { kind: 'document' },
  ) => void;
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
  const [zoom, setZoom] = useState(initialViewport?.zoom ?? 1);
  const [viewport, setViewport] = useState<FlowViewport>(
    initialViewport ?? { x: 0, y: 0, zoom: 1 },
  );
  const [viewportSize, setViewportSize] = useState({ width: 1, height: 1 });
  const [showZoomMenu, setShowZoomMenu] = useState(false);
  const zoomMenuRef = useRef<HTMLDivElement>(null);
  const activeTool = externalActiveTool ?? localActiveTool;
  const setActiveTool = onActiveCanvasToolChange ?? setLocalActiveTool;
  const effectivePan = isSpacePressed || activeTool === 'pan';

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
        if (change.type !== 'remove') {
          return true;
        }
        const node = nodesRef.current.find((item) => item.id === change.id);
        return node?.data.nodeType !== 'start';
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
      const nextEdges = addEdge(
        {
          ...connection,
          id: edgeId,
          type: 'smoothstep',
          markerEnd: {
            type: MarkerType.ArrowClosed,
          },
          data: {
            properties: {
              label: '',
              limitType: 'I',
              canIgnore: 'F',
            },
          },
        },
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
    void instanceRef.current?.fitView({ padding: 0.25, duration: 180 });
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
    });
  }, []);

  const handleFocusSelection = useCallback(() => {
    if (selectedElement.kind !== 'node') {
      return;
    }
    focusNodeById(selectedElement.id);
  }, [focusNodeById, selectedElement]);

  useEffect(() => {
    if (!focusNodeRequest) {
      return;
    }
    focusNodeById(focusNodeRequest.nodeId);
  }, [focusNodeById, focusNodeRequest?.nodeId, focusNodeRequest?.token]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        setIsSpacePressed(true);
      }
      if (event.key.toLowerCase() === 'v') {
        setActiveTool('select');
      }
      if (event.key.toLowerCase() === 'h') {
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
    };
    onCanvasRuntimeReady(runtime);
    return () => {
      onCanvasRuntimeReady(null);
    };
  }, [
    handleFit,
    handleFocusSelection,
    handleZoomIn,
    handleZoomOut,
    isSpacePressed,
    isViewportPanning,
    onCanvasRuntimeReady,
    zoom,
  ]);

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
      </div>
      <ReactFlow
        className="flow-canvas__surface"
        nodes={nodes}
        edges={edges}
        nodeTypes={FLOW_NODE_TYPES}
        defaultEdgeOptions={DEFAULT_EDGE_OPTIONS}
        onNodesChange={handleNodesChange}
        onEdgesChange={handleEdgesChange}
        onConnect={handleConnect}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onInit={(instance) => {
          instanceRef.current = instance;
          if (initialViewport) {
            setViewport(initialViewport);
            void instance.setViewport(initialViewport, { duration: 0 });
          } else {
            window.setTimeout(() => {
              void instance.fitView({ padding: 0.25, duration: 0 });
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
        onNodeClick={(_, node) => onSelectElement({ kind: 'node', id: node.id })}
        onEdgeClick={(_, edge) => onSelectElement({ kind: 'edge', id: edge.id })}
        onPaneClick={() => onSelectElement({ kind: 'document' })}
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
        fitView={!initialViewport}
        snapToGrid
        snapGrid={[16, 16]}
        minZoom={0.2}
        maxZoom={2}
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={20} size={1} />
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
      </ReactFlow>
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
