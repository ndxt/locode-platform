import React from 'react';
import { BaseEdge, getSmoothStepPath, EdgeLabelRenderer, type EdgeProps } from '@xyflow/react';
import type { RelationEdge as RelationEdgeType } from '../types';

interface RelationEdgeProps extends EdgeProps<RelationEdgeType> {
  onDeleteEdge?: (edgeId: string) => void;
}

export function RelationEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style,
  data,
  selected,
  onDeleteEdge,
}: RelationEdgeProps) {

  // Use a minimal border radius for that crisp database diagram look
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 4,
  });

  // Decide if it's 1:N or 1:1 based on data
  const isOneToMany = data?.relationType === '1:N' || data?.relationType === 'N:1';
  // A standard DB marker color
  const strokeColor = selected ? 'var(--color-primary)' : '#6bb3a1';

  return (
    <>
      <svg style={{ position: 'absolute', top: 0, left: 0, width: 0, height: 0 }}>
        <defs>
          {/* 1 side marker (parallel lines) */}
          <marker id={`marker-one-${id}`} viewBox="0 0 20 20" refX="10" refY="10" markerWidth="10" markerHeight="10" orient="auto">
            <path d="M 10 2 L 10 18 M 16 2 L 16 18" fill="none" stroke={strokeColor} strokeWidth="2" />
          </marker>
          {/* N side marker (Crow's foot) */}
          <marker id={`marker-many-${id}`} viewBox="0 0 20 20" refX="2" refY="10" markerWidth="10" markerHeight="10" orient="auto">
            <path d="M 10 10 L 0 2 M 10 10 L 0 10 M 10 10 L 0 18 M 14 2 L 14 18" fill="none" stroke={strokeColor} strokeWidth="1.5" />
          </marker>
        </defs>
      </svg>
      <BaseEdge
        id={id}
        path={edgePath}
        markerStart={`url(#marker-one-${id})`}
        markerEnd={isOneToMany ? `url(#marker-many-${id})` : `url(#marker-one-${id})`}
        style={{
          ...style,
          stroke: strokeColor,
          strokeWidth: selected ? 2 : 1.5,
          transition: 'stroke 0.2s, stroke-width 0.2s',
        }}
      />
      <EdgeLabelRenderer>
        <div
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            pointerEvents: 'all',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '4px',
          }}
        >
          {/* Always-visible relation type label */}
          <span
            style={{
              background: 'var(--color-surface, #1e1e1e)',
              border: `1px solid ${strokeColor}`,
              color: strokeColor,
              padding: '1px 6px',
              borderRadius: '3px',
              fontSize: '10px',
              fontWeight: 600,
              fontFamily: 'var(--font-stack-mono, monospace)',
              userSelect: 'none',
              lineHeight: '16px',
            }}
          >
            {data?.relationType || '1:N'}
          </span>

          {/* Delete button only when selected */}
          {selected && (
            <button
              onClick={() => onDeleteEdge?.(id)}
              style={{
                width: 18,
                height: 18,
                background: '#f5222d',
                color: 'white',
                border: 'none',
                borderRadius: '50%',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 9,
                fontWeight: 'bold',
                boxShadow: '0 2px 4px rgba(0,0,0,0.3)',
              }}
            >
              ✕
            </button>
          )}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
