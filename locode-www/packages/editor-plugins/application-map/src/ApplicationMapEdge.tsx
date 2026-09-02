import React, { createContext, useContext, useState } from 'react';
import { BaseEdge, EdgeLabelRenderer, type Edge, type EdgeProps } from '@xyflow/react';
import type {
  ApplicationMapPresentation,
  ApplicationMapRelation,
  ApplicationMapSyncStatus,
} from '@shenbi/application-map';
import {
  applicationMapBezierPath,
  getApplicationMapBezierGeometryFromPoints,
} from './edge-geometry';
import { APPLICATION_MAP_RELATION_COLORS } from './edge-style';

export interface ApplicationMapFlowEdgeData extends Record<string, unknown> {
  relation: ApplicationMapRelation;
  syncStatus: ApplicationMapSyncStatus;
  presentation?: ApplicationMapPresentation | undefined;
}

export type ApplicationMapFlowEdge = Edge<ApplicationMapFlowEdgeData, 'applicationMap'>;

const ApplicationMapEdgeLabelsContext = createContext(false);

export function ApplicationMapEdgeLabelsProvider({
  children,
  visible,
}: {
  children: React.ReactNode;
  visible: boolean;
}) {
  return (
    <ApplicationMapEdgeLabelsContext.Provider value={visible}>
      {children}
    </ApplicationMapEdgeLabelsContext.Provider>
  );
}

function ApplicationMapEdgeComponent({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  markerEnd,
  label,
  selected,
  data,
  style,
}: EdgeProps<ApplicationMapFlowEdge>) {
  const labelsVisible = useContext(ApplicationMapEdgeLabelsContext);
  const [hovered, setHovered] = useState(false);
  const geometry = getApplicationMapBezierGeometryFromPoints(
    { x: sourceX, y: sourceY },
    { x: targetX, y: targetY },
  );
  const path = applicationMapBezierPath(geometry);
  const showLabel = Boolean(label) && (labelsVisible || selected || hovered);
  const relation = data?.relation ?? 'custom';
  const presentationLabel =
    data?.presentation === 'modal' ? '弹窗' : data?.presentation === 'drawer' ? '抽屉' : undefined;

  return (
    <>
      <g
        className="application-map-edge__cable"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <BaseEdge
          id={id}
          path={path}
          {...(markerEnd ? { markerEnd } : {})}
          interactionWidth={24}
          className="application-map-edge__path"
          style={{ ...style, stroke: APPLICATION_MAP_RELATION_COLORS[relation] }}
        />
      </g>
      {showLabel ? (
        <EdgeLabelRenderer>
          <div
            className="application-map-edge__label nodrag nopan"
            style={{
              transform: `translate(-50%, -50%) translate(${geometry.label.x}px, ${geometry.label.y}px)`,
            }}
          >
            <span>{label}</span>
            {presentationLabel ? (
              <em className={`application-map-edge__presentation is-${data?.presentation}`}>
                {presentationLabel}
              </em>
            ) : null}
          </div>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
}

export const ApplicationMapEdge = React.memo(ApplicationMapEdgeComponent);
