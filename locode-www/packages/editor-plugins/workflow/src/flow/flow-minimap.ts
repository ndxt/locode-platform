import { getFlowVisualBounds } from '../flow-visual-bounds';
import type { MinimapBounds, MinimapModel } from '@shenbi/editor-ui';
import { FLOW_NODE_DEFINITION_BY_TYPE, type FlowCanvasNode } from '../types';
import { getFlowNodeFallbackSize } from '../flow-node-ports';
import type { FlowMinimapModelOptions } from '../types';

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
  return measured?.width ?? node.width ?? getFlowNodeFallbackSize(node.data.nodeType).width;
}

function getNodeHeight(node: FlowCanvasNode) {
  const measured = (node as FlowCanvasNode & { measured?: { height?: number } }).measured;
  return measured?.height ?? node.height ?? getFlowNodeFallbackSize(node.data.nodeType).height;
}

function getNodeColor(node: FlowCanvasNode): string {
  if (node.data.nodeType === 'group') {
    return '#64748b';
  }
  return FLOW_NODE_DEFINITION_BY_TYPE[node.data.nodeType].color;
}

export function buildFlowMinimapModel({
  nodes,
  edges,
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
    return {
      id: node.id,
      kind: 'node' as const,
      x: node.position.x,
      y: node.position.y,
      width: getNodeWidth(node),
      height: getNodeHeight(node),
      style: {
        fill: getNodeColor(node),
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
    bounds: itemBounds
      ? unionBounds(getFlowVisualBounds(nodes, edges), viewportRect)
      : viewportRect,
    viewport: viewportRect,
    items,
  };
}
