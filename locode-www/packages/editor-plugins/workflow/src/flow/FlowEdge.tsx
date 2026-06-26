import React from 'react';
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath } from '@xyflow/react';
import { useFlowCanvasCallbacks } from './FlowCanvasContext';
import { buildFlowEdgeArrowPath } from '../flow-edge-arrow';
import type { FlowEdgeProps, FlowEdgeWaypoint } from '../types';

function dedupeEdgePoints(points: FlowEdgeWaypoint[]): FlowEdgeWaypoint[] {
  return points.filter((point, index) => {
    const previous = points[index - 1];
    return !previous || previous.x !== point.x || previous.y !== point.y;
  });
}

function buildPolylinePath(points: FlowEdgeWaypoint[]): string {
  const [firstPoint, ...restPoints] = dedupeEdgePoints(points);
  if (!firstPoint) {
    return '';
  }
  return [
    `M ${firstPoint.x},${firstPoint.y}`,
    ...restPoints.map((point) => `L ${point.x},${point.y}`),
  ].join(' ');
}

function getPolylineLabelPosition(points: FlowEdgeWaypoint[]): [number, number] {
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

export function FlowEdge({
  id,
  source,
  sourceX,
  sourceY,
  target,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style,
  selected,
  label,
  data,
}: FlowEdgeProps) {
  const { onAddNodeFromEdge, onSelectEdge } = useFlowCanvasCallbacks();
  const routePoints = data?.waypoints?.length
    ? dedupeEdgePoints([{ x: sourceX, y: sourceY }, ...data.waypoints, { x: targetX, y: targetY }])
    : undefined;
  const [smoothEdgePath, smoothLabelX, smoothLabelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 12,
  });
  const edgePath = routePoints ? buildPolylinePath(routePoints) : smoothEdgePath;
  const [labelX, labelY] = data?.labelPoint
    ? [data.labelPoint.x, data.labelPoint.y]
    : routePoints
      ? getPolylineLabelPosition(routePoints)
      : [smoothLabelX, smoothLabelY];

  const hasLabel = typeof label === 'string' && label.trim();
  const isConnectedToSelection = data?.selectionState === 'connected';
  const edgeStroke = selected
    ? 'var(--color-primary, #2563eb)'
    : isConnectedToSelection
      ? 'var(--color-primary, #2563eb)'
    : 'var(--color-text-secondary, #64748b)';
  const edgeStrokeWidth = selected ? 3 : isConnectedToSelection ? 2.75 : 2.25;
  const edgeArrowPath = buildFlowEdgeArrowPath({ targetX, targetY, targetPosition });

  const handleLabelClick = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    onSelectEdge?.(id);
  };

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        className={[
          'flow-edge__path',
          isConnectedToSelection ? 'flow-edge__path--connected' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        style={{
          ...style,
          stroke: edgeStroke,
          strokeWidth: edgeStrokeWidth,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          strokeOpacity: 1,
          transition: 'stroke 0.2s, stroke-width 0.2s',
        }}
      />
      {edgeArrowPath ? (
        <path
          className={[
            'flow-edge__arrow',
            isConnectedToSelection ? 'flow-edge__arrow--connected' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          d={edgeArrowPath}
          fill={edgeStroke}
          stroke={edgeStroke}
          strokeWidth={1}
          pointerEvents="none"
        />
      ) : null}
      {(hasLabel || (onAddNodeFromEdge && source && target)) && (
        <EdgeLabelRenderer>
          <div
            className="flow-edge__label-container nodrag nopan"
            style={{
              left: `${labelX}px`,
              top: `${labelY}px`,
              transform: 'translate(-50%, -50%)',
              pointerEvents: 'auto',
            }}
          >
            {hasLabel && (
              <div
                className="flow-edge__label"
                style={{ cursor: 'pointer' }}
                onClick={handleLabelClick}
              >
                {label}
              </div>
            )}
            {onAddNodeFromEdge && source && target ? (
              <button
                type="button"
                className="flow-edge__add-button"
                aria-label="在线路中插入节点"
                onMouseDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                }}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onAddNodeFromEdge({
                    edgeId: id,
                    sourceNodeId: source,
                    targetNodeId: target,
                    position: {
                      x: event.clientX,
                      y: event.clientY,
                    },
                  });
                }}
              >
                <span className="flow-edge__add-plus" aria-hidden="true">
                  +
                </span>
              </button>
            ) : null}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
