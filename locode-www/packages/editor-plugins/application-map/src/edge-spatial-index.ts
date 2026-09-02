import type {
  ApplicationMapEdge,
  ApplicationMapNode,
  ApplicationMapPoint,
} from '@shenbi/application-map';
import {
  distanceToApplicationMapBezier,
  flattenApplicationMapBezier,
  getApplicationMapEdgeGeometry,
  getApplicationMapNodeSize,
  rectsIntersect,
  type ApplicationMapBezierGeometry,
  type ApplicationMapRect,
} from './edge-geometry';

export interface IndexedApplicationMapEdge {
  edge: ApplicationMapEdge;
  geometry: ApplicationMapBezierGeometry;
}

export interface ApplicationMapEdgeSpatialIndexStats {
  edgeCount: number;
  membershipCount: number;
  maximumMembershipsPerEdge: number;
  overflowEdgeCount: number;
  edgesByLevel: number[];
}

export interface ApplicationMapEdgeSpatialQueryStats {
  membershipVisits: number;
  uniqueCandidateCount: number;
  truncated: boolean;
}

const DEFAULT_CELL_SIZE = 512;
const GRID_SCALE = 16;
const GRID_LEVEL_COUNT = 5;
const MAX_CELLS_PER_EDGE_LEVEL = 128;
export const APPLICATION_MAP_EDGE_HIT_TEST_CANDIDATE_LIMIT = 256;

interface SpatialGridLevel {
  cellSize: number;
  cellEdgeIds: Map<string, Set<string>>;
}

interface EdgeGridMembership {
  level: number;
  keys: string[];
}

/**
 * Mutable runtime-only edge index. It is updated by small domain patches and
 * transient node positions, so a drag never rebuilds the 60k-edge set. Long
 * cables move to a coarser grid instead of filling their entire bounding box.
 */
export class ApplicationMapEdgeSpatialIndex {
  readonly cellSize: number;

  private nodesById = new Map<string, ApplicationMapNode>();
  private edgesById = new Map<string, ApplicationMapEdge>();
  private geometryById = new Map<string, ApplicationMapBezierGeometry>();
  private incidentEdgeIdsByNodeId = new Map<string, Set<string>>();
  private gridLevels: SpatialGridLevel[];
  private gridMembershipByEdgeId = new Map<string, EdgeGridMembership>();
  private overflowEdgeIds = new Set<string>();
  private lastQueryStats: ApplicationMapEdgeSpatialQueryStats = {
    membershipVisits: 0,
    uniqueCandidateCount: 0,
    truncated: false,
  };
  private lastIncidentLimitCheckVisits = 0;

  constructor(
    nodes: Iterable<ApplicationMapNode> = [],
    edges: Iterable<ApplicationMapEdge> = [],
    cellSize = DEFAULT_CELL_SIZE,
  ) {
    if (!Number.isFinite(cellSize) || cellSize <= 0) {
      throw new RangeError('Application Map edge index cell size must be positive');
    }
    this.cellSize = cellSize;
    this.gridLevels = createGridLevels(cellSize);
    this.reset(nodes, edges);
  }

  get size(): number {
    return this.geometryById.size;
  }

  getStats(): ApplicationMapEdgeSpatialIndexStats {
    const edgesByLevel = new Array(this.gridLevels.length).fill(0) as number[];
    let membershipCount = 0;
    let maximumMembershipsPerEdge = 0;
    for (const membership of this.gridMembershipByEdgeId.values()) {
      edgesByLevel[membership.level] = (edgesByLevel[membership.level] ?? 0) + 1;
      membershipCount += membership.keys.length;
      maximumMembershipsPerEdge = Math.max(maximumMembershipsPerEdge, membership.keys.length);
    }
    return {
      edgeCount: this.geometryById.size,
      membershipCount,
      maximumMembershipsPerEdge,
      overflowEdgeCount: this.overflowEdgeIds.size,
      edgesByLevel,
    };
  }

  getLastQueryStats(): ApplicationMapEdgeSpatialQueryStats {
    return this.lastQueryStats;
  }

  getLastIncidentLimitCheckVisitCount(): number {
    return this.lastIncidentLimitCheckVisits;
  }

