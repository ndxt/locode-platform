import type {
  ApplicationMapEdge,
  ApplicationMapNode,
  ApplicationMapPoint,
} from '@shenbi/application-map';

export const APPLICATION_MAP_NODE_WIDTH = 248;
export const APPLICATION_MAP_NODE_HEIGHT = 120;
export const APPLICATION_MAP_SURFACE_CHROME_HEIGHT = 113;
export const APPLICATION_MAP_SURFACE_COLLAPSED_HEIGHT = 126;
export const APPLICATION_MAP_FEATURE_ROW_HEIGHT = 21;
export const APPLICATION_MAP_FEATURES_TOP = 81;
export const APPLICATION_MAP_MENU_ROW_HEIGHT = 21;
export const APPLICATION_MAP_MENU_ITEMS_TOP = 64;
export const APPLICATION_MAP_MENU_CHROME_HEIGHT = 91;

export function getApplicationMapNodeSize(node: ApplicationMapNode): {
  width: number;
  height: number;
} {
  const height =
    node.kind === 'menu'
      ? Math.max(
          APPLICATION_MAP_NODE_HEIGHT,
          APPLICATION_MAP_MENU_CHROME_HEIGHT +
            Math.max(1, node.items.length) * APPLICATION_MAP_MENU_ROW_HEIGHT,
        )
      : node.kind === 'surface'
        ? node.collapsed === true
          ? APPLICATION_MAP_SURFACE_COLLAPSED_HEIGHT
          : Math.max(
              APPLICATION_MAP_SURFACE_COLLAPSED_HEIGHT + APPLICATION_MAP_FEATURE_ROW_HEIGHT,
              APPLICATION_MAP_SURFACE_CHROME_HEIGHT +
                Math.max(1, node.features.length) * APPLICATION_MAP_FEATURE_ROW_HEIGHT,
            )
        : APPLICATION_MAP_NODE_HEIGHT;
  return {
    width: APPLICATION_MAP_NODE_WIDTH,
    height,
  };
}

export function getApplicationMapMenuItemAnchorY(
  node: ApplicationMapNode,
  menuItemId?: string,
): number {
  const size = getApplicationMapNodeSize(node);
  if (node.kind !== 'menu' || !menuItemId) return size.height / 2;
  const index = node.items.findIndex((item) => item.id === menuItemId);
  if (index < 0) return size.height / 2;
  return Math.min(
    size.height - 20,
    APPLICATION_MAP_MENU_ITEMS_TOP +
      index * APPLICATION_MAP_MENU_ROW_HEIGHT +
      APPLICATION_MAP_MENU_ROW_HEIGHT / 2,
  );
}

export function getApplicationMapFeatureAnchorY(
  node: ApplicationMapNode,
  featureId?: string,
): number {
  const size = getApplicationMapNodeSize(node);
  if (node.kind !== 'surface' || node.collapsed === true || !featureId) return size.height / 2;
  const index = node.features.findIndex((feature) => feature.id === featureId);
  if (index < 0) return size.height / 2;
  return Math.min(
    size.height - 20,
    APPLICATION_MAP_FEATURES_TOP +
      index * APPLICATION_MAP_FEATURE_ROW_HEIGHT +
      APPLICATION_MAP_FEATURE_ROW_HEIGHT / 2,
  );
}

export interface ApplicationMapBezierGeometry {
  source: ApplicationMapPoint;
  sourceControl: ApplicationMapPoint;
  targetControl: ApplicationMapPoint;
  target: ApplicationMapPoint;
  label: ApplicationMapPoint;
  bounds: ApplicationMapRect;
}

export interface ApplicationMapRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * Shared cable geometry for the Canvas2D static layer and the small React Flow
 * interaction overlay. Keeping this in one place prevents the cable from
 * jumping when it becomes hovered or reconnectable.
 */
