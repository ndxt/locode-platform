import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import type {
  ApplicationMapEdge,
  ApplicationMapPoint,
  ApplicationMapRelation,
} from '@shenbi/application-map';
import type { Viewport } from '@xyflow/react';
import {
  distanceToApplicationMapBezier,
  getApplicationMapBezierGeometry,
  rectsIntersect,
  type ApplicationMapRect,
} from './edge-geometry';
import {
  ApplicationMapEdgeSpatialIndex,
  type IndexedApplicationMapEdge,
} from './edge-spatial-index';
import { APPLICATION_MAP_RELATION_COLORS } from './edge-style';

export interface ApplicationMapCanvasEdgesHandle {
  redraw: () => void;
  setViewport: (viewport: Viewport) => void;
  setTransientNodePositions: (
    positions?: ReadonlyMap<string, ApplicationMapPoint> | undefined,
  ) => void;
  hitTestClientPoint: (clientX: number, clientY: number, radius?: number) => string | undefined;
}

interface ApplicationMapCanvasEdgesProps {
  index: ApplicationMapEdgeSpatialIndex;
  hiddenEdgeIds?: ReadonlySet<string> | undefined;
  hiddenNodeIds?: ReadonlySet<string> | undefined;
  labelsVisible: boolean;
  hoveredEdgeId?: string | undefined;
  selectedEdgeId?: string | undefined;
}

const RELATION_LABELS: Record<ApplicationMapRelation, string> = {
  contains: '包含',
  routes: '路由',
  navigates: '跳转',
  opens: '打开',
  custom: '关联',
};

const VIEWPORT_OVERSCAN_PX = 240;
export const APPLICATION_MAP_CANVAS_EDGE_LIMIT = 512;
export const APPLICATION_MAP_TRANSIENT_EDGE_LIMIT = 128;

export const ApplicationMapCanvasEdges = forwardRef<
  ApplicationMapCanvasEdgesHandle,
  ApplicationMapCanvasEdgesProps
