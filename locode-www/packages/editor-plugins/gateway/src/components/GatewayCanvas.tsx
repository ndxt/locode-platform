// ---------------------------------------------------------------------------
// GatewayCanvas — React Flow canvas wrapper with drag-drop support
// ---------------------------------------------------------------------------

import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useCurrentLocale } from '@shenbi/i18n';
import { gatewayText } from '../i18n';
import {
  ReactFlow,
  type OnNodesChange,
  type OnEdgesChange,
  type OnConnect,
  type Connection,
  type IsValidConnection,
  addEdge,
  applyNodeChanges,
  applyEdgeChanges,
  type ReactFlowInstance,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { CanvasRendererHostRuntime, PluginContext } from '@shenbi/editor-plugin-api';
import {
  CanvasToolRail,
  CanvasZoomHud,
  exportElementAsPng,
  readPaletteDragPayload,
  type CanvasToolMode,
  useExecutionStore,
} from '@shenbi/editor-ui';
import type { ContextValueSchema } from '@shenbi/schema';
import { getContractPropEntries } from '@shenbi/schema';
import { ArrowDown, ArrowRight, Focus, Play } from 'lucide-react';

import { nodeTypes as baseNodeTypes } from '../nodes/node-registry';
import type { NodeMenuAction } from '../nodes/BaseNode';
import { TypedEdge, type TypedEdgeAddNodePayload } from '../edges/TypedEdge';
import { isValidConnection } from '../validation';
import type { GatewayNode, GatewayEdge, GatewayNodeKind, GatewayNodeData } from '../types';
import {
  NODE_CONTRACTS,
  getNodeContract,
  getNodeInputs,
  getNodeOutputs,
  withGatewayNodeRuntime,
} from '../types';
import { NodeSelectorPanel } from './NodeSelectorPanel';
import { GatewayTestPanel } from './GatewayTestPanel';
import { buildGatewayAutoLayout, type GatewayAutoLayoutDirection } from './gateway-auto-layout';
import { resolveBridgeOutputHandle } from './gateway-edge-insert';
import { buildGatewayMinimapModel } from './gateway-minimap';
import { buildGatewayPaletteAssets } from './gateway-palette-assets';
import { resolveGatewayInitialViewport, type GatewayViewport } from './gateway-viewport';
import { GatewayCanvasProvider, type GatewayCanvasCallbacks } from './GatewayCanvasContext';
import { clearGatewayInspectorState, setGatewayInspectorState } from './gateway-inspector-state';
import { clearGatewaySidebarState, setGatewaySidebarState } from './gateway-sidebar-state';
import { applyGatewayNodeConfigDefaults, gatewayGraphToDocument } from '../gateway-document';
import { buildGatewayVariableSourceOptions } from '../gateway-context';
import type { GatewayDocumentContextSchema, GatewayDocumentMeta } from '../types';
import '../styles/gateway.css';

type SelectorPanelState = {
  visible: boolean;
  position: { x: number; y: number };
  sourceNodeId: string;
  sourceHandle: string;
  edgeId?: string;
  targetNodeId?: string;
  targetHandle?: string;
  changeNodeId?: string;
};

const INSERT_NODE_GAP = 280;
const DEFAULT_GATEWAY_VIEWPORT: GatewayViewport = { x: 0, y: 0, zoom: 1 };
const FIT_VIEW_MAX_ZOOM = 1;
const SHORT_NODE_ID_SUFFIX_SPACE = 36 ** 5;
const SHORT_NODE_ID_SPACE = 26 * SHORT_NODE_ID_SUFFIX_SPACE;

function inferGatewayAutoLayoutDirection(
  nodes: readonly GatewayNode[],
  edges: readonly GatewayEdge[],
): GatewayAutoLayoutDirection {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const spans = edges
    .map((edge) => {
      const source = nodeById.get(edge.source);
      const target = nodeById.get(edge.target);
      if (!source || !target || source.id === target.id) {
        return undefined;
      }
      return {
        dx: Math.abs(target.position.x - source.position.x),
        dy: Math.abs(target.position.y - source.position.y),
      };
    })
    .filter((span): span is { dx: number; dy: number } => Boolean(span));

  if (spans.length === 0) {
    return 'horizontal';
  }

  const total = spans.reduce(
    (current, span) => ({
      dx: current.dx + span.dx,
      dy: current.dy + span.dy,
    }),
    { dx: 0, dy: 0 },
  );
  return total.dy > total.dx * 1.2 ? 'vertical' : 'horizontal';
}

function getDirectionalInsertOffset(direction: GatewayAutoLayoutDirection) {
  return direction === 'horizontal' ? { x: INSERT_NODE_GAP, y: 0 } : { x: 0, y: INSERT_NODE_GAP };
}

function collectDownstreamNodeIds(startNodeId: string, edges: GatewayEdge[]): Set<string> {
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

export function createGatewayNodeId(
  existingNodes: readonly Pick<GatewayNode, 'id'>[] = [],
): string {
  const usedIds = new Set(existingNodes.map((node) => node.id));
  for (let index = 0; index < 100; index += 1) {
    const value = Math.floor(Math.random() * SHORT_NODE_ID_SPACE);
    const letter = String.fromCharCode(97 + Math.floor(value / SHORT_NODE_ID_SUFFIX_SPACE));
    const suffix = (value % SHORT_NODE_ID_SUFFIX_SPACE).toString(36).padStart(5, '0');
    const candidate = `${letter}${suffix}`;
    if (!usedIds.has(candidate)) {
      return candidate;
    }
  }
  return `n${Date.now().toString(36)}`;
}

function isContextValueSchema(value: unknown): value is ContextValueSchema {
  return Boolean(
    value && typeof value === 'object' && typeof (value as { kind?: unknown }).kind === 'string',
  );
}

function getQueryNodeTableId(node: GatewayNode): string | undefined {
  if (node.data.kind !== 'query') {
    return undefined;
  }
  const tableId = node.data.config?.tableId;
  return typeof tableId === 'string' && tableId.trim() ? tableId.trim() : undefined;
}

export interface GatewayCanvasProps {
  /** Pure definition browsing; no document edits, context RPC, execution or global panels. */
  readOnly?: boolean | undefined;
  documentId?: string;
  documentName?: string;
  pluginContext?: PluginContext | undefined;
  activeCanvasTool?: CanvasToolMode | undefined;
  onActiveCanvasToolChange?: ((tool: CanvasToolMode) => void) | undefined;
  onCanvasRuntimeReady?: ((runtime: CanvasRendererHostRuntime | null) => void) | undefined;
  nodes: GatewayNode[];
  edges: GatewayEdge[];
  onNodesChange: (nodes: GatewayNode[]) => void;
  onEdgesChange: (edges: GatewayEdge[]) => void;
  onDocumentChange?: (document: import('../types').GatewayDocumentSchema) => void;
  /** Fired when a continuous interaction ends (e.g. node drag stop, viewport pan stop) */
  onInteractionEnd?: () => void;
  onDirty?: () => void;
  initialViewport?: GatewayViewport;
  /** Root-level API params from document schema */
  documentParams?: Record<string, unknown> | undefined;
  /** Root-level structured context schema from document schema */
  documentContextSchema?: GatewayDocumentContextSchema | undefined;
  /** Callback to update root-level API params */
  onDocumentParamsChange?: ((params: Record<string, unknown>) => void) | undefined;
  /** Callback to update root-level structured context schema */
  onDocumentContextSchemaChange?:
    | ((contextSchema: GatewayDocumentContextSchema | undefined) => void)
    | undefined;
  /** Root-level API metadata */
  documentMeta?: GatewayDocumentMeta | undefined;
  /** Embedded test cases from document schema */
  documentTests?: Array<Record<string, unknown>> | undefined;
  /** Callback to update root-level API metadata */
  onDocumentMetaChange?: ((meta: GatewayDocumentMeta) => void) | undefined;
}

type NodeChangeLike = {
  type: string;
};

function getMeaningfulNodeChanges(changes: readonly NodeChangeLike[]): NodeChangeLike[] {
  return changes.filter((change) => change.type !== 'dimensions' && change.type !== 'select');
}

export function shouldDeferNodeDocumentEmit(changes: readonly NodeChangeLike[]): boolean {
  const meaningfulChanges = getMeaningfulNodeChanges(changes);
  return (
    meaningfulChanges.length > 0 && meaningfulChanges.every((change) => change.type === 'position')
  );
}

export function shouldEmitNodeDocumentImmediately(changes: readonly NodeChangeLike[]): boolean {
  const meaningfulChanges = getMeaningfulNodeChanges(changes);
  return meaningfulChanges.some((change) => change.type !== 'position');
}

type GatewayExecutionLogLike = {
  nodeId?: unknown;
};

type BuildGatewayDisplayEdgesOptions = {
  edges: readonly GatewayEdge[];
  selectedNodeIds: ReadonlySet<string>;
  logs?: readonly GatewayExecutionLogLike[] | null | undefined;
  focusedNodeId?: string | null | undefined;
};

function appendGatewayEdgeClass(className: string | undefined, nextClass: string): string {
  const classNames = new Set((className ?? '').split(/\s+/).filter(Boolean));
  classNames.add(nextClass);
  return Array.from(classNames).join(' ');
}

export function buildGatewayDisplayEdges({
  edges,
  selectedNodeIds,
  logs,
  focusedNodeId,
}: BuildGatewayDisplayEdgesOptions): GatewayEdge[] {
  let logsToProcess = logs ?? [];
  if (focusedNodeId && logsToProcess.length > 0) {
    const focusedIndex = logsToProcess.findIndex((log) => log.nodeId === focusedNodeId);
    if (focusedIndex !== -1) {
      logsToProcess = logsToProcess.slice(0, focusedIndex + 1);
    }
  }

  const executedNodeIds = new Set(
    logsToProcess
      .map((log) => log.nodeId)
      .filter((nodeId): nodeId is string => typeof nodeId === 'string' && nodeId.length > 0),
  );

  return edges.map((edge) => {
    const isSelectedNodeEdge = selectedNodeIds.has(edge.source) || selectedNodeIds.has(edge.target);
    const isFlowActive = executedNodeIds.has(edge.source) && executedNodeIds.has(edge.target);

    if (!isSelectedNodeEdge && !isFlowActive) {
      return edge;
    }

    let className = edge.className;
    if (isSelectedNodeEdge) {
      className = appendGatewayEdgeClass(className, 'gateway-edge--node-selected');
    }
    if (isFlowActive) {
      className = appendGatewayEdgeClass(className, 'gateway-edge--flow-active');
    }

    const displayClassName = className ?? '';
    const nextEdge: GatewayEdge = {
      ...edge,
      animated: edge.animated || isSelectedNodeEdge || isFlowActive,
      ...(displayClassName ? { className: displayClassName } : {}),
      data: {
        ...(edge.data ?? {}),
        ...(displayClassName ? { displayClassName } : {}),
      },
    };

    return nextEdge;
  });
}

export function buildGatewayFlowNodes(
  nodes: readonly GatewayNode[],
  layoutDirection: GatewayAutoLayoutDirection,
): GatewayNode[] {
  return nodes.map((node) => withGatewayNodeRuntime(node, layoutDirection));
}

export function GatewayCanvas({
  readOnly = false,
  documentId,
  documentName,
  pluginContext,
  activeCanvasTool: externalActiveCanvasTool,
  onActiveCanvasToolChange,
  onCanvasRuntimeReady,
  nodes,
  edges,
  onNodesChange: onNodesChangeProp,
  onEdgesChange: onEdgesChangeProp,
  onDocumentChange,
  onInteractionEnd,
  onDirty,
  documentParams,
  documentContextSchema,
  onDocumentParamsChange,
  onDocumentContextSchemaChange,
  documentMeta,
  documentTests,
  onDocumentMetaChange,
  initialViewport,
}: GatewayCanvasProps) {
  const locale = useCurrentLocale();
  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const reactFlowInstance = useRef<ReactFlowInstance<GatewayNode, GatewayEdge> | null>(null);
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const pendingInteractionDocumentRef = useRef<{
    nodes: GatewayNode[];
    edges: GatewayEdge[];
  } | null>(null);
  const hasInitializedViewportRef = useRef(false);
  const [flowReady, setFlowReady] = useState(false);
  const [localActiveTool, setLocalActiveTool] = useState<CanvasToolMode>('select');
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const [isViewportPanning, setIsViewportPanning] = useState(false);
  const [zoom, setZoom] = useState(DEFAULT_GATEWAY_VIEWPORT.zoom);
  const zoomRef = useRef(zoom);
  const isSpacePressedRef = useRef(isSpacePressed);
  const isViewportPanningRef = useRef(isViewportPanning);
  const [viewportState, setViewportState] = useState<GatewayViewport>(
    () => DEFAULT_GATEWAY_VIEWPORT,
  );
  const viewportStateRef = useRef(viewportState);
  const previousDocumentIdRef = useRef(documentId);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [layoutDirection, setLayoutDirection] = useState<GatewayAutoLayoutDirection>(() =>
    inferGatewayAutoLayoutDirection(nodes, edges),
  );
  const querySchemaSignature = JSON.stringify(
    nodes
      .map((node) => ({ nodeId: node.id, tableId: getQueryNodeTableId(node) }))
      .filter((entry) => Boolean(entry.tableId)),
  );
  const querySchemaInputs = useMemo(
    () => JSON.parse(querySchemaSignature) as Array<{ nodeId: string; tableId: string }>,
    [querySchemaSignature],
  );
  const executeSchemaCommand = readOnly ? undefined : pluginContext?.commands?.execute;
  const [queryNodeSchemas, setQueryNodeSchemas] = useState<Record<string, ContextValueSchema>>({});
  const [showZoomMenu, setShowZoomMenu] = useState(false);
  const zoomMenuRef = useRef<HTMLDivElement>(null);
  const [autoLayoutMenuOpen, setAutoLayoutMenuOpen] = useState(false);
  const autoLayoutMenuRef = useRef<HTMLDivElement>(null);
  const autoLayoutLongPressTimerRef = useRef<number | null>(null);
  const autoLayoutLongPressTriggeredRef = useRef(false);
  const [selectorPanel, setSelectorPanel] = useState<SelectorPanelState | null>(null);
  const [configPanelNodeId, setConfigPanelNodeId] = useState<string | null>(null);
  const activeTool = externalActiveCanvasTool ?? localActiveTool;
  const setActiveTool = onActiveCanvasToolChange ?? setLocalActiveTool;
  const focusedNodeId = useExecutionStore((state: any) =>
    readOnly ? undefined : state.focusedNodeId,
  );
  const lastResult = useExecutionStore((state: any) => (readOnly ? undefined : state.lastResult));
  const requestRunToNode = useExecutionStore((state: any) =>
    readOnly ? undefined : state.requestRunToNode,
  );

  const updateViewportState = useCallback((nextViewport: GatewayViewport) => {
    viewportStateRef.current = nextViewport;
    zoomRef.current = nextViewport.zoom;
    setZoom(nextViewport.zoom);
    setViewportState(nextViewport);
  }, []);

  React.useEffect(() => {
    if (focusedNodeId && reactFlowInstance.current) {
      const nextNodes = nodesRef.current.map((n) => ({
        ...n,
        selected: n.id === focusedNodeId,
      }));
      onNodesChangeProp(nextNodes);

      requestAnimationFrame(() => {
        const instance = reactFlowInstance.current;
        if (!instance) return;

        const node = instance.getNode(focusedNodeId);
        if (node && node.position) {
          const zoom = instance.getZoom();
          // Adjust for the ~320px wide property panel on the right
          const PANEL_WIDTHOffset = 320;
          const offsetX = PANEL_WIDTHOffset / 2 / zoom;
          const nodeW = node.measured?.width ?? 200;
          const nodeH = node.measured?.height ?? 80;

          instance.setCenter(node.position.x + nodeW / 2 + offsetX, node.position.y + nodeH / 2, {
            zoom: Math.max(zoom, 1),
            duration: 400,
          });
        } else {
          // fallback to fitView
          instance.fitView({
            nodes: [{ id: focusedNodeId }],
            padding: 0.3,
            duration: 400,
            maxZoom: FIT_VIEW_MAX_ZOOM,
          });
        }
      });
    }
  }, [focusedNodeId, onNodesChangeProp]);

  React.useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  React.useEffect(() => {
    edgesRef.current = edges;
  }, [edges]);

  React.useEffect(() => {
    viewportStateRef.current = viewportState;
  }, [viewportState]);

  React.useEffect(() => {
    if (previousDocumentIdRef.current === documentId) {
      return;
    }

    previousDocumentIdRef.current = documentId;
    hasInitializedViewportRef.current = false;
    setAutoLayoutMenuOpen(false);
    setLayoutDirection(inferGatewayAutoLayoutDirection(nodes, edges));
    updateViewportState(DEFAULT_GATEWAY_VIEWPORT);
  }, [documentId, edges, nodes, updateViewportState]);

  React.useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  React.useEffect(() => {
    isSpacePressedRef.current = isSpacePressed;
  }, [isSpacePressed]);

  React.useEffect(() => {
    isViewportPanningRef.current = isViewportPanning;
  }, [isViewportPanning]);

  const documentParamsRef = useRef(documentParams);
  documentParamsRef.current = documentParams;
  const documentContextSchemaRef = useRef(documentContextSchema);
  documentContextSchemaRef.current = documentContextSchema;
  const documentMetaRef = useRef(documentMeta);
  documentMetaRef.current = documentMeta;
  const documentTestsRef = useRef(documentTests);
  documentTestsRef.current = documentTests;

  React.useEffect(() => {
    const executeCommand = executeSchemaCommand;
    if (!executeCommand || querySchemaInputs.length === 0) {
      setQueryNodeSchemas({});
      return undefined;
    }

    let cancelled = false;
    const requests = new Map<string, Promise<unknown>>();
    void (async () => {
      const entries = await Promise.all(
        querySchemaInputs.map(async ({ nodeId, tableId }) => {
          try {
            let request = requests.get(tableId);
            if (!request) {
              request = Promise.resolve(
                executeCommand('locode.database.getMetadataTableSchema', { tableId }),
              );
              requests.set(tableId, request);
            }
            const result = await request;
            return isContextValueSchema(result) ? ([nodeId, result] as const) : undefined;
          } catch {
            return undefined;
          }
        }),
      );
      if (cancelled) {
        return;
      }
      setQueryNodeSchemas(
        Object.fromEntries(
          entries.filter((entry): entry is readonly [string, ContextValueSchema] => Boolean(entry)),
        ),
      );
    })();

    return () => {
      cancelled = true;
    };
  }, [executeSchemaCommand, querySchemaInputs, documentId]);

  const emitDocumentChange = useCallback(
    (nextNodes: GatewayNode[], nextEdges: GatewayEdge[]) => {
      if (readOnly || !onDocumentChange || !documentId) {
        return;
      }
      onDocumentChange(
        gatewayGraphToDocument({
          id: documentId,
          name: documentName ?? 'API Workflow',
          nodes: nextNodes,
          edges: nextEdges,
          ...(documentParamsRef.current ? { params: documentParamsRef.current } : {}),
          ...(documentContextSchemaRef.current
            ? { contextSchema: documentContextSchemaRef.current }
            : {}),
          ...(documentMetaRef.current ? { meta: documentMetaRef.current } : {}),
          ...(documentTestsRef.current ? { tests: documentTestsRef.current } : {}),
        }),
      );
    },
    [documentId, documentName, onDocumentChange, readOnly],
  );

  const flushPendingInteractionDocument = useCallback(() => {
    if (readOnly) return;
    const pendingDocument = pendingInteractionDocumentRef.current;
    pendingInteractionDocumentRef.current = null;
    if (pendingDocument) {
      emitDocumentChange(pendingDocument.nodes, pendingDocument.edges);
    }
    onInteractionEnd?.();
  }, [emitDocumentChange, onInteractionEnd, readOnly]);

  const handleNodesChange: OnNodesChange = useCallback(
    (changes) => {
      if (readOnly)
        changes = changes.filter(
          (change) => change.type === 'dimensions' || change.type === 'select',
        );
      if (changes.length === 0) return;
      const next = (applyNodeChanges(changes, nodes) as GatewayNode[]).map((node) =>
        withGatewayNodeRuntime(node),
      );
      onNodesChangeProp(next);

      if (shouldDeferNodeDocumentEmit(changes)) {
        pendingInteractionDocumentRef.current = {
          nodes: next,
          edges: edgesRef.current,
        };
        onDirty?.();
        return;
      }

      if (shouldEmitNodeDocumentImmediately(changes)) {
        pendingInteractionDocumentRef.current = null;
        emitDocumentChange(next, edgesRef.current);
        onDirty?.();
      }
    },
    [emitDocumentChange, nodes, onNodesChangeProp, onDirty, readOnly],
  );

  const handleEdgesChange: OnEdgesChange = useCallback(
    (changes) => {
      if (readOnly) changes = changes.filter((change) => change.type === 'select');
      if (changes.length === 0) return;
      const next = applyEdgeChanges(changes, edges) as GatewayEdge[];
      onEdgesChangeProp(next);
      if (changes.some((c) => c.type !== 'select')) {
        emitDocumentChange(nodesRef.current, next);
        onDirty?.();
      }
    },
    [edges, emitDocumentChange, onEdgesChangeProp, onDirty, readOnly],
  );

  const handleConnect: OnConnect = useCallback(
    (connection) => {
      if (readOnly) return;
      const newEdge: GatewayEdge = {
        ...connection,
        id: `edge_${Date.now()}`,
        type: 'typed',
        source: connection.source!,
        target: connection.target!,
      };
      const next = addEdge(newEdge, edges) as GatewayEdge[];
      onEdgesChangeProp(next);
      emitDocumentChange(nodesRef.current, next);
      onDirty?.();
    },
    [edges, emitDocumentChange, onEdgesChangeProp, onDirty, readOnly],
  );

  const handleIsValidConnection = useCallback<IsValidConnection<GatewayEdge>>(
    (connection) =>
      !readOnly &&
      isValidConnection(
        {
          source: connection.source,
          target: connection.target,
          sourceHandle: connection.sourceHandle ?? null,
          targetHandle: connection.targetHandle ?? null,
        },
        nodes,
        edges,
      ),
    [nodes, edges, readOnly],
  );

  const handleDragOver = useCallback(
    (event: React.DragEvent) => {
      if (readOnly) return;
      // During dragover, browsers restrict getData() for security.
      // We can only check if the MIME type is present in dataTransfer.types.
      if (!event.dataTransfer.types.includes('application/x-shenbi-palette-item')) {
        return;
      }
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    },
    [readOnly],
  );

  const handleDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      if (readOnly) return;
      const payload = readPaletteDragPayload(event.dataTransfer);
      if (!payload || payload.kind !== 'gateway-node') {
        return;
      }
      const kind = payload.type as GatewayNodeKind;
      if (!kind || !NODE_CONTRACTS[kind]) {
        return;
      }

      const contract = getNodeContract(kind);

      // Check maxInstances
      if (contract.maxInstances) {
        const existingCount = nodes.filter((n) => (n.data as GatewayNodeData).kind === kind).length;
        if (existingCount >= contract.maxInstances) {
          return;
        }
      }

      const position = reactFlowInstance.current?.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      }) ?? { x: event.clientX, y: event.clientY };

      const newNode: GatewayNode = withGatewayNodeRuntime({
        id: createGatewayNodeId(nodes),
        type: kind,
        position,
        data: {
          kind,
          label: contract.displayNameKey ?? kind,
          config: applyGatewayNodeConfigDefaults(kind),
        },
      });

      onNodesChangeProp([...nodes, newNode]);
      emitDocumentChange([...nodes, newNode], edgesRef.current);
      onDirty?.();
    },
    [emitDocumentChange, nodes, onNodesChangeProp, onDirty, readOnly],
  );

  const defaultEdgeOptions = useMemo(
    () => ({
      type: 'typed',
      animated: false,
    }),
    [],
  );
  const selectedNodes = useMemo(() => nodes.filter((node) => Boolean(node.selected)), [nodes]);
  const selectedNodesRef = useRef(selectedNodes);
  React.useEffect(() => {
    selectedNodesRef.current = selectedNodes;
  }, [selectedNodes]);
  const selectedNodeIds = useMemo(() => {
    const nodeIds = new Set(selectedNodes.map((node) => node.id));
    if (configPanelNodeId) {
      nodeIds.add(configPanelNodeId);
    }
    return nodeIds;
  }, [configPanelNodeId, selectedNodes]);
  const flowNodes = useMemo(
    () => buildGatewayFlowNodes(nodes, layoutDirection),
    [layoutDirection, nodes],
  );
  const displayEdges = useMemo(
    () =>
      buildGatewayDisplayEdges({
        edges,
        selectedNodeIds,
        logs: lastResult?.logs,
        focusedNodeId,
      }),
    [edges, focusedNodeId, lastResult?.logs, selectedNodeIds],
  );

  const resolveConfigurableNode = useCallback(
    (node: GatewayNode | undefined | null): GatewayNode | null => {
      if (!node) {
        return null;
      }
      const kind = node.data?.kind;
      if (kind === 'branch') {
        return node;
      }
      const contract = kind ? NODE_CONTRACTS[kind as GatewayNodeKind] : undefined;
      if (getContractPropEntries(contract).length === 0) {
        return null;
      }
      return node;
    },
    [],
  );

  // Track explicitly opened node for config panel
  const selectedConfigNode = useMemo<GatewayNode | null>(() => {
    if (!configPanelNodeId) {
      return null;
    }
    return resolveConfigurableNode(nodes.find((node) => node.id === configPanelNodeId));
  }, [configPanelNodeId, nodes, resolveConfigurableNode]);

  React.useEffect(() => {
    if (!configPanelNodeId) {
      return;
    }
    if (!selectedConfigNode) {
      setConfigPanelNodeId(null);
    }
  }, [configPanelNodeId, selectedConfigNode]);

  const effectivePan = isSpacePressed || activeTool === 'pan';
  const gatewayAssetGroups = useMemo(() => buildGatewayPaletteAssets(locale), [locale]);
  const configPanelVariableOptions = useMemo(() => {
    if (!selectedConfigNode) {
      return undefined;
    }
    const variableSources = buildGatewayVariableSourceOptions(
      {
        id: documentId ?? 'gateway-document',
        name: documentName ?? 'Gateway Document',
        type: 'api-gateway',
        nodes: nodes.map((node) => ({
          id: node.id,
          kind: node.data.kind,
          label: node.data.label,
          position: node.position,
          config: node.data.config,
        })),
        edges: edges.map((edge) => ({
          id: edge.id,
          source: edge.source,
          sourceHandle: edge.sourceHandle ?? '',
          target: edge.target,
          targetHandle: edge.targetHandle ?? '',
        })),
        ...(documentParams ? { params: documentParams } : {}),
        ...(documentContextSchema ? { contextSchema: documentContextSchema } : {}),
        ...(documentMeta ? { meta: documentMeta } : {}),
      },
      selectedConfigNode.id,
    );
    return variableSources.map((entry) => ({
      label: entry.label,
      path: entry.value,
      rawValue: entry.value,
      category: 'gateway' as const,
      status: 'available' as const,
    }));
  }, [
    locale,
    documentContextSchema,
    documentId,
    documentName,
    documentMeta,
    documentParams,
    edges,
    nodes,
    selectedConfigNode,
  ]);
  const minimapModel = useMemo(
    () =>
      buildGatewayMinimapModel({
        nodes,
        viewport: viewportState,
        viewportWidth: viewportSize.width,
        viewportHeight: viewportSize.height,
      }),
    [nodes, viewportSize.height, viewportSize.width, viewportState],
  );
  const handleAutoLayout = useCallback(
    (direction: GatewayAutoLayoutDirection) => {
      if (readOnly) return;
      const currentNodes = nodesRef.current;
      autoLayoutLongPressTriggeredRef.current = false;
      setAutoLayoutMenuOpen(false);
      setLayoutDirection(direction);
      if (currentNodes.length === 0) {
        return;
      }

      const layoutResult = buildGatewayAutoLayout(currentNodes, edgesRef.current, {
        direction,
        viewportSize,
      });
      if (layoutResult.positions.size === 0) {
        return;
      }

      const nextNodes = currentNodes.map((node) => {
        const position = layoutResult.positions.get(node.id);
        return position ? { ...node, position } : node;
      });
      const hasPositionChange = nextNodes.some((node, index) => {
        const currentNode = currentNodes[index];
        return (
          !currentNode ||
          currentNode.position.x !== node.position.x ||
          currentNode.position.y !== node.position.y
        );
      });

      const fitLayoutNodes = () => {
        requestAnimationFrame(() => {
          void reactFlowInstance.current?.fitView({
            nodes: nextNodes.map((node) => ({ id: node.id })),
            padding: 0.2,
            duration: 220,
            maxZoom: FIT_VIEW_MAX_ZOOM,
          });
        });
      };

      if (!hasPositionChange) {
        fitLayoutNodes();
        return;
      }

      setConfigPanelNodeId(null);
      onNodesChangeProp(nextNodes);
      emitDocumentChange(nextNodes, edgesRef.current);
      onDirty?.();
      fitLayoutNodes();
    },
    [emitDocumentChange, onDirty, onNodesChangeProp, viewportSize, readOnly],
  );

  const clearAutoLayoutLongPressTimer = useCallback(() => {
    if (autoLayoutLongPressTimerRef.current !== null) {
      window.clearTimeout(autoLayoutLongPressTimerRef.current);
      autoLayoutLongPressTimerRef.current = null;
    }
  }, []);

  const openAutoLayoutDirectionMenu = useCallback(() => {
    if (readOnly) return;
    clearAutoLayoutLongPressTimer();
    if (nodesRef.current.length === 0) {
      return;
    }
    autoLayoutLongPressTriggeredRef.current = true;
    setAutoLayoutMenuOpen(true);
  }, [clearAutoLayoutLongPressTimer, readOnly]);

  const handleAutoLayoutPointerDown = useCallback(
    (event: React.PointerEvent<HTMLButtonElement>) => {
      if (
        (typeof event.button === 'number' && event.button !== 0) ||
        nodesRef.current.length === 0
      ) {
        return;
      }
      clearAutoLayoutLongPressTimer();
      autoLayoutLongPressTriggeredRef.current = false;
      autoLayoutLongPressTimerRef.current = window.setTimeout(openAutoLayoutDirectionMenu, 1000);
    },
    [clearAutoLayoutLongPressTimer, openAutoLayoutDirectionMenu],
  );

  const handleAutoLayoutPointerEnd = useCallback(() => {
    clearAutoLayoutLongPressTimer();
  }, [clearAutoLayoutLongPressTimer]);

  const handleAutoLayoutClick = useCallback(() => {
    if (autoLayoutLongPressTriggeredRef.current) {
      autoLayoutLongPressTriggeredRef.current = false;
      return;
    }
    handleAutoLayout(layoutDirection);
  }, [handleAutoLayout, layoutDirection]);

  const handleAutoLayoutContextMenu = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      event.preventDefault();
      openAutoLayoutDirectionMenu();
    },
    [openAutoLayoutDirectionMenu],
  );

  React.useEffect(
    () => () => {
      clearAutoLayoutLongPressTimer();
    },
    [clearAutoLayoutLongPressTimer],
  );

  const railActions = useMemo(
    () => [
      {
        id: 'auto-layout',
        title: gatewayText('canvas.autoLayout'),
        icon: layoutDirection === 'horizontal' ? <ArrowRight size={14} /> : <ArrowDown size={14} />,
        disabled: readOnly || nodes.length === 0,
        onClick: handleAutoLayoutClick,
        onContextMenu: handleAutoLayoutContextMenu,
        onPointerCancel: handleAutoLayoutPointerEnd,
        onPointerLeave: handleAutoLayoutPointerEnd,
        onPointerUp: handleAutoLayoutPointerEnd,
        onPointerDown: handleAutoLayoutPointerDown,
      },
      {
        id: 'fit-graph',
        title: gatewayText('canvas.fitGraph'),
        icon: <Focus size={14} />,
        onClick: () => {
          reactFlowInstance.current?.fitView({
            padding: 0.2,
            duration: 200,
            maxZoom: FIT_VIEW_MAX_ZOOM,
          });
        },
      },
      {
        id: 'focus-selected',
        title: gatewayText('canvas.focusSelected'),
        icon: <span className="canvas-tool-rail__focus-dot" aria-hidden="true" />,
        disabled: selectedNodes.length === 0,
        onClick: () => {
          if (selectedNodes.length === 0) {
            return;
          }
          void reactFlowInstance.current?.fitView({
            nodes: selectedNodes.map((node) => ({ id: node.id })),
            padding: 0.3,
            duration: 200,
            maxZoom: FIT_VIEW_MAX_ZOOM,
          });
        },
      },
    ],
    [
      locale,
      handleAutoLayoutClick,
      handleAutoLayoutContextMenu,
      handleAutoLayoutPointerDown,
      handleAutoLayoutPointerEnd,
      layoutDirection,
      nodes.length,
      selectedNodes,
      readOnly,
    ],
  );
  const revealGatewayNode = useCallback(
    (nodeId: string): 'revealed' | 'not-found' => {
      const targetNode = nodesRef.current.find((node) => node.id === nodeId);
      if (!targetNode) {
        return 'not-found';
      }

      const nextNodes = nodesRef.current.map((node) => ({
        ...node,
        selected: node.id === nodeId,
      }));
      onNodesChangeProp(nextNodes);
      setConfigPanelNodeId(resolveConfigurableNode(targetNode)?.id ?? null);

      requestAnimationFrame(() => {
        const instance = reactFlowInstance.current;
        if (!instance) return;
        const runtimeNode = instance.getNode(nodeId);
        const nodeWidth = runtimeNode?.measured?.width ?? targetNode.width ?? 200;
        const nodeHeight = runtimeNode?.measured?.height ?? targetNode.height ?? 60;
        instance.setCenter(
          targetNode.position.x + nodeWidth / 2,
          targetNode.position.y + nodeHeight / 2,
          { zoom: Math.max(instance.getZoom(), 1), duration: 240 },
        );
      });
      return 'revealed';
    },
    [onNodesChangeProp, resolveConfigurableNode],
  );
  const runtime = useMemo<CanvasRendererHostRuntime>(
    () => ({
      zoomIn: () => {
        reactFlowInstance.current?.zoomIn();
      },
      zoomOut: () => {
        reactFlowInstance.current?.zoomOut();
      },
      resetZoom: () => {
        reactFlowInstance.current?.zoomTo(1);
      },
      fitCanvas: () => {
        reactFlowInstance.current?.fitView({ padding: 0.2, maxZoom: FIT_VIEW_MAX_ZOOM });
      },
      centerCanvas: () => {
        reactFlowInstance.current?.fitView({
          padding: 0.2,
          duration: 0,
          maxZoom: FIT_VIEW_MAX_ZOOM,
        });
      },
      focusSelection: () => {
        const selected = selectedNodesRef.current;
        if (selected.length === 0) {
          return;
        }
        void reactFlowInstance.current?.fitView({
          nodes: selected.map((node) => ({ id: node.id })),
          padding: 0.3,
          duration: 200,
          maxZoom: FIT_VIEW_MAX_ZOOM,
        });
      },
      revealTarget: (target) =>
        target.kind === 'gateway-node' ? revealGatewayNode(target.id) : 'unsupported',
      getScale: () => zoomRef.current,
      isSpacePanActive: () => isSpacePressedRef.current,
      isCanvasPanning: () => isViewportPanningRef.current,
      hasCanvasDragSession: () => false,
      exportImage: (fileName: string) => exportElementAsPng(reactFlowWrapper.current, fileName),
    }),
    [revealGatewayNode],
  );

  React.useEffect(() => {
    onCanvasRuntimeReady?.(runtime);
    return () => {
      onCanvasRuntimeReady?.(null);
    };
  }, [onCanvasRuntimeReady, runtime]);

  // Handle add node button click
  const handleAddNode = useCallback(
    (sourceNodeId: string, sourceHandle: string) => {
      if (readOnly) return;
      const sourceNode = nodesRef.current.find((n) => n.id === sourceNodeId);
      if (!sourceNode || !reactFlowInstance.current) {
        return;
      }

      // Get the position of the source node in screen coordinates
      const nodeElement = document.querySelector(`[data-id="${sourceNodeId}"]`);
      if (!nodeElement) {
        return;
      }

      const rect = nodeElement.getBoundingClientRect();
      const panelPosition =
        layoutDirection === 'horizontal'
          ? {
              x: rect.right + 40,
              y: rect.top + rect.height / 2 - 200,
            }
          : {
              x: rect.left + rect.width / 2 + 40,
              y: rect.bottom + 40,
            };
      setSelectorPanel({
        visible: true,
        position: panelPosition,
        sourceNodeId,
        sourceHandle,
      });
    },
    [layoutDirection, readOnly],
  );

  const handleAddNodeFromEdge = useCallback(
    (payload: TypedEdgeAddNodePayload) => {
      if (readOnly) return;
      const sourceNode = nodesRef.current.find((node) => node.id === payload.sourceNodeId);
      const resolvedSourceHandle =
        payload.sourceHandle ??
        (sourceNode
          ? getNodeOutputs(
              sourceNode.data.kind,
              sourceNode.data.config,
              getNodeContract(sourceNode.data.kind),
            )[0]?.id
          : undefined);

      if (!resolvedSourceHandle) {
        return;
      }

      // Read targetHandle from the actual edge data (edgesRef) rather than
      // React Flow's EdgeProps, because EdgeProps.targetHandle can be null.
      const originalEdge = edgesRef.current.find((e) => e.id === payload.edgeId);
      const resolvedTargetHandle = originalEdge?.targetHandle ?? payload.targetHandle ?? undefined;

      setSelectorPanel({
        visible: true,
        position: {
          x: payload.position.x + 24,
          y: payload.position.y - 180,
        },
        sourceNodeId: payload.sourceNodeId,
        sourceHandle: resolvedSourceHandle,
        edgeId: payload.edgeId,
        ...(payload.targetNodeId ? { targetNodeId: payload.targetNodeId } : {}),
        ...(resolvedTargetHandle ? { targetHandle: resolvedTargetHandle } : {}),
      });
    },
    [readOnly],
  );

  // Handle node selection from panel
  const handleSelectNodeFromPanel = useCallback(
    (kind: GatewayNodeKind) => {
      if (readOnly) return;
      if (!selectorPanel || !reactFlowInstance.current) {
        return;
      }

      // Handle "change node" mode: replace the existing node's type
      if (selectorPanel.changeNodeId) {
        const contract = getNodeContract(kind);
        const nodeId = selectorPanel.changeNodeId;

        // Get old node's contract to know old handle IDs
        const oldNode = nodesRef.current.find((n) => n.id === nodeId);
        const oldContract = oldNode
          ? getNodeContract(oldNode.data.kind as GatewayNodeKind)
          : undefined;

        const nextNodes = nodesRef.current.map((n) => {
          if (n.id !== nodeId) return n;
          return withGatewayNodeRuntime({
            ...n,
            type: kind,
            data: {
              ...n.data,
              kind,
              label: contract.displayNameKey ?? kind,
              config: applyGatewayNodeConfigDefaults(kind, n.data.config),
            },
          });
        });

        // Remap edge handles: old input/output IDs → new contract's first input/output
        const nextConfig = applyGatewayNodeConfigDefaults(kind);
        const newInputId = getNodeInputs(kind, nextConfig, contract)[0]?.id;
        const newOutputId = getNodeOutputs(kind, nextConfig, contract)[0]?.id;
        const oldInputIds = new Set(
          oldNode
            ? getNodeInputs(oldNode.data.kind, oldNode.data.config, oldContract!).map((p) => p.id)
            : [],
        );
        const oldOutputIds = new Set(
          oldNode
            ? getNodeOutputs(oldNode.data.kind, oldNode.data.config, oldContract!).map((p) => p.id)
            : [],
        );

        const nextEdges = edgesRef.current
          .map((e) => {
            let edge = e;
            // Remap target handle (this node is the target)
            if (e.target === nodeId && e.targetHandle && oldInputIds.has(e.targetHandle)) {
              edge = { ...edge, targetHandle: newInputId ?? null };
            }
            // Remap source handle (this node is the source)
            if (e.source === nodeId && e.sourceHandle && oldOutputIds.has(e.sourceHandle)) {
              edge = { ...edge, sourceHandle: newOutputId ?? null };
            }
            return edge;
          })
          // Drop edges where the new contract has no matching port
          .filter((e) => {
            if (e.target === nodeId && !newInputId) return false;
            if (e.source === nodeId && !newOutputId) return false;
            return true;
          });

        onNodesChangeProp(nextNodes);
        onEdgesChangeProp(nextEdges);
        emitDocumentChange(nextNodes, nextEdges);
        onDirty?.();
        setSelectorPanel(null);
        return;
      }

      const contract = getNodeContract(kind);
      if (
        selectorPanel.edgeId &&
        (getNodeInputs(kind, applyGatewayNodeConfigDefaults(kind), contract).length === 0 ||
          getNodeOutputs(kind, applyGatewayNodeConfigDefaults(kind), contract).length === 0)
      ) {
        return;
      }
      const sourceNode = nodesRef.current.find((n) => n.id === selectorPanel.sourceNodeId);
      const targetNode = selectorPanel.targetNodeId
        ? nodesRef.current.find((node) => node.id === selectorPanel.targetNodeId)
        : null;

      if (!sourceNode) {
        return;
      }

      const downstreamIds =
        selectorPanel.edgeId && targetNode
          ? collectDownstreamNodeIds(selectorPanel.targetNodeId!, edgesRef.current)
          : new Set<string>();

      const shiftedNodes = new Map<string, GatewayNode>();
      const insertOffset = getDirectionalInsertOffset(layoutDirection);
      let newNodePosition = {
        x: sourceNode.position.x + insertOffset.x,
        y: sourceNode.position.y + insertOffset.y,
      };

      if (selectorPanel.edgeId && targetNode) {
        if (layoutDirection === 'horizontal') {
          const nextTargetX = Math.max(
            targetNode.position.x,
            sourceNode.position.x + INSERT_NODE_GAP * 2,
          );
          const downstreamShiftX = nextTargetX - targetNode.position.x;

          newNodePosition = {
            x: nextTargetX - INSERT_NODE_GAP,
            y: targetNode.position.y,
          };

          if (downstreamShiftX > 0) {
            for (const node of nodesRef.current) {
              if (downstreamIds.has(node.id)) {
                shiftedNodes.set(node.id, {
                  ...node,
                  position: {
                    ...node.position,
                    x: node.position.x + downstreamShiftX,
                  },
                });
              }
            }
          }
        } else {
          const nextTargetY = Math.max(
            targetNode.position.y,
            sourceNode.position.y + INSERT_NODE_GAP * 2,
          );
          const downstreamShiftY = nextTargetY - targetNode.position.y;

          newNodePosition = {
            x: targetNode.position.x,
            y: nextTargetY - INSERT_NODE_GAP,
          };

          if (downstreamShiftY > 0) {
            for (const node of nodesRef.current) {
              if (downstreamIds.has(node.id)) {
                shiftedNodes.set(node.id, {
                  ...node,
                  position: {
                    ...node.position,
                    y: node.position.y + downstreamShiftY,
                  },
                });
              }
            }
          }
        }
      }

      const newNode: GatewayNode = withGatewayNodeRuntime({
        id: createGatewayNodeId(nodesRef.current),
        type: kind,
        position: newNodePosition,
        data: {
          kind,
          label: contract.displayNameKey ?? kind,
          config: applyGatewayNodeConfigDefaults(kind),
        },
      });

      const edgeToNewNode: GatewayEdge = {
        id: `edge_${Date.now()}`,
        type: 'typed',
        source: selectorPanel.sourceNodeId,
        sourceHandle: selectorPanel.sourceHandle,
        target: newNode.id,
        targetHandle: getNodeInputs(kind, newNode.data.config, contract)[0]?.id || 'input',
      };

      // 一次性添加新节点 + 所有边
      let nextEdges = [...edgesRef.current, edgeToNewNode];
      if (selectorPanel.edgeId && selectorPanel.targetNodeId) {
        const bridgeOutputHandle = resolveBridgeOutputHandle(
          contract,
          targetNode ?? null,
          selectorPanel.targetHandle,
        );
        nextEdges = nextEdges.filter((edge) => edge.id !== selectorPanel.edgeId);

        // Resolve the target handle: use the stored value from the original edge,
        // or fall back to the target node's first input handle.
        const targetContract = targetNode ? getNodeContract(targetNode.data.kind) : undefined;
        const resolvedTargetHandle =
          selectorPanel.targetHandle ||
          (targetNode
            ? getNodeInputs(targetNode.data.kind, targetNode.data.config, targetContract!)[0]?.id
            : undefined) ||
          'input';

        const secondEdge: GatewayEdge = {
          id: `edge_${Date.now()}_insert`,
          type: 'typed',
          source: newNode.id,
          sourceHandle:
            bridgeOutputHandle ||
            getNodeOutputs(kind, newNode.data.config, contract)[0]?.id ||
            'output',
          target: selectorPanel.targetNodeId,
          targetHandle: resolvedTargetHandle,
        };
        nextEdges.push(secondEdge);
      }

      const nextNodes = nodesRef.current.map((node) => shiftedNodes.get(node.id) ?? node);
      onNodesChangeProp([...nextNodes, newNode]);
      onEdgesChangeProp(nextEdges);
      emitDocumentChange([...nextNodes, newNode], nextEdges);
      onDirty?.();
      setSelectorPanel(null);
    },
    [
      emitDocumentChange,
      layoutDirection,
      selectorPanel,
      onNodesChangeProp,
      onEdgesChangeProp,
      onDirty,
      readOnly,
    ],
  );

  const handleNodeMenuAction = useCallback(
    (nodeId: string, action: NodeMenuAction) => {
      if (readOnly) return;
      switch (action) {
        case 'delete': {
          const nextNodes = nodesRef.current.filter((n) => n.id !== nodeId);
          const nextEdges = edgesRef.current.filter(
            (e) => e.source !== nodeId && e.target !== nodeId,
          );
          onNodesChangeProp(nextNodes);
          onEdgesChangeProp(nextEdges);
          emitDocumentChange(nextNodes, nextEdges);
          onDirty?.();
          break;
        }
        case 'duplicate': {
          const sourceNode = nodesRef.current.find((n) => n.id === nodeId);
          if (!sourceNode) break;
          const newNode: GatewayNode = withGatewayNodeRuntime({
            id: `node_${Date.now()}`,
            type: sourceNode.type,
            position: {
              x: sourceNode.position.x + 40,
              y: sourceNode.position.y + 60,
            },
            data: {
              ...sourceNode.data,
              config: applyGatewayNodeConfigDefaults(sourceNode.data.kind, sourceNode.data.config),
            },
          });
          onNodesChangeProp([...nodesRef.current, newNode]);
          emitDocumentChange([...nodesRef.current, newNode], edgesRef.current);
          onDirty?.();
          break;
        }
        case 'change': {
          const targetNode = nodesRef.current.find((n) => n.id === nodeId);
          if (!targetNode) break;
          const flowPos = reactFlowInstance.current?.flowToScreenPosition(targetNode.position);
          const x = flowPos ? flowPos.x + 220 : 400;
          const y = flowPos ? flowPos.y : 200;
          setSelectorPanel({
            visible: true,
            position: { x, y },
            sourceNodeId: nodeId,
            sourceHandle: '',
            changeNodeId: nodeId,
          });
          break;
        }
      }
    },
    [onNodesChangeProp, onEdgesChangeProp, onDirty, readOnly],
  );

  const handleUpdateNodeConfig = useCallback(
    (nodeId: string, nextConfig: Record<string, unknown>, patch?: { label?: string }) => {
      if (readOnly) return;
      const nextNodes = nodesRef.current.map((n) => {
        if (n.id !== nodeId) return n;
        return {
          ...n,
          data: {
            ...n.data,
            ...(patch?.label ? { label: patch.label } : {}),
            config: nextConfig,
          },
        };
      });
      onNodesChangeProp(nextNodes);
      emitDocumentChange(nextNodes, edgesRef.current);
      onDirty?.();
    },
    [emitDocumentChange, onNodesChangeProp, onDirty, readOnly],
  );

  const handleUpdateNodeConfigRef = useRef(handleUpdateNodeConfig);
  handleUpdateNodeConfigRef.current = handleUpdateNodeConfig;
  const handleInspectorUpdateNodeConfig = useCallback(
    (...args: Parameters<NonNullable<GatewayCanvasCallbacks['onUpdateConfig']>>) => {
      handleUpdateNodeConfigRef.current?.(...args);
    },
    [],
  );

  const handleSelectNodeFromSidebar = useCallback(
    (nodeId: string) => {
      revealGatewayNode(nodeId);
    },
    [revealGatewayNode],
  );

  React.useEffect(() => {
    if (readOnly) return;
    setGatewayInspectorState({
      ...(documentId ? { fileId: documentId } : {}),
      documentMeta,
      onDocumentMetaChange,
      ...(selectedConfigNode ? { selectedNode: selectedConfigNode } : {}),
      onUpdateNodeConfig: handleInspectorUpdateNodeConfig,
      ...(configPanelVariableOptions ? { variableOptions: configPanelVariableOptions } : {}),
    });
  }, [
    configPanelVariableOptions,
    documentId,
    documentMeta,
    handleInspectorUpdateNodeConfig,
    onDocumentMetaChange,
    selectedConfigNode,
    readOnly,
  ]);

  React.useEffect(
    () => () => {
      if (readOnly) return;
      clearGatewayInspectorState(documentId);
    },
    [documentId, readOnly],
  );

  React.useEffect(() => {
    if (readOnly) return;
    setGatewaySidebarState({
      ...(documentId ? { fileId: documentId } : {}),
      ...(documentName ? { documentName } : {}),
      nodes,
      edges,
      ...(documentParams ? { documentParams } : {}),
      ...(documentContextSchema ? { documentContextSchema } : {}),
      ...(documentMeta ? { documentMeta } : {}),
      nodeSchemas: queryNodeSchemas,
      ...(pluginContext ? { pluginContext } : {}),
      onDocumentParamsChange,
      onDocumentContextSchemaChange,
      ...(configPanelNodeId
        ? { selectedNodeId: configPanelNodeId }
        : selectedNodes[0]
          ? { selectedNodeId: selectedNodes[0].id }
          : {}),
      onSelectNode: handleSelectNodeFromSidebar,
    });
  }, [
    configPanelNodeId,
    documentContextSchema,
    documentId,
    documentMeta,
    documentName,
    documentParams,
    edges,
    handleSelectNodeFromSidebar,
    nodes,
    onDocumentContextSchemaChange,
    onDocumentParamsChange,
    pluginContext,
    queryNodeSchemas,
    selectedNodes,
    readOnly,
  ]);

  React.useEffect(
    () => () => {
      if (readOnly) return;
      clearGatewaySidebarState(documentId);
    },
    [documentId, readOnly],
  );

  const canvasCallbacks = useMemo<GatewayCanvasCallbacks>(
    () =>
      readOnly
        ? { readOnly, layoutDirection }
        : {
            onAddNode: (...args) => handleAddNodeRef.current?.(...args),
            onNodeMenuAction: (...args) => handleNodeMenuActionRef.current?.(...args),
            onAddNodeFromEdge: (...args) => handleAddNodeFromEdgeRef.current?.(...args),
            onUpdateConfig: (...args) => handleUpdateNodeConfigRef.current?.(...args),
            onRunToNode: requestRunToNode,
            layoutDirection,
          },
    [layoutDirection, requestRunToNode, readOnly],
  );

  // Keep refs so context value stays stable but always calls latest handlers
  const handleAddNodeRef = useRef(handleAddNode);
  handleAddNodeRef.current = handleAddNode;
  const handleNodeMenuActionRef = useRef(handleNodeMenuAction);
  handleNodeMenuActionRef.current = handleNodeMenuAction;
  const handleAddNodeFromEdgeRef = useRef(handleAddNodeFromEdge);
  handleAddNodeFromEdgeRef.current = handleAddNodeFromEdge;

  const edgeTypes = useMemo(
    () => ({
      typed: TypedEdge,
    }),
    [],
  );

  // Zoom control functions — delegate to ReactFlow instance
  const handleZoomIn = useCallback(() => {
    reactFlowInstance.current?.zoomIn();
  }, []);

  const handleZoomOut = useCallback(() => {
    reactFlowInstance.current?.zoomOut();
  }, []);

  const handleZoomTo = useCallback((zoomLevel: number) => {
    reactFlowInstance.current?.zoomTo(zoomLevel);
    setShowZoomMenu(false);
  }, []);

  const handleZoomToFit = useCallback(() => {
    reactFlowInstance.current?.fitView({ padding: 0.2, maxZoom: FIT_VIEW_MAX_ZOOM });
    setShowZoomMenu(false);
  }, []);

  // Close zoom menu when clicking outside
  React.useEffect(() => {
    if (!showZoomMenu) return;

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest('.canvas-zoom-hud')) {
        setShowZoomMenu(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showZoomMenu]);

  React.useEffect(() => {
    if (!autoLayoutMenuOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Node && autoLayoutMenuRef.current?.contains(target)) {
        return;
      }
      if (
        target instanceof HTMLElement &&
        target.closest('button')?.title === gatewayText('canvas.autoLayout')
      ) {
        return;
      }
      setAutoLayoutMenuOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [autoLayoutMenuOpen]);

  React.useEffect(() => {
    if (nodes.length === 0) {
      setAutoLayoutMenuOpen(false);
    }
  }, [nodes.length]);

  React.useEffect(() => {
    const element = reactFlowWrapper.current;
    if (!element) {
      return;
    }

    const syncViewportSize = () => {
      setViewportSize({
        width: element.clientWidth,
        height: element.clientHeight,
      });
    };

    syncViewportSize();
    const observer =
      typeof ResizeObserver === 'function' ? new ResizeObserver(() => syncViewportSize()) : null;
    observer?.observe(element);

    return () => {
      observer?.disconnect();
    };
  }, []);

  React.useEffect(() => {
    const isCanvasKeyboardTarget = (target: EventTarget | null) => {
      const element = target instanceof HTMLElement ? target : document.activeElement;
      if (!(element instanceof HTMLElement)) return !readOnly;
      if (readOnly) return Boolean(reactFlowWrapper.current?.contains(element));
      // Historical canvases coexist with the working editor. Capture listeners
      // run before their React bubble fence, so the working canvas must opt out.
      return !element.closest('[data-definition-view]');
    };
    const shouldHandleSpace = (target: EventTarget | null) => {
      const element = target instanceof HTMLElement ? target : document.activeElement;
      return !(
        element instanceof HTMLElement &&
        (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' || element.isContentEditable)
      );
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isCanvasKeyboardTarget(event.target)) return;
      if (event.code === 'Space') {
        if (!shouldHandleSpace(event.target)) {
          return;
        }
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
      if (!isCanvasKeyboardTarget(event.target)) {
        if (readOnly && event.code === 'Space') setIsSpacePressed(false);
        return;
      }
      if (event.code === 'Space') {
        if (shouldHandleSpace(event.target)) {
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
  }, [readOnly, setActiveTool]);

  React.useEffect(() => {
    const instance = reactFlowInstance.current;
    if (
      !flowReady ||
      !instance ||
      hasInitializedViewportRef.current ||
      viewportSize.width <= 0 ||
      viewportSize.height <= 0
    ) {
      return;
    }

    const nextViewport =
      (readOnly ? initialViewport : undefined) ??
      resolveGatewayInitialViewport({
        nodes,
        viewportSize,
      });

    hasInitializedViewportRef.current = true;
    updateViewportState(nextViewport);
    void instance.setViewport(nextViewport, { duration: 0 });
  }, [flowReady, nodes, updateViewportState, viewportSize, readOnly, initialViewport]);

  return (
    <div
      ref={reactFlowWrapper}
      className={`gateway-canvas${isViewportPanning ? ' cursor-grabbing' : effectivePan ? ' canvas-cursor-grab' : ''}`}
    >
      <div className="canvas-toolbar-layer">
        <CanvasToolRail
          activeTool={activeTool}
          spacePanActive={isSpacePressed}
          focusSelectionDisabled={selectedNodes.length === 0}
          onSelectTool={() => setActiveTool('select')}
          onPanTool={() => setActiveTool('pan')}
          onFit={handleZoomToFit}
          onCenter={handleZoomToFit}
          onFocusSelection={() => {
            if (selectedNodes.length === 0) {
              return;
            }
            void reactFlowInstance.current?.fitView({
              nodes: selectedNodes.map((node) => ({ id: node.id })),
              padding: 0.3,
              duration: 200,
              maxZoom: FIT_VIEW_MAX_ZOOM,
            });
          }}
          actions={railActions}
        />
        {!readOnly && autoLayoutMenuOpen && nodes.length > 0 ? (
          <div
            ref={autoLayoutMenuRef}
            className="gateway-auto-layout-menu nopan"
            role="menu"
            aria-label={gatewayText('canvas.autoLayoutDirection')}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              role="menuitem"
              className={`gateway-auto-layout-menu__item${
                layoutDirection === 'horizontal' ? ' gateway-auto-layout-menu__item--active' : ''
              }`}
              onClick={() => handleAutoLayout('horizontal')}
            >
              <ArrowRight size={14} />
              <span>{gatewayText('canvas.horizontal')}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className={`gateway-auto-layout-menu__item${
                layoutDirection === 'vertical' ? ' gateway-auto-layout-menu__item--active' : ''
              }`}
              onClick={() => handleAutoLayout('vertical')}
            >
              <ArrowDown size={14} />
              <span>{gatewayText('canvas.vertical')}</span>
            </button>
          </div>
        ) : null}
      </div>
      <GatewayCanvasProvider value={canvasCallbacks}>
        <ReactFlow
          className="canvas-grid"
          nodes={flowNodes}
          edges={displayEdges}
          onNodesChange={handleNodesChange}
          onEdgesChange={handleEdgesChange}
          onConnect={handleConnect}
          isValidConnection={handleIsValidConnection}
          nodeTypes={baseNodeTypes}
          edgeTypes={edgeTypes}
          defaultEdgeOptions={defaultEdgeOptions}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          onInit={(instance) => {
            reactFlowInstance.current = instance;
            setFlowReady(true);
          }}
          onMoveStart={() => {
            setConfigPanelNodeId(null);
            if (effectivePan) {
              setIsViewportPanning(true);
            }
          }}
          onMove={(_, viewport) => {
            updateViewportState(viewport);
          }}
          onMoveEnd={() => {
            setIsViewportPanning(false);
            flushPendingInteractionDocument();
          }}
          snapToGrid
          snapGrid={[16, 16]}
          deleteKeyCode={readOnly ? null : ['Backspace', 'Delete']}
          multiSelectionKeyCode="Shift"
          minZoom={0.1}
          proOptions={{ hideAttribution: true }}
          nodesDraggable={!readOnly && !effectivePan}
          nodesConnectable={!readOnly}
          onNodeClick={(_, node) => {
            setConfigPanelNodeId(resolveConfigurableNode(node as GatewayNode)?.id ?? null);
          }}
          onPaneClick={() => {
            setConfigPanelNodeId(null);
          }}
          onNodeDragStart={() => {
            setConfigPanelNodeId(null);
          }}
          onNodeDragStop={() => flushPendingInteractionDocument()}
          elementsSelectable={!effectivePan}
          selectionOnDrag={!effectivePan}
          panOnDrag={effectivePan ? [0, 1] : [1]}
        >
          <CanvasZoomHud
            onMinimapViewportChange={({ x, y }) => {
              const instance = reactFlowInstance.current;
              if (!instance) return;
              const zoom = instance.getZoom();
              const nextViewport = { x: -x * zoom, y: -y * zoom, zoom };
              void instance.setViewport(nextViewport, { duration: 0 });
            }}
            className="nopan"
            scale={zoom}
            minimapModel={minimapModel}
            menuOpen={showZoomMenu}
            menuRef={zoomMenuRef}
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
            onToggleMenu={() => setShowZoomMenu((prev) => !prev)}
            onSelectScale={handleZoomTo}
            onFit={handleZoomToFit}
          />
        </ReactFlow>
      </GatewayCanvasProvider>

      {!readOnly && selectorPanel?.visible && (
        <NodeSelectorPanel
          position={selectorPanel.position}
          assetGroups={gatewayAssetGroups}
          insertKind={selectorPanel.edgeId ? 'edge-insert' : 'quick-insert'}
          onSelectNode={handleSelectNodeFromPanel}
          onClose={() => setSelectorPanel(null)}
        />
      )}
    </div>
  );
}
