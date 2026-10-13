import { useCurrentLocale } from '@shenbi/i18n';
import { gatewayText } from '../i18n';
// ---------------------------------------------------------------------------
// Typed Edge — custom edge with type info
// ---------------------------------------------------------------------------

import React from 'react';
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, type EdgeProps } from '@xyflow/react';
import type { GatewayEdge } from '../types';
import { useGatewayCanvasCallbacks } from '../components/GatewayCanvasContext';

export interface TypedEdgeAddNodePayload {
  edgeId: string;
  sourceNodeId: string;
  sourceHandle: string | null;
  targetNodeId: string;
  targetHandle: string | null;
  position: { x: number; y: number };
}

export type TypedEdgeProps = EdgeProps<GatewayEdge>;

export function TypedEdge({
  id,
  source,
  sourceHandleId,
  sourceX,
  sourceY,
  target,
  targetHandleId,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  style,
  markerEnd,
  selected,
}: TypedEdgeProps) {
  useCurrentLocale();
  const { onAddNodeFromEdge } = useGatewayCanvasCallbacks();
  const displayClassName = data?.displayClassName;
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 12,
  });

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        {...(markerEnd ? { markerEnd } : {})}
        {...(displayClassName ? { className: displayClassName } : {})}
        style={{
          ...style,
          stroke: selected
            ? 'var(--color-primary, #2563eb)'
            : 'var(--color-text-secondary, #64748b)',
          strokeWidth: selected ? 3 : 2.25,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          strokeOpacity: 1,
          transition: 'stroke 0.2s, stroke-width 0.2s',
        }}
      />
      {onAddNodeFromEdge && source && target ? (
        <EdgeLabelRenderer>
          <button
            type="button"
            className="gateway-edge__add-button nodrag nopan"
            style={{
              left: `${labelX}px`,
              top: `${labelY}px`,
            }}
            aria-label={gatewayText('edge.insert')}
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
                sourceHandle: sourceHandleId ?? null,
                targetNodeId: target,
                targetHandle: targetHandleId ?? null,
                position: {
                  x: event.clientX,
                  y: event.clientY,
                },
              });
            }}
          >
            <span className="gateway-edge__add-plus" aria-hidden="true">
              +
            </span>
          </button>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
}