>(function ApplicationMapCanvasEdges(
  { index, hiddenEdgeIds, hiddenNodeIds, labelsVisible, hoveredEdgeId, selectedEdgeId },
  forwardedRef,
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewportRef = useRef<Viewport>({ x: 0, y: 0, zoom: 1 });
  const hiddenEdgeIdsRef = useRef(hiddenEdgeIds);
  const hiddenNodeIdsRef = useRef(hiddenNodeIds);
  const labelsVisibleRef = useRef(labelsVisible);
  const hoveredEdgeIdRef = useRef(hoveredEdgeId);
  const selectedEdgeIdRef = useRef(selectedEdgeId);
  const transientNodePositionsRef = useRef<ReadonlyMap<string, ApplicationMapPoint> | undefined>(
    undefined,
  );
  const drawFrameRef = useRef<number | undefined>(undefined);
  hiddenEdgeIdsRef.current = hiddenEdgeIds;
  hiddenNodeIdsRef.current = hiddenNodeIds;
  labelsVisibleRef.current = labelsVisible;
  hoveredEdgeIdRef.current = hoveredEdgeId;
  selectedEdgeIdRef.current = selectedEdgeId;

  const draw = useCallback(() => {
    drawFrameRef.current = undefined;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width || canvas.clientWidth));
    const height = Math.max(1, Math.round(rect.height || canvas.clientHeight));
    const pixelRatio = Math.max(1, window.devicePixelRatio || 1);
    const pixelWidth = Math.round(width * pixelRatio);
    const pixelHeight = Math.round(height * pixelRatio);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    if (typeof CanvasRenderingContext2D === 'undefined') return;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, pixelWidth, pixelHeight);

    const viewport = viewportRef.current;
    const zoom = Math.max(0.01, viewport.zoom);
    const overscan = VIEWPORT_OVERSCAN_PX / zoom;
    const visibleRect = {
      minX: -viewport.x / zoom - overscan,
      minY: -viewport.y / zoom - overscan,
      maxX: (width - viewport.x) / zoom + overscan,
      maxY: (height - viewport.y) / zoom + overscan,
    };
    const visibleEdges = queryApplicationMapCanvasEdges(
      index,
      visibleRect,
      hiddenEdgeIdsRef.current,
      transientNodePositionsRef.current,
      hiddenNodeIdsRef.current,
    );
    context.setTransform(
      pixelRatio * zoom,
      0,
      0,
      pixelRatio * zoom,
      pixelRatio * viewport.x,
      pixelRatio * viewport.y,
    );

    for (const { edge, geometry } of visibleEdges) {
      const interactive =
        edge.id === hoveredEdgeIdRef.current || edge.id === selectedEdgeIdRef.current;
      context.beginPath();
      context.moveTo(geometry.source.x, geometry.source.y);
      context.bezierCurveTo(
        geometry.sourceControl.x,
        geometry.sourceControl.y,
        geometry.targetControl.x,
        geometry.targetControl.y,
        geometry.target.x,
        geometry.target.y,
      );
      context.strokeStyle = APPLICATION_MAP_RELATION_COLORS[edge.relation];
      context.lineWidth = (interactive ? 2.8 : 1.6) / zoom;
      context.setLineDash(
        edge.syncStatus === 'drift' || edge.syncStatus === 'missing' ? [6 / zoom, 4 / zoom] : [],
      );
      context.stroke();
      drawArrow(
        context,
        geometry.targetControl,
        geometry.target,
        APPLICATION_MAP_RELATION_COLORS[edge.relation],
        zoom,
      );

      if (labelsVisibleRef.current || interactive) {
        const targetNode = index.getNode(edge.target);
        const presentation =
          targetNode?.kind === 'surface' && targetNode.surfaceKind !== 'page'
            ? targetNode.surfaceKind
            : edge.presentation;
        drawLabel(
          context,
          geometry.label,
          edge.label || RELATION_LABELS[edge.relation],
          presentation,
          APPLICATION_MAP_RELATION_COLORS[edge.relation],
          zoom,
        );
      }
    }
    context.setLineDash([]);
  }, [index]);

  const scheduleDraw = useCallback(() => {
    if (drawFrameRef.current !== undefined) return;
    drawFrameRef.current = window.requestAnimationFrame(draw);
  }, [draw]);

  useImperativeHandle(
    forwardedRef,
    () => ({
      redraw: scheduleDraw,
      setViewport: (viewport) => {
        viewportRef.current = viewport;
        scheduleDraw();
      },
      setTransientNodePositions: (positions) => {
        transientNodePositionsRef.current = positions;
        scheduleDraw();
      },
      hitTestClientPoint: (clientX, clientY, radius = 12) => {
        const canvas = canvasRef.current;
        if (!canvas) return undefined;
        const rect = canvas.getBoundingClientRect();
        const viewport = viewportRef.current;
        const zoom = Math.max(0.01, viewport.zoom);
        const point: ApplicationMapPoint = {
          x: (clientX - rect.left - viewport.x) / zoom,
          y: (clientY - rect.top - viewport.y) / zoom,
        };
        const logicalRadius = radius / zoom;
        const transientPositions = transientNodePositionsRef.current;
        if (!transientPositions || transientPositions.size === 0) {
          const hit = index.hitTest(point, logicalRadius, hiddenNodeIdsRef.current);
          return hit && !hiddenEdgeIdsRef.current?.has(hit.edge.id) ? hit.edge.id : undefined;
        }
        const candidates = queryApplicationMapCanvasEdges(
          index,
          {
            minX: point.x - logicalRadius,
            minY: point.y - logicalRadius,
            maxX: point.x + logicalRadius,
            maxY: point.y + logicalRadius,
          },
          hiddenEdgeIdsRef.current,
          transientPositions,
          hiddenNodeIdsRef.current,
        );
        let closestId: string | undefined;
        let closestDistance = logicalRadius;
        for (const candidate of candidates) {
          const distance = distanceToApplicationMapBezier(
            candidate.geometry,
            point,
            logicalRadius / 8,
          );
          if (distance <= closestDistance) {
            closestId = candidate.edge.id;
            closestDistance = distance;
          }
        }
        return closestId;
      },
    }),
    [index, scheduleDraw],
  );

  useEffect(() => {
    scheduleDraw();
  }, [hiddenEdgeIds, hiddenNodeIds, hoveredEdgeId, labelsVisible, scheduleDraw, selectedEdgeId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return undefined;
    const observer =
      typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(scheduleDraw);
    observer?.observe(parent);
    window.addEventListener('resize', scheduleDraw);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', scheduleDraw);
      if (drawFrameRef.current !== undefined) {
        window.cancelAnimationFrame(drawFrameRef.current);
        // React StrictMode runs an effect setup/cleanup cycle before the real
        // mount. Leaving the cancelled id here makes the second setup believe
        // a draw is still pending, so the Canvas stays at its blank 300x150
        // default until some later interaction happens to render an SVG edge.
        drawFrameRef.current = undefined;
      }
    };
  }, [scheduleDraw]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="application-map-static-edges"
      data-application-map-static-edges="true"
    />
  );
});

/**
 * Combines the committed spatial grid with a tiny dynamic drag overlay.
 * Incident edges are removed from the stale grid result and tested again with
 * their transient geometry, so they remain visible after long auto-pans.
 */
