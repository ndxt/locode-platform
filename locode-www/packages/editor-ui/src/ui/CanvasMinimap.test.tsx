import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CanvasMinimap, type MinimapModel } from './CanvasMinimap';

describe('CanvasMinimap', () => {
  const interactiveModel: MinimapModel = {
    bounds: { x: 0, y: 0, width: 100, height: 100 },
    viewport: { x: 20, y: 20, width: 20, height: 20 },
    items: [],
  };
  function pointer(element: Element, type: string, x: number, y: number, button = 0) {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(event, { clientX: x, clientY: y, button, pointerId: 1 });
    fireEvent(element, event);
  }
  function measureMinimap() {
    const svg = screen.getByTestId('canvas-minimap');
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 160,
      bottom: 160,
      width: 160,
      height: 160,
      toJSON: () => ({}),
    });
    return svg;
  }
  it('drags without jumping and keeps coordinates stable while bounds change', () => {
    const onViewportChange = vi.fn();
    const { rerender } = render(
      <CanvasMinimap
        model={interactiveModel}
        width={160}
        height={160}
        onViewportChange={onViewportChange}
      />,
    );
    const svg = measureMinimap();
    pointer(svg, 'pointerdown', 55, 55);
    expect(onViewportChange).not.toHaveBeenCalled();
    pointer(svg, 'pointermove', 65, 70);
    expect(onViewportChange).toHaveBeenLastCalledWith({ x: 30, y: 35 });
    rerender(
      <CanvasMinimap
        model={{ ...interactiveModel, bounds: { x: -100, y: -100, width: 300, height: 300 } }}
        width={160}
        height={160}
        onViewportChange={onViewportChange}
      />,
    );
    pointer(svg, 'pointermove', 75, 80);
    expect(onViewportChange).toHaveBeenLastCalledWith({ x: 40, y: 45 });
    pointer(svg, 'pointerup', 75, 80);
    onViewportChange.mockClear();
    pointer(svg, 'pointermove', 90, 90);
    expect(onViewportChange).not.toHaveBeenCalled();
  });
  it('centers an outside click, ignores right clicks and stops on cancellation', () => {
    const onViewportChange = vi.fn();
    render(
      <CanvasMinimap
        model={interactiveModel}
        width={160}
        height={160}
        onViewportChange={onViewportChange}
      />,
    );
    const svg = measureMinimap();
    pointer(svg, 'pointerdown', 120, 120, 2);
    expect(onViewportChange).not.toHaveBeenCalled();
    pointer(svg, 'pointerdown', 120, 120);
    expect(onViewportChange).toHaveBeenLastCalledWith({ x: 80, y: 80 });
    pointer(svg, 'pointercancel', 120, 120);
    onViewportChange.mockClear();
    pointer(svg, 'pointermove', 130, 130);
    expect(onViewportChange).not.toHaveBeenCalled();
  });

  it('renders a stage-only model with a viewport frame', () => {
    const model: MinimapModel = {
      bounds: { x: 0, y: 0, width: 1200, height: 800 },
      viewport: { x: 100, y: 120, width: 600, height: 400 },
      items: [
        {
          id: 'stage',
          kind: 'stage',
          x: 0,
          y: 0,
          width: 1200,
          height: 800,
        },
      ],
    };

    render(<CanvasMinimap model={model} />);

    expect(screen.getByTestId('canvas-minimap-item-stage')).toBeInTheDocument();
    expect(screen.getByTestId('canvas-minimap-viewport')).toBeInTheDocument();
  });

  it('renders multiple node blocks from a node-list model', () => {
    const model: MinimapModel = {
      bounds: { x: 0, y: 0, width: 900, height: 500 },
      viewport: { x: 50, y: 50, width: 600, height: 300 },
      items: [
        {
          id: 'node-a',
          kind: 'node',
          x: 0,
          y: 0,
          width: 200,
          height: 60,
        },
        {
          id: 'node-b',
          kind: 'node',
          x: 360,
          y: 180,
          width: 220,
          height: 60,
        },
      ],
    };

    render(<CanvasMinimap model={model} />);

    expect(screen.getByTestId('canvas-minimap-item-node-a')).toBeInTheDocument();
    expect(screen.getByTestId('canvas-minimap-item-node-b')).toBeInTheDocument();
  });

  it('keeps viewport dimensions valid for tiny bounds', () => {
    const model: MinimapModel = {
      bounds: { x: 10, y: 10, width: 0.001, height: 0.001 },
      viewport: { x: 10, y: 10, width: 0.0005, height: 0.0005 },
      items: [],
    };

    render(<CanvasMinimap model={model} />);

    const viewport = screen.getByTestId('canvas-minimap-viewport');
    expect(Number(viewport.getAttribute('width'))).toBeGreaterThan(0);
    expect(Number(viewport.getAttribute('height'))).toBeGreaterThan(0);
  });
});