  reset(nodes: Iterable<ApplicationMapNode>, edges: Iterable<ApplicationMapEdge>): void {
    this.nodesById = new Map();
    this.edgesById = new Map();
    this.geometryById = new Map();
    this.incidentEdgeIdsByNodeId = new Map();
    this.gridLevels = createGridLevels(this.cellSize);
    this.gridMembershipByEdgeId = new Map();
    this.overflowEdgeIds = new Set();
    for (const node of nodes) {
      this.nodesById.set(node.id, node);
      this.incidentEdgeIdsByNodeId.set(node.id, new Set());
    }
    for (const edge of edges) this.upsertEdge(edge);
  }

  get(edgeId: string): IndexedApplicationMapEdge | undefined {
    const edge = this.edgesById.get(edgeId);
    const geometry = this.geometryById.get(edgeId);
    return edge && geometry ? { edge, geometry } : undefined;
  }

  getNode(nodeId: string): ApplicationMapNode | undefined {
    return this.nodesById.get(nodeId);
  }

  /** Atomically adopts a fully prepared index without changing Canvas refs. */
  replaceWith(prepared: ApplicationMapEdgeSpatialIndex): void {
    if (prepared.cellSize !== this.cellSize) {
      throw new Error('Cannot replace Application Map edge index with a different cell size');
    }
    this.nodesById = prepared.nodesById;
    this.edgesById = prepared.edgesById;
    this.geometryById = prepared.geometryById;
    this.incidentEdgeIdsByNodeId = prepared.incidentEdgeIdsByNodeId;
    this.gridLevels = prepared.gridLevels;
    this.gridMembershipByEdgeId = prepared.gridMembershipByEdgeId;
    this.overflowEdgeIds = prepared.overflowEdgeIds;
    this.lastQueryStats = prepared.lastQueryStats;
    this.lastIncidentLimitCheckVisits = prepared.lastIncidentLimitCheckVisits;
  }

  /**
   * Returns the indexed cables touching a small node set. This is used by the
   * drag overlay: their temporary geometry cannot be discovered through the
   * static grid because that grid intentionally keeps the committed bounds.
   */
  getIncidentEdges(
    nodeIds: Iterable<string>,
    limit = Number.POSITIVE_INFINITY,
  ): IndexedApplicationMapEdge[] {
    const normalizedLimit = Number.isFinite(limit)
      ? Math.max(0, Math.floor(limit))
      : Number.POSITIVE_INFINITY;
    if (normalizedLimit === 0) return [];
    const edgeIds = new Set<string>();
    for (const nodeId of nodeIds) {
      for (const edgeId of this.incidentEdgeIdsByNodeId.get(nodeId) ?? []) {
        edgeIds.add(edgeId);
        if (edgeIds.size >= normalizedLimit) break;
      }
      if (edgeIds.size >= normalizedLimit) break;
    }
    const result: IndexedApplicationMapEdge[] = [];
    for (const edgeId of edgeIds) {
      const indexed = this.get(edgeId);
      if (indexed) result.push(indexed);
    }
    return result;
  }

  /** Checks a drag budget while visiting at most limit + 1 unique edge ids. */
  exceedsIncidentEdgeLimit(nodeIds: Iterable<string>, limit: number): boolean {
    const normalizedLimit = Math.max(0, Math.floor(limit));
    const edgeIds = new Set<string>();
    this.lastIncidentLimitCheckVisits = 0;
    for (const nodeId of nodeIds) {
      for (const edgeId of this.incidentEdgeIdsByNodeId.get(nodeId) ?? []) {
        this.lastIncidentLimitCheckVisits += 1;
        edgeIds.add(edgeId);
        if (edgeIds.size > normalizedLimit) return true;
      }
    }
    return false;
  }

  upsertNode(node: ApplicationMapNode): void {
    this.upsertNodes([node]);
  }

  /** Updates many node positions while rebuilding each shared incident edge once. */
  upsertNodes(nodes: Iterable<ApplicationMapNode>): void {
    const incidentEdgeIds = new Set<string>();
    for (const node of nodes) {
      const previous = this.nodesById.get(node.id);
      this.nodesById.set(node.id, node);
      if (!this.incidentEdgeIdsByNodeId.has(node.id)) {
        this.incidentEdgeIdsByNodeId.set(node.id, new Set());
      }
      if (
        previous &&
        previous.position.x === node.position.x &&
        previous.position.y === node.position.y &&
        getApplicationMapNodeSize(previous).width === getApplicationMapNodeSize(node).width &&
        getApplicationMapNodeSize(previous).height === getApplicationMapNodeSize(node).height
      ) {
        continue;
      }
      for (const edgeId of this.incidentEdgeIdsByNodeId.get(node.id) ?? []) {
        incidentEdgeIds.add(edgeId);
      }
    }
    for (const edgeId of incidentEdgeIds) {
      this.removeGeometry(edgeId);
      this.indexGeometry(edgeId);
    }
  }

