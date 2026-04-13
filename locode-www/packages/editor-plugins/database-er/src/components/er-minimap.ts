import type { MinimapBounds, MinimapModel } from '@shenbi/editor-ui';
import type { TableNode } from '../types';

const DEFAULT_ER_NODE_WIDTH = 240;
const HEADER_HEIGHT = 32;
const ROW_HEIGHT = 24;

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

function getNodeWidth(node: TableNode) {
  const measured = (node as TableNode & { measured?: { width?: number } }).measured;
  return measured?.width ?? node.width ?? DEFAULT_ER_NODE_WIDTH;
}

function getNodeHeight(node: TableNode) {
  const measured = (node as TableNode & { measured?: { height?: number } }).measured;
  return measured?.height ?? node.height ?? HEADER_HEIGHT + Math.max(node.data.columns.length, 1) * ROW_HEIGHT;
}

function getNodeFill(node: TableNode) {
  const syncState = node.data.syncState;
  if (syncState === 'added') {
    return '#52c41a';
  }
  if (syncState === 'deleted') {
    return '#f5222d';
  }
  return 'var(--color-primary)';
}

export interface ErViewportState {
  x: number;
  y: number;
  zoom: number;
}

export interface ErMinimapModelOptions {
  nodes: TableNode[];
  viewport: ErViewportState;
  viewportWidth: number;
  viewportHeight: number;
}

export function buildErMinimapModel({
  nodes,
  viewport,
  viewportWidth,
  viewportHeight,
}: ErMinimapModelOptions): MinimapModel {
  const zoom = viewport.zoom > 0 ? viewport.zoom : 1;
  const viewportRect = {
    x: -viewport.x / zoom,
    y: -viewport.y / zoom,
    width: viewportWidth / zoom,
    height: viewportHeight / zoom,
  };

  const items = nodes.map((node) => ({
    id: node.id,
    kind: 'node' as const,
    x: node.position.x,
    y: node.position.y,
    width: getNodeWidth(node),
    height: getNodeHeight(node),
    style: {
      fill: getNodeFill(node),
      stroke: 'var(--canvas-minimap-stage-border)',
      strokeWidth: 1,
      radius: 4,
      opacity: 0.92,
    },
  }));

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
