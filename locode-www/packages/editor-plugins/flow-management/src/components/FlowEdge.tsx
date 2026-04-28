import React from 'react';
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, type EdgeProps } from '@xyflow/react';
import type { FlowCanvasEdge } from '../types';
import { useFlowCanvasCallbacks } from './FlowCanvasContext';

export type FlowEdgeProps = EdgeProps<FlowCanvasEdge>;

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
  markerEnd,
  selected,
}: FlowEdgeProps) {
  const { onAddNodeFromEdge } = useFlowCanvasCallbacks();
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
        style={{
          ...style,
          stroke: selected ? 'var(--color-primary, #2563eb)' : 'var(--color-text-muted, #94a3b8)',
          strokeWidth: selected ? 2 : 1.5,
          transition: 'stroke 0.2s, stroke-width 0.2s',
        }}
      />
      {onAddNodeFromEdge && source && target ? (
        <EdgeLabelRenderer>
          <button
            type="button"
            className="flow-edge__add-button nodrag nopan"
            style={{
              left: `${labelX}px`,
              top: `${labelY}px`,
            }}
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
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
}