export function getApplicationMapBezierGeometry(
  sourceNode: ApplicationMapNode,
  targetNode: ApplicationMapNode,
  sourceFeatureId?: string,
  sourceMenuItemId?: string,
): ApplicationMapBezierGeometry {
  const sourceSize = getApplicationMapNodeSize(sourceNode);
  const targetSize = getApplicationMapNodeSize(targetNode);
  const source = {
    x: sourceNode.position.x + sourceSize.width,
    y:
      sourceNode.position.y +
      (sourceMenuItemId
        ? getApplicationMapMenuItemAnchorY(sourceNode, sourceMenuItemId)
        : getApplicationMapFeatureAnchorY(sourceNode, sourceFeatureId)),
  };
  const target = {
    x: targetNode.position.x,
    y: targetNode.position.y + targetSize.height / 2,
  };
  return getApplicationMapBezierGeometryFromPoints(source, target);
}

export function getApplicationMapBezierGeometryFromPoints(
  source: ApplicationMapPoint,
  target: ApplicationMapPoint,
): ApplicationMapBezierGeometry {
  const horizontalDistance = target.x - source.x;
  // This follows the visual behaviour of ComfyUI: forward links are relaxed,
  // while backwards links keep enough horizontal room to remain readable.
  const controlOffset =
    horizontalDistance >= 0
      ? Math.max(48, horizontalDistance * 0.5)
      : Math.max(72, 34 * Math.sqrt(Math.abs(horizontalDistance)));
  const sourceControl = { x: source.x + controlOffset, y: source.y };
  const targetControl = { x: target.x - controlOffset, y: target.y };
  const label = evaluateApplicationMapBezier({ source, sourceControl, targetControl, target }, 0.5);
  const bounds = getBezierBounds(source, sourceControl, targetControl, target);
  return { source, sourceControl, targetControl, target, label, bounds };
}

export function getApplicationMapEdgeGeometry(
  edge: Pick<ApplicationMapEdge, 'source' | 'target' | 'sourceFeatureId' | 'sourceMenuItemId'>,
  nodesById: ReadonlyMap<string, ApplicationMapNode>,
): ApplicationMapBezierGeometry | undefined {
  const source = nodesById.get(edge.source);
  const target = nodesById.get(edge.target);
  return source && target
    ? getApplicationMapBezierGeometry(source, target, edge.sourceFeatureId, edge.sourceMenuItemId)
    : undefined;
}

export function evaluateApplicationMapBezier(
  geometry: Pick<
    ApplicationMapBezierGeometry,
    'source' | 'sourceControl' | 'targetControl' | 'target'
  >,
  t: number,
): ApplicationMapPoint {
  const normalized = Math.min(1, Math.max(0, t));
  const inverse = 1 - normalized;
  const a = inverse * inverse * inverse;
  const b = 3 * inverse * inverse * normalized;
  const c = 3 * inverse * normalized * normalized;
  const d = normalized * normalized * normalized;
  return {
    x:
      a * geometry.source.x +
      b * geometry.sourceControl.x +
      c * geometry.targetControl.x +
      d * geometry.target.x,
    y:
      a * geometry.source.y +
      b * geometry.sourceControl.y +
      c * geometry.targetControl.y +
      d * geometry.target.y,
  };
}

export function applicationMapBezierPath(
  geometry: Pick<
    ApplicationMapBezierGeometry,
    'source' | 'sourceControl' | 'targetControl' | 'target'
  >,
): string {
  return `M ${geometry.source.x},${geometry.source.y} C ${geometry.sourceControl.x},${geometry.sourceControl.y} ${geometry.targetControl.x},${geometry.targetControl.y} ${geometry.target.x},${geometry.target.y}`;
}

export function distanceToApplicationMapBezier(
  geometry: ApplicationMapBezierGeometry,
  point: ApplicationMapPoint,
  flatness = 4,
): number {
  let minimum = Number.POSITIVE_INFINITY;
  const points = flattenApplicationMapBezier(geometry, Math.max(0.25, flatness));
  let previous = points[0]!;
  for (let index = 1; index < points.length; index += 1) {
    const current = points[index]!;
    minimum = Math.min(minimum, distanceToSegment(point, previous, current));
    previous = current;
  }
  return minimum;
}

