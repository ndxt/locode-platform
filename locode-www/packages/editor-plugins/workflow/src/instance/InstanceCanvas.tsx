import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  applyEdgeChanges,
  applyNodeChanges,
  type EdgeChange,
  type NodeChange,
  type ReactFlowInstance,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { CanvasToolRail, CanvasZoomHud, type CanvasToolMode } from '@shenbi/editor-ui';
import type { CanvasRendererHostRuntime } from '@shenbi/editor-plugin-api';
import type { FlowCanvasEdge, FlowCanvasNode, FlowViewport } from '../types';
import { InstanceNodeView } from './InstanceNode';
import { InstanceEdge } from './InstanceEdge';

const FLOW_NODE_TYPES = {
  flowNode: InstanceNodeView,
};

const FLOW_EDGE_TYPES = {
  flowEdge: InstanceEdge,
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

export interface InstanceCanvasProps {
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
  onSelectElement: (
    selection: { kind: 'node'; id: string } | { kind: 'edge'; id: string } | { kind: 'document' },
  ) => void;
  onNodeProgressOpen?: ((node: FlowCanvasNode) => void) | undefined;
}

function InstanceCanvasInner({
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
  onSelectElement,
  onNodeProgressOpen,
}: InstanceCanvasProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<ReactFlowInstance<FlowCanvasNode, FlowCanvasEdge> | null>(null);
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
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

  const handleNodesChange = useCallback(
    (changes: NodeChange<FlowCanvasNode>[]) => {
      if (readOnly) {
        return;
      }
      const filteredChanges = changes.filter((change) => {
        return change.type !== 'remove' || Boolean(nodesRef.current.find((item) => item.id === change.id));
      });
      const nextNodes = applyNodeChanges(filteredChanges, nodesRef.current);
      nodesRef.current = nextNodes;
      onNodesChange(nextNodes);
    },
    [onNodesChange, readOnly],
  );

  const handleEdgesChange = useCallback(
    (changes: EdgeChange<FlowCanvasEdge>[]) => {
      if (readOnly) {
        return;
      }
      const nextEdges = applyEdgeChanges(changes, edgesRef.current);
      edgesRef.current = nextEdges;
      onEdgesChange(nextEdges);
    },
    [onEdgesChange, readOnly],
  );

  const renderedNodes = useMemo(
    () =>
      nodes.map(
        (node) =>
          ({
            ...node,
            selected: selectedElement.kind === 'node' && selectedElement.id === node.id,
          }) as FlowCanvasNode,
      ),
    [nodes, selectedElement],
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
      onSelectElement({ kind: 'node', id: node.id });
      if (!node.data.instance?.progressEnabled) {
        return;
      }
      onNodeProgressOpen?.(node);
    },
    [onNodeProgressOpen, onSelectElement],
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
        />
      </div>
      <ReactFlow
        className="flow-canvas__surface"
        nodes={renderedNodes}
        edges={renderedEdges}
        nodeTypes={FLOW_NODE_TYPES}
        edgeTypes={FLOW_EDGE_TYPES}
        defaultEdgeOptions={DEFAULT_EDGE_OPTIONS}
        onNodesChange={handleNodesChange}
        onEdgesChange={handleEdgesChange}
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
        }}
        onNodeClick={(_, node) => handleNodeClick(node)}
        onPaneClick={() => {
          onSelectElement({ kind: 'document' });
        }}
        nodesDraggable={false}
        nodesConnectable={false}
        edgesFocusable={!readOnly}
        elementsSelectable={!effectivePan}
        panOnDrag={effectivePan ? [0, 1] : [1]}
        selectionOnDrag={!effectivePan}
        fitView={!initialViewport}
        snapToGrid
        snapGrid={[16, 16]}
        minZoom={0.2}
        maxZoom={2}
        proOptions={{ hideAttribution: true }}
      >
      </ReactFlow>
    </div>
  );
}

export function InstanceCanvas(props: InstanceCanvasProps) {
  return (
    <ReactFlowProvider>
      <InstanceCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
