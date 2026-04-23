import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PanelSidecarPortal, PanelSidecarProvider } from './PanelSidecar';

function ResizableSidecarHarness() {
  const [sizes, setSizes] = React.useState<Record<string, number>>({});
  const handleSizeChange = vi.fn((key: string, size: number) => {
    setSizes((current) => ({ ...current, [key]: size }));
  });

  return (
    <div className="relative" style={{ width: 320, height: 480 }}>
      <PanelSidecarProvider
        resize={{
          sizes,
          onSizeChange: handleSizeChange,
          minSize: 280,
          maxSize: 720,
        }}
      >
        <PanelSidecarPortal
          testId="demo-sidecar"
          width="360px"
          resizeKey="demo"
          defaultResizeWidth={360}
        >
          <div>Sidecar Content</div>
        </PanelSidecarPortal>
      </PanelSidecarProvider>
    </div>
  );
}

describe('PanelSidecarPortal', () => {
  it('支持拖动右边框调整并回写共享尺寸', async () => {
    render(<ResizableSidecarHarness />);

    const sidecar = await screen.findByTestId('demo-sidecar');
    expect(sidecar).toHaveStyle({ width: '360px' });
    expect(sidecar).toHaveStyle({ transition: 'none', animation: 'none' });

    fireEvent.mouseDown(screen.getByTestId('demo-sidecar-resize-handle'), { clientX: 360 });
    fireEvent.mouseMove(document, { clientX: 460 });

    expect(sidecar).toHaveStyle({ width: '460px' });

    fireEvent.mouseUp(document);
    expect(document.body.style.cursor).toBe('');
    expect(document.body.style.userSelect).toBe('');
  });
});
