export interface FlowEdgeArrowPathOptions {
  targetX: number;
  targetY: number;
  targetPosition: unknown;
  length?: number | undefined;
  halfWidth?: number | undefined;
}

function getIncomingVector(targetPosition: unknown): { x: number; y: number } {
  switch (String(targetPosition)) {
    case 'left':
      return { x: 1, y: 0 };
    case 'right':
      return { x: -1, y: 0 };
    case 'bottom':
      return { x: 0, y: -1 };
    case 'top':
    default:
      return { x: 0, y: 1 };
  }
}

export function buildFlowEdgeArrowPath({
  targetX,
  targetY,
  targetPosition,
  length = 10,
  halfWidth = 4.5,
}: FlowEdgeArrowPathOptions): string {
  const vector = getIncomingVector(targetPosition);
  const baseX = targetX - vector.x * length;
  const baseY = targetY - vector.y * length;
  const normalX = -vector.y;
  const normalY = vector.x;
  return [
    `M ${targetX},${targetY}`,
    `L ${baseX + normalX * halfWidth},${baseY + normalY * halfWidth}`,
    `L ${baseX - normalX * halfWidth},${baseY - normalY * halfWidth}`,
    'Z',
  ].join(' ');
}