export function flattenApplicationMapBezier(
  geometry: Pick<
    ApplicationMapBezierGeometry,
    'source' | 'sourceControl' | 'targetControl' | 'target'
  >,
  tolerance: number,
): ApplicationMapPoint[] {
  const points: ApplicationMapPoint[] = [geometry.source];
  appendFlattenedBezier(
    geometry.source,
    geometry.sourceControl,
    geometry.targetControl,
    geometry.target,
    Math.max(0.25, tolerance),
    0,
    points,
  );
  return points;
}

export function rectsIntersect(left: ApplicationMapRect, right: ApplicationMapRect): boolean {
  return !(
    left.maxX < right.minX ||
    left.minX > right.maxX ||
    left.maxY < right.minY ||
    left.minY > right.maxY
  );
}

function getBezierBounds(
  source: ApplicationMapPoint,
  sourceControl: ApplicationMapPoint,
  targetControl: ApplicationMapPoint,
  target: ApplicationMapPoint,
): ApplicationMapRect {
  const xs = [source.x, target.x];
  const ys = [source.y, target.y];
  appendExtrema(source.x, sourceControl.x, targetControl.x, target.x, xs);
  appendExtrema(source.y, sourceControl.y, targetControl.y, target.y, ys);
  return {
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
  };
}

function appendExtrema(p0: number, p1: number, p2: number, p3: number, values: number[]) {
  // Derivative of a cubic Bezier is quadratic. Evaluating its roots yields a
  // tight enough bounding box for spatial indexing without sampling the cable.
  const a = -p0 + 3 * p1 - 3 * p2 + p3;
  const b = 2 * (p0 - 2 * p1 + p2);
  const c = p1 - p0;
  if (Math.abs(a) < 1e-9) {
    if (Math.abs(b) < 1e-9) return;
    const root = -c / b;
    if (root > 0 && root < 1) values.push(evaluateScalar(p0, p1, p2, p3, root));
    return;
  }
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return;
  const squareRoot = Math.sqrt(discriminant);
  const first = (-b + squareRoot) / (2 * a);
  const second = (-b - squareRoot) / (2 * a);
  if (first > 0 && first < 1) values.push(evaluateScalar(p0, p1, p2, p3, first));
  if (second > 0 && second < 1) values.push(evaluateScalar(p0, p1, p2, p3, second));
}

function evaluateScalar(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const inverse = 1 - t;
  return (
    inverse * inverse * inverse * p0 +
    3 * inverse * inverse * t * p1 +
    3 * inverse * t * t * p2 +
    t * t * t * p3
  );
}

function distanceToSegment(
  point: ApplicationMapPoint,
  start: ApplicationMapPoint,
  end: ApplicationMapPoint,
): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (dx === 0 && dy === 0) return Math.hypot(point.x - start.x, point.y - start.y);
  const projection = Math.min(
    1,
    Math.max(0, ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy)),
  );
  return Math.hypot(point.x - (start.x + projection * dx), point.y - (start.y + projection * dy));
}

function appendFlattenedBezier(
  p0: ApplicationMapPoint,
  p1: ApplicationMapPoint,
  p2: ApplicationMapPoint,
  p3: ApplicationMapPoint,
  tolerance: number,
  depth: number,
  points: ApplicationMapPoint[],
) {
  if (
    depth >= 12 ||
    Math.max(distanceToLine(p1, p0, p3), distanceToLine(p2, p0, p3)) <= tolerance
  ) {
    points.push(p3);
    return;
  }
  const p01 = midpoint(p0, p1);
  const p12 = midpoint(p1, p2);
  const p23 = midpoint(p2, p3);
  const p012 = midpoint(p01, p12);
  const p123 = midpoint(p12, p23);
  const middle = midpoint(p012, p123);
  appendFlattenedBezier(p0, p01, p012, middle, tolerance, depth + 1, points);
  appendFlattenedBezier(middle, p123, p23, p3, tolerance, depth + 1, points);
}

function midpoint(left: ApplicationMapPoint, right: ApplicationMapPoint): ApplicationMapPoint {
  return { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 };
}

function distanceToLine(
  point: ApplicationMapPoint,
  start: ApplicationMapPoint,
  end: ApplicationMapPoint,
): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return Math.hypot(point.x - start.x, point.y - start.y);
  return Math.abs(dy * point.x - dx * point.y + end.x * start.y - end.y * start.x) / length;
}