export function queryApplicationMapCanvasEdges(
  index: ApplicationMapEdgeSpatialIndex,
  visibleRect: ApplicationMapRect,
  hiddenEdgeIds?: ReadonlySet<string>,
  transientNodePositions?: ReadonlyMap<string, ApplicationMapPoint>,
  hiddenNodeIds?: ReadonlySet<string>,
): IndexedApplicationMapEdge[] {
  if (!transientNodePositions || transientNodePositions.size === 0) {
    return index.query(
      visibleRect,
      hiddenEdgeIds,
      APPLICATION_MAP_CANVAS_EDGE_LIMIT,
      hiddenNodeIds,
    );
  }

  if (
    index.exceedsIncidentEdgeLimit(
      transientNodePositions.keys(),
      APPLICATION_MAP_TRANSIENT_EDGE_LIMIT,
    )
  ) {
    // Sample cables directly from the moving hub as well as from the old
    // viewport grid. The first half keeps cables visible after React Flow
    // auto-pans outside the committed grid; the second half preserves nearby
    // static context. Both scans stay strictly bounded.
    const sampledIncident = index.getIncidentEdges(
      transientNodePositions.keys(),
      APPLICATION_MAP_TRANSIENT_EDGE_LIMIT,
    );
    const sampledIds = new Set(sampledIncident.map(({ edge }) => edge.id));
    const candidates = [
      ...sampledIncident,
      ...index.query(
        visibleRect,
        new Set([...(hiddenEdgeIds ?? []), ...sampledIds]),
        APPLICATION_MAP_TRANSIENT_EDGE_LIMIT,
        hiddenNodeIds,
      ),
    ];
    return candidates.flatMap((indexed) => {
      const { edge } = indexed;
      if (
        hiddenEdgeIds?.has(edge.id) ||
        hiddenNodeIds?.has(edge.source) ||
        hiddenNodeIds?.has(edge.target)
      ) {
        return [];
      }
      const sourcePosition = transientNodePositions.get(edge.source);
      const targetPosition = transientNodePositions.get(edge.target);
      if (!sourcePosition && !targetPosition) return [indexed];
      const sourceNode = index.getNode(edge.source);
      const targetNode = index.getNode(edge.target);
      if (!sourceNode || !targetNode) return [];
      const geometry = getApplicationMapBezierGeometry(
        { ...sourceNode, position: sourcePosition ?? sourceNode.position },
        { ...targetNode, position: targetPosition ?? targetNode.position },
        edge.sourceFeatureId,
        edge.sourceMenuItemId,
      );
      return rectsIntersect(visibleRect, geometry.bounds) ? [{ edge, geometry }] : [];
    });
  }

  const transientEdges = index.getIncidentEdges(transientNodePositions.keys());
  if (transientEdges.length === 0) {
    return index.query(
      visibleRect,
      hiddenEdgeIds,
      APPLICATION_MAP_CANVAS_EDGE_LIMIT,
      hiddenNodeIds,
    );
  }

  const excludedFromStatic = new Set(hiddenEdgeIds);
  for (const { edge } of transientEdges) excludedFromStatic.add(edge.id);
  const result = index.query(
    visibleRect,
    excludedFromStatic,
    Math.max(0, APPLICATION_MAP_CANVAS_EDGE_LIMIT - transientEdges.length),
    hiddenNodeIds,
  );

  for (const { edge } of transientEdges) {
    if (
      hiddenEdgeIds?.has(edge.id) ||
      hiddenNodeIds?.has(edge.source) ||
      hiddenNodeIds?.has(edge.target)
    ) {
      continue;
    }
    const sourceNode = index.getNode(edge.source);
    const targetNode = index.getNode(edge.target);
    if (!sourceNode || !targetNode) continue;
    const geometry = getApplicationMapBezierGeometry(
      { ...sourceNode, position: transientNodePositions.get(edge.source) ?? sourceNode.position },
      { ...targetNode, position: transientNodePositions.get(edge.target) ?? targetNode.position },
      edge.sourceFeatureId,
      edge.sourceMenuItemId,
    );
    if (
      result.length < APPLICATION_MAP_CANVAS_EDGE_LIMIT &&
      rectsIntersect(visibleRect, geometry.bounds)
    ) {
      result.push({ edge, geometry });
    }
  }
  return result;
}

function drawArrow(
  context: CanvasRenderingContext2D,
  control: ApplicationMapPoint,
  target: ApplicationMapPoint,
  color: string,
  zoom: number,
) {
  const angle = Math.atan2(target.y - control.y, target.x - control.x);
  const length = 7 / zoom;
  const width = 4 / zoom;
  const backX = target.x - Math.cos(angle) * length;
  const backY = target.y - Math.sin(angle) * length;
  context.beginPath();
  context.moveTo(target.x, target.y);
  context.lineTo(backX + Math.sin(angle) * width, backY - Math.cos(angle) * width);
  context.lineTo(backX - Math.sin(angle) * width, backY + Math.cos(angle) * width);
  context.closePath();
  context.fillStyle = color;
  context.fill();
}

function drawLabel(
  context: CanvasRenderingContext2D,
  point: ApplicationMapPoint,
  label: string,
  presentation: ApplicationMapEdge['presentation'],
  color: string,
  zoom: number,
) {
  const fontSize = 10 / zoom;
  const horizontalPadding = 5 / zoom;
  const verticalPadding = 3 / zoom;
  context.font = `500 ${fontSize}px ui-sans-serif, system-ui, sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  const presentationLabel =
    presentation === 'modal' ? '弹窗' : presentation === 'drawer' ? '抽屉' : '';
  const displayLabel = presentationLabel ? `${label} · ${presentationLabel}` : label;
  const width = context.measureText(displayLabel).width + horizontalPadding * 2;
  const height = fontSize + verticalPadding * 2;
  context.fillStyle = 'rgba(248, 250, 252, 0.94)';
  context.fillRect(point.x - width / 2, point.y - height / 2, width, height);
  context.fillStyle = color;
  context.fillText(displayLabel, point.x, point.y);
}
