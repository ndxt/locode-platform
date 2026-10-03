import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useCanvasPan } from './useCanvasPan';

afterEach(cleanup);

it('does not capture Space from a definition browser while the normal page canvas keeps temporary pan', () => {
  function Harness() {
    const canvasScrollRef = React.useRef<HTMLDivElement>(null);
    const pan = useCanvasPan({
      canvasScrollRef,
      canvasSurface: null,
      activeCanvasTool: 'select',
      syncCanvasViewportState: vi.fn(),
    });
    return (
      <>
        <div ref={canvasScrollRef} data-testid="working-canvas" />
        <div data-definition-view="flow">
          <button>历史视图按钮</button>
        </div>
        <output data-testid="page-pan">{String(pan.isSpacePressed)}</output>
      </>
    );
  }
  render(<Harness />);
  const previewKey = new KeyboardEvent('keydown', {
    code: 'Space',
    bubbles: true,
    cancelable: true,
  });
  fireEvent(screen.getByText('历史视图按钮'), previewKey);
  expect(previewKey.defaultPrevented).toBe(false);
  expect(screen.getByTestId('page-pan')).toHaveTextContent('false');
  fireEvent.keyDown(screen.getByTestId('working-canvas'), { code: 'Space' });
  expect(screen.getByTestId('page-pan')).toHaveTextContent('true');
  fireEvent.keyUp(screen.getByTestId('working-canvas'), { code: 'Space' });
  expect(screen.getByTestId('page-pan')).toHaveTextContent('false');
});
