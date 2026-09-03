import React from 'react';
import { BaseEdge, type Edge, type EdgeProps } from '@xyflow/react';
import type {
  ApplicationMapPresentation,
  ApplicationMapRelation,
  ApplicationMapSyncStatus,
} from '@shenbi/application-map';
import {
  applicationMapBezierPath,
  getApplicationMapBezierGeometryFromPoints,
} from './edge-geometry';

export interface ApplicationMapFlowEdgeData extends Record<string, unknown> {
  relation: ApplicationMapRelation;
  syncStatus: ApplicationMapSyncStatus;
  presentation?: ApplicationMapPresentation | undefined;
}

export type ApplicationMapFlowEdge = Edge<ApplicationMapFlowEdgeData, 'applicationMap'>;

export function ApplicationMapEdgeLabelsProvider({
  children,
}: {
  children: React.ReactNode;
  visible: boolean;
}) {
  return <>{children}</>;
}

function ApplicationMapEdgeComponent({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  style,
}: EdgeProps<ApplicationMapFlowEdge>) {
  const geometry = getApplicationMapBezierGeometryFromPoints(
    { x: sourceX, y: sourceY },
    { x: targetX, y: targetY },
  );
  const path = applicationMapBezierPath(geometry);

  return (
    <BaseEdge
      id={id}
      path={path}
      interactionWidth={24}
      className="application-map-edge__path application-map-edge__path--interaction-only"
      style={{ ...style, stroke: 'transparent', strokeWidth: 1 }}
    />
  );
}

export const ApplicationMapEdge = React.memo(ApplicationMapEdgeComponent);
