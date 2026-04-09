import React from 'react';
import { BaseEdge, getSmoothStepPath, type EdgeProps } from '@xyflow/react';
import type { RelationEdge as RelationEdgeType } from '../types';

interface RelationEdgeProps extends EdgeProps<RelationEdgeType> {
  onDeleteEdge?: (edgeId: string) => void;
}

function createMarkers(id: string, strokeColor: string) {
  return (
    <svg style={{ position: 'absolute', top: 0, left: 0, width: 0, height: 0 }}>
      <defs>
        <marker
          id={`marker-one-${id}`}
          viewBox="0 0 20 20"
          refX="14"
          refY="10"
          markerWidth="10"
          markerHeight="10"
          orient="auto"
        >
          <path d="M 10 3 L 10 17 M 14 3 L 14 17" fill="none" stroke={strokeColor} strokeWidth="1.35" />
        </marker>
        <marker
          id={`marker-many-${id}`}
          viewBox="0 0 20 20"
          refX="4"
          refY="10"
          markerWidth="12"
          markerHeight="12"
          orient="auto"
        >
          <path
            d="M 15 10 L 4 2 M 15 10 L 4 10 M 15 10 L 4 18"
            fill="none"
            stroke={strokeColor}
            strokeWidth="1.25"
            strokeLinecap="round"
          />
        </marker>
      </defs>
    </svg>
  );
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
}: RelationEdgeProps) {
  const [edgePath] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 2,
  });

  const relationType = data?.relationType ?? '1:N';
  const isOneToMany = relationType === '1:N' || relationType === 'N:1';
  const computedStyle = getComputedStyle(document.documentElement);
  const defaultStroke = computedStyle.getPropertyValue('--er-edge-color').trim() || '#5f8fbe';
  const selectedStroke = computedStyle.getPropertyValue('--er-edge-color-selected').trim() || '#79b8ff';
  const strokeColor = selected ? selectedStroke : defaultStroke;

  return (
    <>
      {createMarkers(id, strokeColor)}
      <BaseEdge
        id={id}
        path={edgePath}
        markerStart={`url(#marker-one-${id})`}
        markerEnd={isOneToMany ? `url(#marker-many-${id})` : `url(#marker-one-${id})`}
        style={{
          ...style,
          stroke: strokeColor,
          strokeWidth: selected ? 1.8 : 1.15,
          opacity: selected ? 0.96 : 0.88,
          transition: 'stroke 0.18s ease, stroke-width 0.18s ease, opacity 0.18s ease',
        }}
      />
    </>
  );
}
