import type { FlowEdgeWaypoint } from './types';

export const FLOW_EDGE_CORNER_RADIUS = 12;

export function dedupeEdgePoints(points: FlowEdgeWaypoint[]): FlowEdgeWaypoint[] {
  return points.filter((point, index) => {
    const previous = points[index - 1];
    return !previous || previous.x !== point.x || previous.y !== point.y;
  });
}

export function buildRoundedPolylinePath(points: FlowEdgeWaypoint[]): string {
  const pathPoints = dedupeEdgePoints(points);
  const firstPoint = pathPoints[0];
  if (!firstPoint) {
    return '';
  }
  const commands = [`M ${firstPoint.x},${firstPoint.y}`];
  for (let index = 1; index < pathPoints.length; index += 1) {
    const previous = pathPoints[index - 1]!;
    const point = pathPoints[index]!;
    const next = pathPoints[index + 1];
    if (!next) {
      commands.push(`L ${point.x},${point.y}`);
      continue;
    }
    const incoming = { x: point.x - previous.x, y: point.y - previous.y };
    const outgoing = { x: next.x - point.x, y: next.y - point.y };
    if (incoming.x * outgoing.y === incoming.y * outgoing.x) {
      commands.push(`L ${point.x},${point.y}`);
      continue;
    }
    const incomingLength = Math.hypot(incoming.x, incoming.y);
    const outgoingLength = Math.hypot(outgoing.x, outgoing.y);
    // Keep neighbouring bends from overlapping without changing the saved route points.
    const radius = Math.min(FLOW_EDGE_CORNER_RADIUS, incomingLength / 2, outgoingLength / 2);
    const entry = {
      x: point.x - (incoming.x / incomingLength) * radius,
      y: point.y - (incoming.y / incomingLength) * radius,
    };
    const exit = {
      x: point.x + (outgoing.x / outgoingLength) * radius,
      y: point.y + (outgoing.y / outgoingLength) * radius,
    };
    commands.push(`L ${entry.x},${entry.y}`, `Q ${point.x},${point.y} ${exit.x},${exit.y}`);
  }
  return commands.join(' ');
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
