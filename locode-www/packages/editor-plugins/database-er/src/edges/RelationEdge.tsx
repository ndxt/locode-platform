import React from 'react';
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, type EdgeProps } from '@xyflow/react';
import type { RelationEdge as RelationEdgeType } from '../types';

export function RelationEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style,
  markerEnd,
  markerStart,
  selected,
}: EdgeProps<RelationEdgeType>) {
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 8,
  });

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        markerStart={markerStart}
        style={{
          ...style,
          stroke: selected ? 'var(--color-primary)' : '#6bb3a1', /* default green-ish teal from screenshot */
          strokeWidth: selected ? 2 : 1,
          transition: 'stroke 0.2s, stroke-width 0.2s',
        }}
      />
      {/* Potential space for relationship cardinality labels (e.g., 1:N) */}
      {/* 
      <EdgeLabelRenderer>
        <div style={{ position: 'absolute', transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)` }} className="nodrag nopan">
          <span style={{background: 'rgba(0,0,0,0.5)', color: 'white', padding: '2px 4px', fontSize: 10, borderRadius: 2}}>1:N</span>
        </div>
      </EdgeLabelRenderer>
      */}
    </>
  );
}
