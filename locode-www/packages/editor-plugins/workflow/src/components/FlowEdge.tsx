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
  label,
  data,
}: FlowEdgeProps) {
  const { onAddNodeFromEdge, onSelectEdge } = useFlowCanvasCallbacks();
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
        {...(markerEnd ? { markerEnd } : {})}
        style={{
          ...style,
          stroke: selected
            ? 'var(--color-primary, #2563eb)'
            : executed
              ? '#111827'
              : 'var(--color-text-muted, #94a3b8)',
          strokeWidth: selected || executed ? 2 : 1.5,
          transition: 'stroke 0.2s, stroke-width 0.2s',
        }}
      />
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
