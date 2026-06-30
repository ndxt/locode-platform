import type { Viewport } from '@xyflow/react';
import dagre from 'dagre';
import type { InteractiveTableNode, TableNode } from '../types';

export interface ErAutoLayoutSize {
  width: number;
  height: number;
}

export interface ErAutoLayoutPosition {
  x: number;
  y: number;
}

export interface ErAutoLayoutBounds extends ErAutoLayoutPosition, ErAutoLayoutSize {}

export interface ErAutoLayoutSafeMargins {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface ErAutoLayoutMeasurement {
  id: string;
  width?: number | null;
  height?: number | null;
  measured?: {
    width?: number | null;
    height?: number | null;
  };
}

export interface ErAutoLayoutEdge {
  source: string;
  target: string;
}

export interface ErAutoLayoutOptions {
  measurements?: readonly ErAutoLayoutMeasurement[] | ReadonlyMap<string, ErAutoLayoutMeasurement>;
  edges?: readonly ErAutoLayoutEdge[];
  viewportSize?: ErAutoLayoutSize;
  hasBottomDrawer?: boolean;
  maxColumns?: number;
}

export interface ErAutoLayoutResult {
  positions: Map<string, ErAutoLayoutPosition>;
  sizes: Map<string, ErAutoLayoutSize>;
  bounds: ErAutoLayoutBounds | null;
  columnCount: number;
  safeMargins: ErAutoLayoutSafeMargins;
}

export interface ErAutoLayoutViewportOptions {
  bounds: ErAutoLayoutBounds | null;
  viewportSize?: ErAutoLayoutSize;
  safeMargins?: ErAutoLayoutSafeMargins;
  maxZoom?: number;
  minZoom?: number;
}

type ErLayoutNode = Pick<TableNode, 'id' | 'data'>;

export const ER_AUTO_LAYOUT_CONFIG = {
  nodeWidthFallback: 380,
  nodeMinHeight: 72,
  headerHeight: 32,
  rowHeight: 26,
  nodeHeightBuffer: 14,
  columnGap: 64,
  rowGap: 80,
  gridSize: 16,
  defaultViewportWidth: 1440,
  defaultViewportHeight: 900,
  maxColumns: 4,
  safeMarginLeft: 128,
  safeMarginTop: 104,
  safeMarginRight: 96,
  safeMarginBottom: 96,
  safeMarginBottomWithDrawer: 360,
  minSafeWidth: 360,
  minSafeHeight: 240,
} as const;

function toPositiveNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function snapUp(value: number) {
  return Math.ceil(value / ER_AUTO_LAYOUT_CONFIG.gridSize) * ER_AUTO_LAYOUT_CONFIG.gridSize;
}

function buildMeasurementMap(
  measurements?: readonly ErAutoLayoutMeasurement[] | ReadonlyMap<string, ErAutoLayoutMeasurement>,
) {
  if (!measurements) {
    return new Map<string, ErAutoLayoutMeasurement>();
  }
  if ('get' in measurements) {
    const result = new Map<string, ErAutoLayoutMeasurement>();
    measurements.forEach((measurement, nodeId) => {
      result.set(nodeId, measurement);
    });
    return result;
  }
  return new Map(measurements.map((measurement) => [measurement.id, measurement]));
}

function getMeasuredSize(
  measurement: ErAutoLayoutMeasurement | undefined,
  dimension: 'width' | 'height',
) {
  return (
    toPositiveNumber(measurement?.measured?.[dimension]) ??
    toPositiveNumber(measurement?.[dimension])
  );
}

function estimateNodeSize(
  node: ErLayoutNode,
  measurement: ErAutoLayoutMeasurement | undefined,
): ErAutoLayoutSize {
  const columnCount = Array.isArray(node.data.columns) ? node.data.columns.length : 0;
  return {
    width: getMeasuredSize(measurement, 'width') ?? ER_AUTO_LAYOUT_CONFIG.nodeWidthFallback,
    height:
      getMeasuredSize(measurement, 'height') ??
      Math.max(
        ER_AUTO_LAYOUT_CONFIG.nodeMinHeight,
        ER_AUTO_LAYOUT_CONFIG.headerHeight +
          columnCount * ER_AUTO_LAYOUT_CONFIG.rowHeight +
          ER_AUTO_LAYOUT_CONFIG.nodeHeightBuffer,
      ),
  };
}

function getSafeMargins(hasBottomDrawer: boolean | undefined): ErAutoLayoutSafeMargins {
  return {
    left: ER_AUTO_LAYOUT_CONFIG.safeMarginLeft,
    top: ER_AUTO_LAYOUT_CONFIG.safeMarginTop,
    right: ER_AUTO_LAYOUT_CONFIG.safeMarginRight,
    bottom: hasBottomDrawer
      ? ER_AUTO_LAYOUT_CONFIG.safeMarginBottomWithDrawer
      : ER_AUTO_LAYOUT_CONFIG.safeMarginBottom,
  };
}

function resolveColumnCount(nodeCount: number, maxColumns: number) {
  if (nodeCount === 0) {
    return 0;
  }
  const maxColumnCount = Math.min(nodeCount, Math.max(1, Math.floor(maxColumns)));
  if (nodeCount === 1 || maxColumnCount === 1) {
    return 1;
  }
  return clamp(Math.ceil(Math.sqrt(nodeCount)), 2, maxColumnCount);
}

function buildBounds(
  positions: Map<string, ErAutoLayoutPosition>,
  sizes: Map<string, ErAutoLayoutSize>,
): ErAutoLayoutBounds | null {
  if (positions.size === 0) {
    return null;
  }

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  positions.forEach((position, nodeId) => {
    const size = sizes.get(nodeId);
    if (!size) {
      return;
    }
    minX = Math.min(minX, position.x);
    minY = Math.min(minY, position.y);
    maxX = Math.max(maxX, position.x + size.width);
    maxY = Math.max(maxY, position.y + size.height);
  });

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    return null;
  }

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

function buildRelationAwareLayout(
  nodes: readonly ErLayoutNode[],
  edges: readonly ErAutoLayoutEdge[],
  sizes: Map<string, ErAutoLayoutSize>,
  safeMargins: ErAutoLayoutSafeMargins,
): Map<string, ErAutoLayoutPosition> | undefined {
  const nodeIds = new Set(nodes.map((node) => node.id));
  const validEdges = edges.filter(
    (edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target) && edge.source !== edge.target,
  );
  if (validEdges.length === 0) {
    return undefined;
  }

  try {
    const graph = new dagre.graphlib.Graph();
    graph.setGraph({
      rankdir: 'LR',
      nodesep: ER_AUTO_LAYOUT_CONFIG.rowGap,
      ranksep: ER_AUTO_LAYOUT_CONFIG.columnGap * 2,
      marginx: 0,
      marginy: 0,
    });
    graph.setDefaultEdgeLabel(() => ({}));
    nodes.forEach((node) => {
      const size = sizes.get(node.id) ?? {
        width: ER_AUTO_LAYOUT_CONFIG.nodeWidthFallback,
        height: ER_AUTO_LAYOUT_CONFIG.nodeMinHeight,
      };
      graph.setNode(node.id, size);
    });
    validEdges.forEach((edge) => {
      graph.setEdge(edge.source, edge.target);
    });
    dagre.layout(graph);

    const rawPositions = new Map<string, ErAutoLayoutPosition>();
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    nodes.forEach((node) => {
      const graphNode = graph.node(node.id);
      const size = sizes.get(node.id);
      if (!graphNode || !size) {
        return;
      }
      const x = graphNode.x - size.width / 2;
      const y = graphNode.y - size.height / 2;
      rawPositions.set(node.id, { x, y });
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
    });
    if (rawPositions.size !== nodes.length || !Number.isFinite(minX) || !Number.isFinite(minY)) {
      return undefined;
    }

    const offsetX = safeMargins.left - minX;
    const offsetY = safeMargins.top - minY;
    const positions = new Map<string, ErAutoLayoutPosition>();
    rawPositions.forEach((position, nodeId) => {
      positions.set(nodeId, {
        x: snapUp(position.x + offsetX),
        y: snapUp(position.y + offsetY),
      });
    });
    return positions;
  } catch {
    return undefined;
  }
}

export function buildErAutoLayout(
  nodes: readonly ErLayoutNode[],
  options: ErAutoLayoutOptions = {},
): ErAutoLayoutResult {
  const safeMargins = getSafeMargins(options.hasBottomDrawer);
  const measurementMap = buildMeasurementMap(options.measurements);
  const sizes = new Map<string, ErAutoLayoutSize>();
  nodes.forEach((node) => {
    sizes.set(node.id, estimateNodeSize(node, measurementMap.get(node.id)));
  });

  const widestNode = Math.max(
    ER_AUTO_LAYOUT_CONFIG.nodeWidthFallback,
    ...Array.from(sizes.values(), (size) => size.width),
  );
  const columnCount = resolveColumnCount(
    nodes.length,
    options.maxColumns ?? ER_AUTO_LAYOUT_CONFIG.maxColumns,
  );

  const positions = new Map<string, ErAutoLayoutPosition>();
  const relationPositions = buildRelationAwareLayout(
    nodes,
    options.edges ?? [],
    sizes,
    safeMargins,
  );
  if (relationPositions) {
    return {
      positions: relationPositions,
      sizes,
      bounds: buildBounds(relationPositions, sizes),
      columnCount,
      safeMargins,
    };
  }

  let currentY = snapUp(safeMargins.top);
  for (let rowStart = 0; rowStart < nodes.length; rowStart += columnCount || 1) {
    const rowNodes = nodes.slice(rowStart, rowStart + columnCount);
    const rowHeight = Math.max(...rowNodes.map((node) => sizes.get(node.id)?.height ?? 0));

    rowNodes.forEach((node, columnIndex) => {
      positions.set(node.id, {
        x: snapUp(safeMargins.left + columnIndex * (widestNode + ER_AUTO_LAYOUT_CONFIG.columnGap)),
        y: currentY,
      });
    });

    currentY = snapUp(currentY + rowHeight + ER_AUTO_LAYOUT_CONFIG.rowGap);
  }

  return {
    positions,
    sizes,
    bounds: buildBounds(positions, sizes),
    columnCount,
    safeMargins,
  };
}

export function buildErAutoLayoutViewport(
  options: ErAutoLayoutViewportOptions,
): Viewport | undefined {
  const bounds = options.bounds;
  const viewportSize = options.viewportSize;
  if (!bounds || !viewportSize?.width || !viewportSize.height) {
    return undefined;
  }

  const safeMargins = options.safeMargins ?? getSafeMargins(false);
  const safeWidth = Math.max(
    ER_AUTO_LAYOUT_CONFIG.minSafeWidth,
    viewportSize.width - safeMargins.left - safeMargins.right,
  );
  const safeHeight = Math.max(
    ER_AUTO_LAYOUT_CONFIG.minSafeHeight,
    viewportSize.height - safeMargins.top - safeMargins.bottom,
  );
  const maxZoom = options.maxZoom ?? 1;
  const minZoom = options.minZoom ?? 0.2;
  const zoom = clamp(
    Math.min(safeWidth / bounds.width, safeHeight / bounds.height, maxZoom),
    minZoom,
    maxZoom,
  );

  return {
    x: safeMargins.left + (safeWidth - bounds.width * zoom) / 2 - bounds.x * zoom,
    y: safeMargins.top + (safeHeight - bounds.height * zoom) / 2 - bounds.y * zoom,
    zoom,
  };
}

export function toErAutoLayoutMeasurements(
  nodes: readonly InteractiveTableNode[],
): ErAutoLayoutMeasurement[] {
  return nodes.map((node) => ({
    id: node.id,
    ...(node.width === undefined ? {} : { width: node.width }),
    ...(node.height === undefined ? {} : { height: node.height }),
    ...(node.measured === undefined ? {} : { measured: node.measured }),
  }));
}
