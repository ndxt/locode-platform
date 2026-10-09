import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import {
  dedupeEdgePoints,
  buildRoundedPolylinePath,
  getPolylineLabelPosition,
  FLOW_EDGE_CORNER_RADIUS,
} from '../flow-edge-path';
import { moveFlowEdgeSegment } from '../flow-edge-layout';
import React, { useEffect, useRef, useState } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  useReactFlow,
  Position,
} from '@xyflow/react';
import { useFlowCanvasCallbacks } from './FlowCanvasContext';
import { buildFlowEdgeArrowPath } from '../flow-edge-arrow';
import type { FlowEdgeProps, FlowEdgeWaypoint } from '../types';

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
  const locale = useCurrentLocale();
  const { onAddNodeFromEdge, onSelectEdge, onEdgeRouteChange } = useFlowCanvasCallbacks();
  const { screenToFlowPosition } = useReactFlow();
  const [preview, setPreview] = useState<FlowEdgeWaypoint[] | null>(null);
  const cleanupDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => cleanupDrag.current?.(), []);
  useEffect(() => {
    cleanupDrag.current?.();
    setPreview(null);
  }, [data?.layout]);
  const storedPoints = data?.layout?.points ?? data?.waypoints;
  const horizontal = sourcePosition === Position.Left || sourcePosition === Position.Right;
  const fallbackPoints = horizontal
    ? [
        { x: sourceX, y: sourceY },
        { x: (sourceX + targetX) / 2, y: sourceY },
        { x: (sourceX + targetX) / 2, y: targetY },
        { x: targetX, y: targetY },
      ]
    : [
        { x: sourceX, y: sourceY },
        { x: sourceX, y: (sourceY + targetY) / 2 },
        { x: targetX, y: (sourceY + targetY) / 2 },
        { x: targetX, y: targetY },
      ];
  const editablePoints = storedPoints?.length ? storedPoints : dedupeEdgePoints(fallbackPoints);
  const routePoints =
    preview ?? (storedPoints?.length ? dedupeEdgePoints(storedPoints) : undefined);
  const [smoothEdgePath, smoothLabelX, smoothLabelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: FLOW_EDGE_CORNER_RADIUS,
  });
  const edgePath = routePoints ? buildRoundedPolylinePath(routePoints) : smoothEdgePath;
  const [labelX, labelY] =
    !preview && data?.labelPoint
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

  const startSegmentDrag = (event: React.PointerEvent, index: number) => {
    if (!onEdgeRouteChange) return;
    event.preventDefault();
    event.stopPropagation();
    cleanupDrag.current?.();
    const initial = editablePoints.map((point) => ({ ...point }));
    let latest = initial;
    const segmentHorizontal = initial[index]!.y === initial[index + 1]!.y;
    const move = (pointer: PointerEvent) => {
      if (pointer.pointerId !== event.pointerId) return;
      const point = screenToFlowPosition({ x: pointer.clientX, y: pointer.clientY });
      latest = moveFlowEdgeSegment(initial, index, segmentHorizontal ? point.y : point.x);
      setPreview(latest);
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', keydown);
      cleanupDrag.current = null;
    };
    const cancel = () => {
      cleanup();
      setPreview(null);
    };
    const finish = (pointer: PointerEvent) => {
      if (pointer.pointerId !== event.pointerId) return;
      move(pointer);
      cleanup();
      setPreview(null);
      onEdgeRouteChange(id, latest);
    };
    const keydown = (key: KeyboardEvent) => {
      if (key.key === 'Escape') {
        key.preventDefault();
        key.stopPropagation();
        cancel();
      }
    };
    cleanupDrag.current = cleanup;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', keydown);
  };

  return (
    <>
      {selected && onEdgeRouteChange ? (
        <EdgeLabelRenderer>
          {editablePoints.slice(1).map((point, index) => {
            const previous = editablePoints[index]!;
            if (Math.hypot(point.x - previous.x, point.y - previous.y) < 24) return null;
            return (
              <button
                key={index}
                type="button"
                className={`flow-edge__segment-handle nodrag nopan${point.x === previous.x ? ' flow-edge__segment-handle--vertical' : ''}`}
                aria-label={workflowText(
                  'flowEdge.FlowEdge.aria-label.dragToAdjustThePolylineEscToCancel',
                )}
                title={workflowText('flowEdge.FlowEdge.title.dragToAdjustThePolylineEscToCancel')}
                style={{ left: (point.x + previous.x) / 2, top: (point.y + previous.y) / 2 }}
                onPointerDown={(event) => startSegmentDrag(event, index)}
              />
            );
          })}
        </EdgeLabelRenderer>
      ) : null}
      <BaseEdge
        id={id}
        path={edgePath}
        className={['flow-edge__path', isConnectedToSelection ? 'flow-edge__path--connected' : '']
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
            className={`flow-edge__label-container nodrag nopan${selected ? ' flow-edge__label-container--selected' : ''}`}
            style={{
              left: `${labelX}px`,
              top: `${labelY}px`,
              transform: 'translate(-50%, -50%)',
              pointerEvents: 'auto',
            }}
          >
            {selected && onEdgeRouteChange ? (
              <button
                className="flow-edge__reset-route"
                type="button"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onEdgeRouteChange(id, null);
                }}
              >
                {workflowText('flowEdge.FlowEdge.restoreAutomaticRouting')}
              </button>
            ) : null}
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
                aria-label={workflowText('flowEdge.FlowEdge.aria-label.insertNodeIntoEdge')}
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
