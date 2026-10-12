import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import { getFlowVisualBounds } from '../flow-visual-bounds';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getViewportForBounds,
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
import {
  CanvasToolRail,
  CanvasZoomHud,
  type CanvasToolMode,
} from '@shenbi/editor-ui/canvas-controls';
import type { CanvasRendererHostRuntime } from '@shenbi/editor-plugin-api';
import type { FlowCanvasEdge, FlowCanvasNode } from '../types';
import { InstanceNodeView } from './InstanceNode';
import { InstanceEdge } from './InstanceEdge';
import { buildFlowMinimapModel } from '../flow/flow-minimap';
import { exportFlowCanvasImage } from '../flow-export';
import { buildFlowBranchRouteHandleIds } from '../flow-branch-routes';
import type { InstanceCanvasProps } from '../types';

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
const FIT_VIEW_MAX_ZOOM = 1;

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

function InstanceCanvasInner({
  nodes,
  edges,
  readOnly,
  keyboardScope = 'window',
  fitView = true,
  showMinimap = true,
  focusNodeRequest,
  selectedElement,
  initialViewport,
  activeCanvasTool: externalActiveTool,
  onActiveCanvasToolChange,
  onCanvasRuntimeReady,
  onCanvasExportReady,
  onNodesChange,
  onEdgesChange,
  onSelectElement,
  onNodeProgressOpen,
}: InstanceCanvasProps) {
  const locale = useCurrentLocale();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<ReactFlowInstance<FlowCanvasNode, FlowCanvasEdge> | null>(null);
  const initialViewportAppliedRef = useRef(false);
  const [canvasReady, setCanvasReady] = useState(false);
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const [localActiveTool, setLocalActiveTool] = useState<CanvasToolMode>('pan');
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const [isViewportPanning, setIsViewportPanning] = useState(false);
  const [zoom, setZoom] = useState(initialViewport ? initialViewport.zoom : 1);
  const [viewport, setViewport] = useState(
    initialViewport
      ? { ...initialViewport, zoom: Math.min(initialViewport.zoom, FIT_VIEW_MAX_ZOOM) }
      : { x: 0, y: 0, zoom: 1 },
  );
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [showZoomMenu, setShowZoomMenu] = useState(false);
  const zoomMenuRef = useRef<HTMLDivElement>(null);
  const activeTool = externalActiveTool ?? localActiveTool;
  const setActiveTool = onActiveCanvasToolChange ?? setLocalActiveTool;
  const effectivePan = isSpacePressed || activeTool === 'pan';
  const minZoom = 0.01;

  useEffect(() => {
    const element = wrapperRef.current;
    if (!element) {
      return undefined;
    }
    const updateViewportSize = () => {
      setViewportSize({
        width: element.clientWidth,
        height: element.clientHeight,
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
        edges,
        viewport,
        viewportWidth: viewportSize.width,
        viewportHeight: viewportSize.height,
      }),
    [nodes, edges, viewport, viewportSize.height, viewportSize.width],
  );

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  useEffect(() => {
    edgesRef.current = edges;
  }, [edges]);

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
      onSelectElement({ kind: 'node', id: node.id });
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

  const fitInstance = useCallback(
    (instance: ReactFlowInstance<FlowCanvasNode, FlowCanvasEdge>, duration: number) => {
      const frame = wrapperRef.current;
      if (!frame) return;
      const next = getViewportForBounds(
        getFlowVisualBounds(nodesRef.current, edgesRef.current),
        frame.clientWidth,
        frame.clientHeight,
        minZoom,
        FIT_VIEW_MAX_ZOOM,
        0.2,
      );
      void instance.setViewport(next, { duration });
    },
    [minZoom],
  );

  useEffect(() => {
    const instance = instanceRef.current;
    if (
      initialViewportAppliedRef.current ||
      !canvasReady ||
      !instance ||
      !nodes.length ||
      viewportSize.width <= 0 ||
      viewportSize.height <= 0
    )
      return;
    // API data and visible panel dimensions may arrive after React Flow's onInit.
    // Fit once so runtime refreshes do not overwrite the user's pan or zoom.
    initialViewportAppliedRef.current = true;
    if (fitView) fitInstance(instance, 0);
    else if (initialViewport) void instance.setViewport(initialViewport, { duration: 0 });
  }, [canvasReady, fitInstance, fitView, initialViewport, nodes, viewportSize]);

  const handleFit = useCallback(() => {
    if (instanceRef.current) fitInstance(instanceRef.current, 180);
    setShowZoomMenu(false);
  }, [fitInstance]);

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
    const keyboardTarget = keyboardScope === 'canvas' ? wrapperRef.current : window;
    if (!keyboardTarget) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        isEditableKeyboardTarget(event.target) ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      ) {
        return;
      }
      if (event.code === 'Space') {
        if (keyboardScope === 'canvas') event.preventDefault();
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
    const resetPan = () => setIsSpacePressed(false);
    const handleFocusOut = (event: FocusEvent) => {
      if (
        !(event.relatedTarget instanceof Node) ||
        !wrapperRef.current?.contains(event.relatedTarget)
      ) {
        resetPan();
      }
    };
    keyboardTarget.addEventListener('keydown', handleKeyDown as EventListener);
    keyboardTarget.addEventListener('keyup', handleKeyUp as EventListener);
    if (keyboardScope === 'canvas')
      keyboardTarget.addEventListener('focusout', handleFocusOut as EventListener);
    window.addEventListener('blur', resetPan);
    return () => {
      keyboardTarget.removeEventListener('keydown', handleKeyDown as EventListener);
      keyboardTarget.removeEventListener('keyup', handleKeyUp as EventListener);
      keyboardTarget.removeEventListener('focusout', handleFocusOut as EventListener);
      window.removeEventListener('blur', resetPan);
    };
  }, [keyboardScope, setActiveTool]);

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
      tabIndex={keyboardScope === 'canvas' ? 0 : undefined}
      onPointerDown={
        keyboardScope === 'canvas'
          ? (event) => {
              if (
                !(event.target instanceof HTMLElement) ||
                !event.target.closest('button,input,textarea,select,a')
              ) {
                event.currentTarget.focus({ preventScroll: true });
              }
            }
          : undefined
      }
      className={`flow-canvas flow-canvas--instance${effectivePan ? ' flow-canvas--pan' : ''}${isViewportPanning ? ' flow-canvas--panning' : ''}`}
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
          showMinimap={showMinimap}
          minimapModel={minimapModel}
          onMinimapViewportChange={({ x, y }) => {
            const instance = instanceRef.current;
            if (!instance) return;
            const currentZoom = instance.getZoom();
            void instance.setViewport(
              { x: -x * currentZoom, y: -y * currentZoom, zoom: currentZoom },
              { duration: 0 },
            );
          }}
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
          setCanvasReady(true);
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
        edgesReconnectable={false}
        {...(readOnly ? { deleteKeyCode: null } : {})}
        edgesFocusable={!readOnly}
        elementsSelectable={!effectivePan}
        panOnDrag={effectivePan ? [0, 1] : [1]}
        selectionOnDrag={!effectivePan}
        fitView={false}
        snapToGrid
        snapGrid={[16, 16]}
        minZoom={minZoom}
        maxZoom={2}
        proOptions={{ hideAttribution: true }}
      ></ReactFlow>
      <div
        className="flow-instance-edge-legend"
        role="list"
        aria-label={workflowText('instance.edgeLegend.title')}
      >
        {(['executed', 'repeated', 'pending'] as const).map((state) => (
          <div key={state} className="flow-instance-edge-legend__item" role="listitem">
            <span
              className={`flow-instance-edge-legend__line flow-instance-edge-legend__line--${state}`}
              aria-hidden="true"
            />
            <span>{workflowText(`instance.edgeLegend.${state}`)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function InstanceCanvas(props: InstanceCanvasProps) {
  const locale = useCurrentLocale();
  return (
    <ReactFlowProvider>
      <InstanceCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
