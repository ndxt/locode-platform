import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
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
  it('uses the relation color, shared Bézier path and an expanded hit width', () => {
    renderEdge();

    const path = screen.getByTestId('base-edge-route-edge');
    expect(path).toHaveStyle({ stroke: '#3b82f6' });
    expect(path).toHaveAttribute('data-interaction-width', '24');
    expect(path.getAttribute('data-path')).toMatch(/^M 248,60 C /);
  });

  it('shows labels only at detailed zoom, hover, or selection', () => {
    const hidden = renderEdge({ labelsVisible: false });
    expect(screen.queryByText('路由')).not.toBeInTheDocument();

    const cable = hidden.container.querySelector('.application-map-edge__cable');
    expect(cable).not.toBeNull();
    fireEvent.mouseEnter(cable!);
    expect(screen.getByText('路由')).toBeInTheDocument();
    fireEvent.mouseLeave(cable!);
    expect(screen.queryByText('路由')).not.toBeInTheDocument();
    hidden.unmount();

    renderEdge({ labelsVisible: false, selected: true });
    expect(screen.getByText('路由')).toBeInTheDocument();
  });

  it('shows an unselected label when the zoom LOD enables labels', () => {
    renderEdge({ labelsVisible: true });
    expect(screen.getByText('路由')).toBeInTheDocument();
  });

  it('renders the action label together with its drawer presentation badge', () => {
    render(
      <ApplicationMapEdgeLabelsProvider visible>
        <ApplicationMapEdge
          {...edgeProps}
          label="查看详情"
          data={{ relation: 'opens', syncStatus: 'in-sync', presentation: 'drawer' }}
        />
      </ApplicationMapEdgeLabelsProvider>,
    );

    expect(screen.getByText('查看详情')).toBeInTheDocument();
    expect(screen.getByText('抽屉')).toHaveClass('application-map-edge__presentation', 'is-drawer');
  });
});
