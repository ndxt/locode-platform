import React from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  Position,
  getSmoothStepPath,
  type EdgeProps,
} from '@xyflow/react';
import type { RelationEdge as RelationEdgeType, RelationType } from '../types';

interface RelationEdgeProps extends EdgeProps<RelationEdgeType> {
  onDeleteEdge?: (edgeId: string) => void;
}

type RelationEndpointKind = 'one' | 'many';

interface RelationMarkers {
  start: RelationEndpointKind;
  end: RelationEndpointKind;
}

interface RelationLabels {
  source: '1' | 'N';
  target: '1' | 'N';
}

const EDGE_LABEL_OFFSET = 24;
const EDGE_LABEL_CROSS_OFFSET = 12;
export const RELATION_EDGE_MOTION_PATH_LENGTH = 1;
export const RELATION_EDGE_RUNNER_DASH_ARRAY = '0.06 0.94';

export function resolveRelationMarkers(relationType: RelationType): RelationMarkers {
  switch (relationType) {
    case '1:1':
      return { start: 'one', end: 'one' };
    case '1:N':
      return { start: 'one', end: 'many' };
    case 'N:1':
      return { start: 'many', end: 'one' };
    case 'N:N':
      return { start: 'many', end: 'many' };
    default:
      return { start: 'one', end: 'many' };
  }
}

export function getRelationEndpointLabels(relationType: RelationType): RelationLabels {
  const markers = resolveRelationMarkers(relationType);
  return {
    source: markers.start === 'many' ? 'N' : '1',
    target: markers.end === 'many' ? 'N' : '1',
  };
}

export function isRelationEdgeEmphasized(
  selected?: boolean,
  data?: RelationEdgeType['data'] & { isEmphasized?: boolean },
) {
  return Boolean(selected || data?.isEmphasized);
}

function getEndpointLabelPosition(
  x: number,
  y: number,
  position: Position,
): { x: number; y: number } {
  switch (position) {
    case Position.Left:
      return { x: x - EDGE_LABEL_OFFSET, y: y - EDGE_LABEL_CROSS_OFFSET };
    case Position.Right:
      return { x: x + EDGE_LABEL_OFFSET, y: y - EDGE_LABEL_CROSS_OFFSET };
    case Position.Top:
      return { x: x + EDGE_LABEL_CROSS_OFFSET, y: y - EDGE_LABEL_OFFSET };
    case Position.Bottom:
      return { x: x + EDGE_LABEL_CROSS_OFFSET, y: y + EDGE_LABEL_OFFSET };
    default:
      return { x, y };
  }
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
          <path
            d="M 10 3 L 10 17 M 14 3 L 14 17"
            fill="none"
            stroke={strokeColor}
            strokeWidth="1.35"
          />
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
  const markers = resolveRelationMarkers(relationType);
  const labels = getRelationEndpointLabels(relationType);
  const sourceLabelPosition = getEndpointLabelPosition(sourceX, sourceY, sourcePosition);
  const targetLabelPosition = getEndpointLabelPosition(targetX, targetY, targetPosition);
  const computedStyle = getComputedStyle(document.documentElement);
  const defaultStroke = computedStyle.getPropertyValue('--er-edge-color').trim() || '#5f8fbe';
  const selectedStroke =
    computedStyle.getPropertyValue('--er-edge-color-selected').trim() || '#79b8ff';
  const emphasized = isRelationEdgeEmphasized(selected, data);
  const dimmed = Boolean(data?.isDimmed);
  const strokeColor = selected || emphasized ? selectedStroke : defaultStroke;
  const strokeWidth = selected || emphasized ? 1.85 : 1.15;
  const opacity = emphasized ? 0.98 : dimmed ? 0.26 : selected ? 0.98 : 0.88;

  return (
    <>
      {createMarkers(id, strokeColor)}
      <BaseEdge
        id={id}
        path={edgePath}
        interactionWidth={28}
        markerStart={`url(#marker-${markers.start}-${id})`}
        markerEnd={`url(#marker-${markers.end}-${id})`}
        style={{
          ...style,
          stroke: strokeColor,
          strokeWidth,
          opacity,
          strokeDasharray: data?.isCrossDatabase ? '6 4' : undefined,
          transition: 'stroke 0.18s ease, stroke-width 0.18s ease, opacity 0.18s ease',
        }}
      />
      {emphasized ? (
        <>
          <path
            d={edgePath}
            className="er-relation-edge__track"
            fill="none"
            stroke={strokeColor}
            strokeWidth={4.8}
            opacity={0.18}
          />
          <path
            d={edgePath}
            className="er-relation-edge__runner"
            fill="none"
            stroke={strokeColor}
            strokeWidth={3.1}
            pathLength={RELATION_EDGE_MOTION_PATH_LENGTH}
            strokeDasharray={RELATION_EDGE_RUNNER_DASH_ARRAY}
            opacity={0.96}
            markerStart={`url(#marker-${markers.start}-${id})`}
            markerEnd={`url(#marker-${markers.end}-${id})`}
          />
        </>
      ) : null}
      <EdgeLabelRenderer>
        <div
          className={[
            'er-relation-edge__label',
            selected || emphasized ? 'er-relation-edge__label--selected' : '',
            dimmed ? 'er-relation-edge__label--dimmed' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          style={{
            transform: `translate(-50%, -50%) translate(${sourceLabelPosition.x}px, ${sourceLabelPosition.y}px)`,
          }}
        >
          {labels.source}
        </div>
        <div
          className={[
            'er-relation-edge__label',
            selected || emphasized ? 'er-relation-edge__label--selected' : '',
            dimmed ? 'er-relation-edge__label--dimmed' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          style={{
            transform: `translate(-50%, -50%) translate(${targetLabelPosition.x}px, ${targetLabelPosition.y}px)`,
          }}
        >
          {labels.target}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