  updateNodePosition(nodeId: string, position: ApplicationMapPoint): void {
    const node = this.nodesById.get(nodeId);
    if (!node || (node.position.x === position.x && node.position.y === position.y)) return;
    this.upsertNode({ ...node, position });
  }

  removeNode(nodeId: string): void {
    const incident = [...(this.incidentEdgeIdsByNodeId.get(nodeId) ?? [])];
    for (const edgeId of incident) this.removeEdge(edgeId);
    this.incidentEdgeIdsByNodeId.delete(nodeId);
    this.nodesById.delete(nodeId);
  }

  upsertEdge(edge: ApplicationMapEdge): void {
    const previous = this.edgesById.get(edge.id);
    if (previous) {
      this.incidentEdgeIdsByNodeId.get(previous.source)?.delete(edge.id);
      this.incidentEdgeIdsByNodeId.get(previous.target)?.delete(edge.id);
      this.removeGeometry(edge.id);
    }
    this.edgesById.set(edge.id, edge);
    appendSet(this.incidentEdgeIdsByNodeId, edge.source, edge.id);
    appendSet(this.incidentEdgeIdsByNodeId, edge.target, edge.id);
    this.indexGeometry(edge.id);
  }

  removeEdge(edgeId: string): void {
    const edge = this.edgesById.get(edgeId);
    if (!edge) return;
    this.edgesById.delete(edgeId);
    this.incidentEdgeIdsByNodeId.get(edge.source)?.delete(edgeId);
    this.incidentEdgeIdsByNodeId.get(edge.target)?.delete(edgeId);
    this.removeGeometry(edgeId);
  }

  query(
    rect: ApplicationMapRect,
    excludedIds?: ReadonlySet<string>,
    uniqueCandidateLimit = Number.POSITIVE_INFINITY,
    excludedNodeIds?: ReadonlySet<string>,
  ): IndexedApplicationMapEdge[] {
    const normalizedCandidateLimit = Number.isFinite(uniqueCandidateLimit)
      ? Math.max(0, Math.floor(uniqueCandidateLimit))
      : Number.POSITIVE_INFINITY;
    const ids = new Set<string>();
    let membershipVisits = 0;
    let truncated = false;
    const addCandidate = (id: string) => {
      // A cable may be present in several cells. Hidden cables and repeated
      // memberships must not consume the bounded visible-candidate budget,
      // otherwise a collapsed API hub can starve later visible cables in the
      // same bucket.
      if (ids.has(id) || excludedIds?.has(id)) return true;
      const edge = this.edgesById.get(id);
      if (!edge || excludedNodeIds?.has(edge.source) || excludedNodeIds?.has(edge.target)) {
        return true;
      }
      if (membershipVisits >= normalizedCandidateLimit) {
        truncated = true;
        return false;
      }
      membershipVisits += 1;
      ids.add(id);
      return true;
    };
    candidateScan: {
      for (const id of this.overflowEdgeIds) {
        if (!addCandidate(id)) break candidateScan;
      }
      for (const level of this.gridLevels) {
        const minCellX = Math.floor(rect.minX / level.cellSize);
        const maxCellX = Math.floor(rect.maxX / level.cellSize);
        const minCellY = Math.floor(rect.minY / level.cellSize);
        const maxCellY = Math.floor(rect.maxY / level.cellSize);
        for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
          for (let cellY = minCellY; cellY <= maxCellY; cellY += 1) {
            const bucket = level.cellEdgeIds.get(cellKey(cellX, cellY));
            if (bucket) {
              for (const id of bucket) {
                if (!addCandidate(id)) break candidateScan;
              }
            }
          }
        }
      }
    }
    const result: IndexedApplicationMapEdge[] = [];
    for (const id of ids) {
      const edge = this.edgesById.get(id);
      const geometry = this.geometryById.get(id);
      if (edge && geometry && rectsIntersect(rect, geometry.bounds)) {
        result.push({ edge, geometry });
      }
    }
    this.lastQueryStats = {
      membershipVisits,
      uniqueCandidateCount: ids.size,
      truncated,
    };
    return result;
  }

  hitTest(
    point: ApplicationMapPoint,
    radius: number,
    excludedNodeIds?: ReadonlySet<string>,
    candidateVisitLimit = APPLICATION_MAP_EDGE_HIT_TEST_CANDIDATE_LIMIT,
  ): IndexedApplicationMapEdge | undefined {
    const candidates = this.query(
      {
        minX: point.x - radius,
        minY: point.y - radius,
        maxX: point.x + radius,
        maxY: point.y + radius,
      },
      undefined,
      candidateVisitLimit,
      excludedNodeIds,
    );
    let closest: IndexedApplicationMapEdge | undefined;
    let closestDistance = radius;
    for (const candidate of candidates) {
      // Keep the polyline approximation below roughly 1.5 screen pixels for
      // the 12px UI hit radius at any zoom. A radius/3 tolerance could miss a
      // visibly hovered cable by about four pixels.
      const distance = distanceToApplicationMapBezier(candidate.geometry, point, radius / 8);
      if (distance <= closestDistance) {
        closest = candidate;
        closestDistance = distance;
      }
    }
    return closest;
  }

  private indexGeometry(edgeId: string): void {
    const edge = this.edgesById.get(edgeId);
    if (!edge) return;
    const geometry = getApplicationMapEdgeGeometry(edge, this.nodesById);
    if (!geometry) return;
    this.geometryById.set(edgeId, geometry);
    for (let levelIndex = 0; levelIndex < this.gridLevels.length; levelIndex += 1) {
      const level = this.gridLevels[levelIndex]!;
      const keys = cellsForBezier(geometry, level.cellSize, MAX_CELLS_PER_EDGE_LEVEL);
      if (!keys) continue;
      this.gridMembershipByEdgeId.set(edgeId, { level: levelIndex, keys });
      for (const key of keys) appendSet(level.cellEdgeIds, key, edgeId);
      return;
    }
    // Only coordinates spanning tens of billions of logical pixels reach this
    // fallback. Normal large maps remain indexed in a bounded grid.
    this.overflowEdgeIds.add(edgeId);
  }

  private removeGeometry(edgeId: string): void {
    this.geometryById.delete(edgeId);
    this.overflowEdgeIds.delete(edgeId);
    const membership = this.gridMembershipByEdgeId.get(edgeId);
    const level = membership ? this.gridLevels[membership.level] : undefined;
    for (const key of membership?.keys ?? []) {
      const bucket = level?.cellEdgeIds.get(key);
      bucket?.delete(edgeId);
      if (bucket?.size === 0) level?.cellEdgeIds.delete(key);
    }
    this.gridMembershipByEdgeId.delete(edgeId);
  }
}

