import React from 'react';
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, type EdgeProps } from '@xyflow/react';
import type { FlowCanvasEdge } from '../types';

export type InstanceEdgeProps = EdgeProps<FlowCanvasEdge>;

export function InstanceEdge({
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
  label,
  data,
}: InstanceEdgeProps) {
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 12,
  });

  const hasLabel = typeof label === 'string' && label.trim();
  const executed = data?.instance?.state === 'executed';

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        {...(markerEnd ? { markerEnd } : {})}
        style={{
          ...style,
          stroke: selected
            ? 'var(--color-primary, #2563eb)'
            : executed
              ? '#2563eb'
              : '#cbd5e1',
          strokeWidth: selected || executed ? 2 : 1.5,
          transition: 'stroke 0.2s, stroke-width 0.2s',
        }}
      />
      {hasLabel && (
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
            <div className="flow-edge__label">{label}</div>
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
