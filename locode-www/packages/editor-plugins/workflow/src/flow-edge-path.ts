import type { FlowEdgeWaypoint } from './types';

export function dedupeEdgePoints(points: FlowEdgeWaypoint[]): FlowEdgeWaypoint[] {
  return points.filter((point, index) => {
    const previous = points[index - 1];
    return !previous || previous.x !== point.x || previous.y !== point.y;
  });
}

export function buildPolylinePath(points: FlowEdgeWaypoint[]): string {
  const [firstPoint, ...restPoints] = dedupeEdgePoints(points);
  if (!firstPoint) {
    return '';
  }
  return [
    `M ${firstPoint.x},${firstPoint.y}`,
    ...restPoints.map((point) => `L ${point.x},${point.y}`),
  ].join(' ');
}

export function getPolylineLabelPosition(points: FlowEdgeWaypoint[]): [number, number] {
  const pathPoints = dedupeEdgePoints(points);
  if (pathPoints.length === 0) {
    return [0, 0];
  }
  if (pathPoints.length === 1) {
    return [pathPoints[0]!.x, pathPoints[0]!.y];
  }
  const segmentLengths = pathPoints.slice(1).map((point, index) => {
    const previous = pathPoints[index]!;
    return Math.abs(point.x - previous.x) + Math.abs(point.y - previous.y);
  });
  const totalLength = segmentLengths.reduce((sum, length) => sum + length, 0);
  let cursor = 0;
  const targetLength = totalLength / 2;
  for (let index = 1; index < pathPoints.length; index += 1) {
    const start = pathPoints[index - 1]!;
    const end = pathPoints[index]!;
    const segmentLength = segmentLengths[index - 1] ?? 0;
    if (cursor + segmentLength >= targetLength && segmentLength > 0) {
      const ratio = (targetLength - cursor) / segmentLength;
      return [start.x + (end.x - start.x) * ratio, start.y + (end.y - start.y) * ratio];
    }
    cursor += segmentLength;
  }
  const lastPoint = pathPoints[pathPoints.length - 1]!;
  return [lastPoint.x, lastPoint.y];
}
