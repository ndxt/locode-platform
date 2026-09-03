import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@xyflow/react', async () => {
  const ReactModule = await import('react');
  const actual = await vi.importActual<typeof import('@xyflow/react')>('@xyflow/react');
  return {
    ...actual,
    BaseEdge: ({ id, path, style, interactionWidth }: Record<string, unknown>) =>
      ReactModule.createElement('path', {
        'data-testid': `base-edge-${String(id)}`,
        'data-path': path,
        'data-interaction-width': interactionWidth,
        style: style as React.CSSProperties,
      }),
    EdgeLabelRenderer: ({ children }: { children?: React.ReactNode }) =>
      ReactModule.createElement(ReactModule.Fragment, null, children),
  };
});

import { ApplicationMapEdge, ApplicationMapEdgeLabelsProvider } from './ApplicationMapEdge';

const edgeProps = {
  id: 'route-edge',
  source: 'menu-1',
  target: 'page-1',
  sourceX: 248,
  sourceY: 60,
  targetX: 640,
  targetY: 180,
  sourcePosition: 'right',
  targetPosition: 'left',
  selected: false,
  animated: false,
  deletable: true,
  selectable: true,
  data: { relation: 'routes', syncStatus: 'in-sync' },
  label: '路由',
  markerEnd: 'route-arrow',
  zIndex: 0,
  interactionWidth: 24,
} as unknown as React.ComponentProps<typeof ApplicationMapEdge>;

function renderEdge(
  options: { labelsVisible: boolean; selected?: boolean } = { labelsVisible: false },
) {
  return render(
    <ApplicationMapEdgeLabelsProvider visible={options.labelsVisible}>
      <ApplicationMapEdge {...edgeProps} selected={options.selected ?? false} />
    </ApplicationMapEdgeLabelsProvider>,
  );
}

describe('ApplicationMapEdge', () => {
  it('keeps only a transparent expanded hit path with the shared Bézier geometry', () => {
    renderEdge();

    const path = screen.getByTestId('base-edge-route-edge');
    expect(path).toHaveStyle({ stroke: 'transparent' });
    expect(path).toHaveAttribute('data-interaction-width', '24');
    expect(path.getAttribute('data-path')).toMatch(/^M 248,60 C /);
  });

  it('never duplicates the Canvas-owned visible cable or label in SVG', () => {
    const hidden = renderEdge({ labelsVisible: false, selected: true });
    expect(screen.queryByText('路由')).not.toBeInTheDocument();
    expect(hidden.container.querySelector('.application-map-edge__cable')).toBeNull();
    hidden.unmount();

    renderEdge({ labelsVisible: true });
    expect(screen.queryByText('路由')).not.toBeInTheDocument();
  });
});
