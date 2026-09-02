import type { ApplicationMapNode, ApplicationMapPoint } from '@shenbi/application-map';
import type { Viewport } from '@xyflow/react';
import {
  getApplicationMapNodeSize,
  rectsIntersect,
  type ApplicationMapRect,
} from './edge-geometry';

export interface ApplicationMapNodeSpatialIndexStats {
  nodeCount: number;
  bucketCount: number;
  membershipCount: number;
  maximumMembershipsPerNode: number;
}

export interface ApplicationMapViewportSize {
  width: number;
  height: number;
}

const DEFAULT_CELL_SIZE = 512;

/**
 * Mutable fixed-size node index used to project only viewport-adjacent nodes
 * into React Flow. A normal 248x120 node belongs to at most four 512px cells,
 * so position updates and local queries never scan the full application map.
 */
export class ApplicationMapNodeSpatialIndex {
  readonly cellSize: number;

  private nodesById = new Map<string, ApplicationMapNode>();
  private cellNodeIds = new Map<string, Set<string>>();
  private membershipsByNodeId = new Map<string, string[]>();
  private orderByNodeId = new Map<string, number>();
  private nextOrder = 0;

  constructor(nodes: Iterable<ApplicationMapNode> = [], cellSize = DEFAULT_CELL_SIZE) {
    if (!Number.isFinite(cellSize) || cellSize <= 0) {
      throw new RangeError('Application Map node index cell size must be positive');
    }
    this.cellSize = cellSize;
    this.reset(nodes);
  }

  get size(): number {
    return this.nodesById.size;
  }

  get(nodeId: string): ApplicationMapNode | undefined {
    return this.nodesById.get(nodeId);
  }

  /** Atomically adopts a fully prepared index without changing object identity. */
  replaceWith(prepared: ApplicationMapNodeSpatialIndex): void {
    if (prepared.cellSize !== this.cellSize) {
      throw new Error('Cannot replace Application Map node index with a different cell size');
    }
    this.nodesById = prepared.nodesById;
    this.cellNodeIds = prepared.cellNodeIds;
    this.membershipsByNodeId = prepared.membershipsByNodeId;
    this.orderByNodeId = prepared.orderByNodeId;
    this.nextOrder = prepared.nextOrder;
  }

  getStats(): ApplicationMapNodeSpatialIndexStats {
    let membershipCount = 0;
    let maximumMembershipsPerNode = 0;
    for (const keys of this.membershipsByNodeId.values()) {
      membershipCount += keys.length;
      maximumMembershipsPerNode = Math.max(maximumMembershipsPerNode, keys.length);
    }
    return {
      nodeCount: this.nodesById.size,
      bucketCount: this.cellNodeIds.size,
      membershipCount,
      maximumMembershipsPerNode,
    };
  }

  reset(nodes: Iterable<ApplicationMapNode>): void {
    this.nodesById = new Map();
    this.cellNodeIds = new Map();
    this.membershipsByNodeId = new Map();
    this.orderByNodeId = new Map();
    this.nextOrder = 0;
    for (const node of nodes) this.upsertNode(node);
  }

  upsertNode(node: ApplicationMapNode): void {
    const previous = this.nodesById.get(node.id);
    if (!this.orderByNodeId.has(node.id)) this.orderByNodeId.set(node.id, this.nextOrder++);
    this.nodesById.set(node.id, node);
    const previousSize = previous ? getApplicationMapNodeSize(previous) : undefined;
    const nextSize = getApplicationMapNodeSize(node);
    if (
      previous &&
      previous.position.x === node.position.x &&
      previous.position.y === node.position.y &&
      previousSize?.width === nextSize.width &&
      previousSize.height === nextSize.height
    ) {
      return;
    }
    this.removeMemberships(node.id);
    this.addMemberships(node);
  }

  updateNodePosition(nodeId: string, position: ApplicationMapPoint): void {
    const node = this.nodesById.get(nodeId);
    if (!node || (node.position.x === position.x && node.position.y === position.y)) return;
    this.upsertNode({ ...node, position });
  }