function createGridLevels(baseCellSize: number): SpatialGridLevel[] {
  return Array.from({ length: GRID_LEVEL_COUNT }, (_, index) => ({
    cellSize: baseCellSize * GRID_SCALE ** index,
    cellEdgeIds: new Map(),
  }));
}

function cellsForBezier(
  geometry: ApplicationMapBezierGeometry,
  cellSize: number,
  limit: number,
): string[] | undefined {
  const points = flattenApplicationMapBezier(geometry, cellSize / 6);
  const keys = new Set<string>();
  for (let index = 1; index < points.length; index += 1) {
    const start = points[index - 1]!;
    const end = points[index]!;
    const startCellX = Math.floor(start.x / cellSize);
    const startCellY = Math.floor(start.y / cellSize);
    const endCellX = Math.floor(end.x / cellSize);
    const endCellY = Math.floor(end.y / cellSize);
    const steps = Math.max(Math.abs(endCellX - startCellX), Math.abs(endCellY - startCellY), 1);
    if (keys.size + steps + 1 > limit) return undefined;
    for (let step = 0; step <= steps; step += 1) {
      const ratio = step / steps;
      const cellX = Math.floor((start.x + (end.x - start.x) * ratio) / cellSize);
      const cellY = Math.floor((start.y + (end.y - start.y) * ratio) / cellSize);
      // Include neighbour cells so antialiasing and the expanded hit target do
      // not disappear at exact grid boundaries.
      for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
        for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
          keys.add(cellKey(cellX + offsetX, cellY + offsetY));
          if (keys.size > limit) return undefined;
        }
      }
    }
  }
  return [...keys];
}

function cellKey(x: number, y: number): string {
  return `${x}:${y}`;
}

function appendSet<K, V>(map: Map<K, Set<V>>, key: K, value: V): void {
  const bucket = map.get(key);
  if (bucket) bucket.add(value);
  else map.set(key, new Set([value]));
}
