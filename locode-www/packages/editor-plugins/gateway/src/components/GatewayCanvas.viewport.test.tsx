import React from 'react';
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@xyflow/react', async () => {
  const ReactMock = await import('react');

  return {
    ReactFlow: ({ children, onInit, onMove, onMoveEnd }: any) => {
      ReactMock.useEffect(() => {
        onInit?.({
          getZoom: () => 1,
          setViewport: () => Promise.resolve(true),
          toObject: () => ({ viewport: { x: 0, y: 0, zoom: 1 } }),
        });
      }, [onInit]);

      return ReactMock.createElement(
        'div',
        {
          'data-testid': 'mock-react-flow',
          onClick: () => {
            const viewport = { x: 48, y: -96, zoom: 1.5 };
            onMove?.(null, viewport);
            onMoveEnd?.();
          },
        },
        children,
      );
    },
    addEdge: (edge: unknown, edges: unknown[]) => [...edges, edge],
    applyEdgeChanges: (_changes: unknown, edges: unknown[]) => edges,
    applyNodeChanges: (_changes: unknown, nodes: unknown[]) => nodes,
    Position: {
      Bottom: 'bottom',
      Left: 'left',
      Right: 'right',
      Top: 'top',
    },
  };
});

import { GatewayCanvas } from './GatewayCanvas';
import type { GatewayNode } from '../types';

afterEach(() => {
  cleanup();
});

describe('GatewayCanvas viewport behavior', () => {
  it('does not persist viewport-only moves when panning ends', () => {
    const nodes: GatewayNode[] = [
      {
        id: 'start-1',
        type: 'start',
        position: { x: 100, y: 200 },
        data: {
          kind: 'start',
          label: '开始',
          config: {},
        },
      } as GatewayNode,
    ];
    const onDocumentChange = vi.fn();
    const onDirty = vi.fn();
    const onInteractionEnd = vi.fn();

    render(
      <GatewayCanvas
        documentId="api-viewport"
        documentName="Viewport API"
        nodes={nodes}
        edges={[]}
        onNodesChange={vi.fn()}
        onEdgesChange={vi.fn()}
        onDocumentChange={onDocumentChange}
        onDirty={onDirty}
        onInteractionEnd={onInteractionEnd}
      />,
    );

    fireEvent.click(screen.getByTestId('mock-react-flow'));

    expect(onDocumentChange).not.toHaveBeenCalled();
    expect(onDirty).not.toHaveBeenCalled();
    expect(onInteractionEnd).toHaveBeenCalledTimes(1);
  });
});
