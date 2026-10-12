import React from 'react';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { Position, ReactFlowProvider, useReactFlow } from '@xyflow/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { FlowCanvasNode, InstanceEdgeProps } from '../types';
import { InstanceEdge } from './InstanceEdge';

afterEach(cleanup);

function node(id: string, count: number): FlowCanvasNode {
  return {
    id,
    position: { x: 0, y: 0 },
    data: {
      nodeType: 'commonly',
      label: id,
      properties: {},
      instance: {
        flowInstId: 'case-1',
        state: 'complete',
        count,
        records: [],
        progressEnabled: true,
      },
    },
  };
}

const edge: InstanceEdgeProps = {
  id: 'review-submit',
  source: 'review',
  target: 'submit',
  sourceX: 0,
  sourceY: 0,
  targetX: 200,
  targetY: 0,
  sourcePosition: Position.Right,
  targetPosition: Position.Left,
  data: { properties: {}, instance: { state: 'executed' } },
};

function RepeatTarget() {
  const { setNodes } = useReactFlow<FlowCanvasNode>();
  return (
    <button onClick={() => setNodes([node('review', 2), node('submit', 2)])}>
      Update instance
    </button>
  );
}

describe('instance edge repeat handling', () => {
  it.each([
    [2, 2, 'executed', false, '#f97316'],
    [2, 2, 'executed', true, '#f97316'],
    [2, 1, 'executed', false, '#2563eb'],
    [1, 2, 'executed', false, '#2563eb'],
    [2, 2, 'ready', false, '#cbd5e1'],
  ] as const)(
    'colors the path and arrow for counts %s/%s, state %s, selected %s',
    (sourceCount, targetCount, state, selected, color) => {
      const { container } = render(
        <ReactFlowProvider
          defaultNodes={[node('review', sourceCount), node('submit', targetCount)]}
        >
          <svg>
            <InstanceEdge
              {...edge}
              selected={selected}
              data={{ properties: {}, instance: { state } }}
            />
          </svg>
        </ReactFlowProvider>,
      );
      expect((container.querySelector('.flow-edge__path') as SVGElement).style.stroke).toBe(color);
      expect(container.querySelector('.flow-edge__arrow')?.getAttribute('fill')).toBe(color);
    },
  );

  it('updates the color when a refreshed instance reports another handling', async () => {
    const { container, getByText } = render(
      <ReactFlowProvider defaultNodes={[node('review', 2), node('submit', 1)]}>
        <svg>
          <InstanceEdge {...edge} />
        </svg>
        <RepeatTarget />
      </ReactFlowProvider>,
    );
    expect((container.querySelector('.flow-edge__path') as SVGElement).style.stroke).toBe(
      '#2563eb',
    );
    fireEvent.click(getByText('Update instance'));
    await waitFor(() =>
      expect((container.querySelector('.flow-edge__path') as SVGElement).style.stroke).toBe(
        '#f97316',
      ),
    );
    expect(container.querySelector('.flow-edge__arrow')?.getAttribute('fill')).toBe('#f97316');
  });
});
