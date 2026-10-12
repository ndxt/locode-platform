import { useCurrentLocale } from '@shenbi/i18n';
import {
  buildRoundedPolylinePath,
  getPolylineLabelPosition,
  FLOW_EDGE_CORNER_RADIUS,
} from '../flow-edge-path';
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, useNodesData } from '@xyflow/react';
import { buildFlowEdgeArrowPath } from '../flow-edge-arrow';
import type { FlowCanvasNode, InstanceEdgeProps } from '../types';

export function InstanceEdge({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style,
  selected,
  label,
  data,
}: InstanceEdgeProps) {
  const locale = useCurrentLocale();
  const endpointNodes = useNodesData<FlowCanvasNode>([source, target]);
  const [smoothPath, smoothLabelX, smoothLabelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: FLOW_EDGE_CORNER_RADIUS,
  });

  const points = data?.layout?.points ?? data?.waypoints;
  const edgePath = points?.length ? buildRoundedPolylinePath(points) : smoothPath;
  const labelPoint = data?.layout?.labelPoint ?? data?.labelPoint;
  const [labelX, labelY] = labelPoint
    ? [labelPoint.x, labelPoint.y]
    : points?.length
      ? getPolylineLabelPosition(points)
      : [smoothLabelX, smoothLabelY];
  const hasLabel = typeof label === 'string' && label.trim();
  const executed = data?.instance?.state === 'executed';
  const repeated =
    executed &&
    endpointNodes.length === 2 &&
    endpointNodes.every((node) => (node.data.instance?.count ?? 0) > 1);
  const edgeStroke = repeated
    ? '#f97316'
    : selected
      ? 'var(--color-primary, #2563eb)'
      : executed
        ? '#2563eb'
        : '#cbd5e1';
  const edgeArrowPath = buildFlowEdgeArrowPath({
    targetX,
    targetY,
    targetPosition,
    length: 9,
    halfWidth: 4,
  });

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        className={`flow-edge__path${executed ? ' flow-edge__path--executed' : ''}${repeated ? ' flow-edge__path--repeated' : ''}`}
        style={{
          ...style,
          stroke: edgeStroke,
          strokeWidth: selected || executed ? 2 : 1.5,
          transition: 'stroke 0.2s, stroke-width 0.2s',
        }}
      />
      <path
        className={`flow-edge__arrow${executed ? ' flow-edge__arrow--executed' : ''}`}
        d={edgeArrowPath}
        fill={edgeStroke}
        stroke={edgeStroke}
        strokeWidth={1}
        pointerEvents="none"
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
            <div
              className={`flow-edge__label${executed || selected ? '' : ' flow-edge__label--pending'}`}
            >
              {label}
            </div>
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
