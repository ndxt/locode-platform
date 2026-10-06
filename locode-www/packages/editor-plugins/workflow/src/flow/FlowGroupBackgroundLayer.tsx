import { useCurrentLocale } from '@shenbi/i18n';
import React from 'react';
import type { FlowCanvasNode, FlowViewport } from '../types';

interface FlowGroupBackgroundLayerProps {
  nodes: FlowCanvasNode[];
  viewport: FlowViewport;
  viewportWidth: number;
  viewportHeight: number;
  selectedGroupId?: string | undefined;
}

function readNumber(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return fallback;
}

export function FlowGroupBackgroundLayer({
  nodes,
  viewport,
  viewportWidth,
  viewportHeight,
  selectedGroupId,
}: FlowGroupBackgroundLayerProps) {
  const locale = useCurrentLocale();
  const groups = nodes.filter((node) => node.data.nodeType === 'group');
  if (groups.length === 0) {
    return null;
  }
  const zoom = viewport.zoom > 0 ? viewport.zoom : 1;

  return (
    <div
      className="flow-group-background-layer"
      style={{ width: viewportWidth, height: viewportHeight }}
      aria-hidden="true"
    >
      {groups.map((group) => {
        const width = readNumber(group.data.properties.width, 360);
        const height = readNumber(group.data.properties.height, 220);
        return (
          <div
            key={group.id}
            className={`flow-group-background${
              selectedGroupId === group.id ? ' flow-group-background--selected' : ''
            }`}
            style={{
              left: viewport.x + group.position.x * zoom,
              top: viewport.y + group.position.y * zoom,
              width: width * zoom,
              height: height * zoom,
            }}
          />
        );
      })}
    </div>
  );
}
