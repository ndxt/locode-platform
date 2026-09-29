/** Presentation metadata for standalone workflows. It never changes execution semantics. */
export interface WorkflowLayoutPoint {
  x: number;
  y: number;
}

/** Position provenance and an explicit hard lock for a node, group or stage. */
export interface WorkflowElementLayout {
  version: 1;
  mode: 'auto' | 'manual';
  fixed?: boolean | undefined;
}

/** Missing metadata is intentionally not synthesized: legacy positions remain manual. */
export function normalizeWorkflowElementLayout(value: unknown): WorkflowElementLayout | undefined {
  const item = record(value);
  if (
    !item ||
    item.version !== 1 ||
    typeof item.mode !== 'string' ||
    !['auto', 'manual'].includes(item.mode)
  )
    return undefined;
  return {
    version: 1,
    mode: item.mode as 'auto' | 'manual',
    ...(typeof item.fixed === 'boolean' ? { fixed: item.fixed } : {}),
  };
}

/** Strict input check for generated documents; normalizers separately allow forward-compatible reads. */
export function isWorkflowElementLayout(value: unknown): value is WorkflowElementLayout {
  const item = record(value);
  return Boolean(
    item &&
    normalizeWorkflowElementLayout(item) &&
    Object.keys(item).every((key) => ['version', 'mode', 'fixed'].includes(key)) &&
    (!Object.prototype.hasOwnProperty.call(item, 'fixed') || typeof item.fixed === 'boolean'),
  );
}

export type WorkflowLayoutDirection = 'vertical' | 'horizontal';
export type WorkflowLayoutSide = 'top' | 'right' | 'bottom' | 'left';

export interface WorkflowLayoutPort {
  side: WorkflowLayoutSide;
  offset: number;
  mode: 'auto' | 'manual';
}

/** Points include both endpoint anchors; do not embed IDs that publishing may remap. */
export interface WorkflowEdgeLayout {
  version: 1;
  mode: 'auto' | 'manual';
  points: WorkflowLayoutPoint[];
  sourcePort: WorkflowLayoutPort;
  targetPort: WorkflowLayoutPort;
  labelPoint?: WorkflowLayoutPoint | undefined;
}

export interface WorkflowDocumentLayout {
  version: 1;
  direction: WorkflowLayoutDirection;
  engineVersion: string;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function point(value: unknown): WorkflowLayoutPoint | undefined {
  const item = record(value);
  return item &&
    typeof item.x === 'number' &&
    Number.isFinite(item.x) &&
    typeof item.y === 'number' &&
    Number.isFinite(item.y)
    ? { x: item.x, y: item.y }
    : undefined;
}

export function normalizeWorkflowLayoutPort(value: unknown): WorkflowLayoutPort | undefined {
  const item = record(value);
  if (
    !item ||
    !['top', 'right', 'bottom', 'left'].includes(String(item.side)) ||
    typeof item.offset !== 'number' ||
    !Number.isFinite(item.offset)
  )
    return undefined;
  return {
    side: item.side as WorkflowLayoutSide,
    offset: Math.max(0.08, Math.min(0.92, item.offset)),
    mode: item.mode === 'manual' ? 'manual' : 'auto',
  };
}

/** Malformed/unknown future layouts are ignored, so old files remain readable. */
export function normalizeWorkflowEdgeLayout(value: unknown): WorkflowEdgeLayout | undefined {
  const item = record(value);
  if (
    !item ||
    item.version !== 1 ||
    !Array.isArray(item.points) ||
    item.points.length < 2 ||
    item.points.length > 1024 ||
    !['auto', 'manual'].includes(String(item.mode))
  )
    return undefined;
  const points = item.points.map(point);
  const sourcePort = normalizeWorkflowLayoutPort(item.sourcePort);
  const targetPort = normalizeWorkflowLayoutPort(item.targetPort);
  if (!sourcePort || !targetPort || points.some((entry) => !entry)) return undefined;
  const labelPoint = point(item.labelPoint);
  return {
    version: 1,
    mode: item.mode as 'auto' | 'manual',
    points: points as WorkflowLayoutPoint[],
    sourcePort,
    targetPort,
    ...(labelPoint ? { labelPoint } : {}),
  };
}

export function normalizeWorkflowDocumentLayout(
  value: unknown,
): WorkflowDocumentLayout | undefined {
  const item = record(value);
  if (
    !item ||
    item.version !== 1 ||
    !['vertical', 'horizontal'].includes(String(item.direction)) ||
    typeof item.engineVersion !== 'string'
  )
    return undefined;
  return {
    version: 1,
    direction: item.direction as WorkflowLayoutDirection,
    engineVersion: item.engineVersion,
  };
}
