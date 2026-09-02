import type { ConnectionLineComponentProps } from '@xyflow/react';
import { Position } from '@xyflow/react';
import type { ApplicationMapPoint } from '@shenbi/application-map';
import {
  applicationMapBezierPath,
  getApplicationMapBezierGeometryFromPoints,
} from './edge-geometry';

/**
 * React Flow reports the fixed endpoint first. When reconnecting an edge's
 * source, that endpoint is the target handle on the left of the target node.
 * Reversing the two points in that case keeps the preview's semantic
 * source-to-target geometry identical to the committed cable.
 */
export function getApplicationMapConnectionLineGeometry(
  from: ApplicationMapPoint,
  to: ApplicationMapPoint,
  fromPosition: Position,
) {
  return fromPosition === Position.Left
    ? getApplicationMapBezierGeometryFromPoints(to, from)
    : getApplicationMapBezierGeometryFromPoints(from, to);
}

export function ApplicationMapConnectionLine({
  fromX,
  fromY,
  toX,
  toY,
  fromPosition,
  connectionLineStyle,
  connectionStatus,
}: ConnectionLineComponentProps) {
  const geometry = getApplicationMapConnectionLineGeometry(
    { x: fromX, y: fromY },
    { x: toX, y: toY },
    fromPosition,
  );
  return (
    <path
      className={`react-flow__connection-path application-map-connection-line application-map-connection-line--${connectionStatus ?? 'pending'}`}
      d={applicationMapBezierPath(geometry)}
      fill="none"
      style={connectionLineStyle}
    />
  );
}
