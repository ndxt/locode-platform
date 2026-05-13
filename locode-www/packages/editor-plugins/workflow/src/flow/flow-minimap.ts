import type { MinimapBounds, MinimapModel } from '@shenbi/editor-ui';
import { FLOW_NODE_DEFINITION_BY_TYPE, type FlowCanvasNode } from '../types';

const DEFAULT_FLOW_NODE_WIDTH = 136;
const DEFAULT_FLOW_NODE_HEIGHT = 58;

function unionBounds(a: MinimapBounds, b: MinimapBounds): MinimapBounds {
  const left = Math.min(a.x, b.x);
  const top = Math.min(a.y, b.y);
  const right = Math.max(a.x + a.width, b.x + b.width);
  const bottom = Math.max(a.y + a.height, b.y + b.height);

  return {
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
  };
}

function getNodeWidth(node: FlowCanvasNode) {
  const measured = (node as FlowCanvasNode & { measured?: { width?: number } }).measured;
  return measured?.width ?? node.width ?? DEFAULT_FLOW_NODE_WIDTH;
}

function getNodeHeight(node: FlowCanvasNode) {
  const measured = (node as FlowCanvasNode & { measured?: { height?: number } }).measured;
  return measured?.height ?? node.height ?? DEFAULT_FLOW_NODE_HEIGHT;
}

export interface FlowMinimapViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface FlowMinimapModelOptions {
  nodes: FlowCanvasNode[];
  viewport: FlowMinimapViewport;
  viewportWidth: number;
  viewportHeight: number;
}

export function buildFlowMinimapModel({
  nodes,
  viewport,
  viewportWidth,
  viewportHeight,
}: FlowMinimapModelOptions): MinimapModel {
  const zoom = viewport.zoom > 0 ? viewport.zoom : 1;
  const safeViewportWidth = viewportWidth > 0 ? viewportWidth : 1;
  const safeViewportHeight = viewportHeight > 0 ? viewportHeight : 1;
  const viewportRect = {
    x: -viewport.x / zoom,
    y: -viewport.y / zoom,
    width: safeViewportWidth / zoom,
    height: safeViewportHeight / zoom,
  };

  const items = nodes.map((node) => {
    const definition = FLOW_NODE_DEFINITION_BY_TYPE[node.data.nodeType];
    return {
      id: node.id,
      kind: 'node' as const,
      x: node.position.x,
      y: node.position.y,
      width: getNodeWidth(node),
      height: getNodeHeight(node),
      style: {
        fill: definition.color,
        stroke: 'var(--canvas-minimap-node-border)',
        strokeWidth: 1,
        radius: 3,
        opacity: 0.9,
      },
    };
  });

  const itemBounds = items.reduce<MinimapBounds | null>((current, item) => {
    const next = {
      x: item.x,
      y: item.y,
      width: item.width,
      height: item.height,
    };
    return current ? unionBounds(current, next) : next;
  }, null);

  return {
    bounds: itemBounds ? unionBounds(itemBounds, viewportRect) : viewportRect,
    viewport: viewportRect,
    items,
  };
}