  removeNode(nodeId: string): void {
    if (!this.nodesById.delete(nodeId)) return;
    this.removeMemberships(nodeId);
    this.orderByNodeId.delete(nodeId);
  }

  query(rect: ApplicationMapRect, overscan = 0): ApplicationMapNode[] {
    const padding = Number.isFinite(overscan) ? Math.max(0, overscan) : 0;
    const expanded = {
      minX: rect.minX - padding,
      minY: rect.minY - padding,
      maxX: rect.maxX + padding,
      maxY: rect.maxY + padding,
    };
    const minCellX = Math.floor(expanded.minX / this.cellSize);
    const maxCellX = Math.floor(expanded.maxX / this.cellSize);
    const minCellY = Math.floor(expanded.minY / this.cellSize);
    const maxCellY = Math.floor(expanded.maxY / this.cellSize);
    const ids = new Set<string>();
    for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
      for (let cellY = minCellY; cellY <= maxCellY; cellY += 1) {
        const bucket = this.cellNodeIds.get(cellKey(cellX, cellY));
        if (bucket) for (const id of bucket) ids.add(id);
      }
    }
    const nodes: ApplicationMapNode[] = [];
    for (const id of ids) {
      const node = this.nodesById.get(id);
      if (node && rectsIntersect(expanded, nodeRect(node))) nodes.push(node);
    }
    nodes.sort(
      (left, right) =>
        (this.orderByNodeId.get(left.id) ?? Number.MAX_SAFE_INTEGER) -
        (this.orderByNodeId.get(right.id) ?? Number.MAX_SAFE_INTEGER),
    );
    return nodes;
  }

  queryViewport(
    viewport: Viewport,
    size: ApplicationMapViewportSize,
    overscanPx = 240,
  ): ApplicationMapNode[] {
    const zoom = Number.isFinite(viewport.zoom) ? Math.max(0.01, viewport.zoom) : 1;
    const width = Number.isFinite(size.width) ? Math.max(0, size.width) : 0;
    const height = Number.isFinite(size.height) ? Math.max(0, size.height) : 0;
    return this.query(
      {
        minX: -viewport.x / zoom,
        minY: -viewport.y / zoom,
        maxX: (width - viewport.x) / zoom,
        maxY: (height - viewport.y) / zoom,
      },
      Math.max(0, overscanPx) / zoom,
    );
  }

  private addMemberships(node: ApplicationMapNode): void {
    const rect = nodeRect(node);
    const keys: string[] = [];
    const minCellX = Math.floor(rect.minX / this.cellSize);
    const maxCellX = Math.floor(rect.maxX / this.cellSize);
    const minCellY = Math.floor(rect.minY / this.cellSize);
    const maxCellY = Math.floor(rect.maxY / this.cellSize);
    for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
      for (let cellY = minCellY; cellY <= maxCellY; cellY += 1) {
        const key = cellKey(cellX, cellY);
        keys.push(key);
        appendSet(this.cellNodeIds, key, node.id);
      }
    }
    this.membershipsByNodeId.set(node.id, keys);
  }

  private removeMemberships(nodeId: string): void {
    for (const key of this.membershipsByNodeId.get(nodeId) ?? []) {
      const bucket = this.cellNodeIds.get(key);
      bucket?.delete(nodeId);
      if (bucket?.size === 0) this.cellNodeIds.delete(key);
    }
    this.membershipsByNodeId.delete(nodeId);
  }
}

function nodeRect(node: ApplicationMapNode): ApplicationMapRect {
  const size = getApplicationMapNodeSize(node);
  return {
    minX: node.position.x,
    minY: node.position.y,
    maxX: node.position.x + size.width,
    maxY: node.position.y + size.height,
  };
}

function cellKey(x: number, y: number): string {
  return `${x}:${y}`;
}

function appendSet<K, V>(map: Map<K, Set<V>>, key: K, value: V): void {
  const bucket = map.get(key);
  if (bucket) bucket.add(value);
  else map.set(key, new Set([value]));
}
