import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useResize } from './useResize';

function ResizeHarness() {
  const { startResize } = useResize(240, 120, 640);
  return (
    <button
      type="button"
      data-testid="resize-handle"
      onMouseDown={(event) => startResize(event, 'horizontal')}
    >
      resize
    </button>
  );
}

describe('useResize', () => {
  it('mouseUp 后会恢复 body 样式', () => {
    render(<ResizeHarness />);
    fireEvent.mouseDown(screen.getByTestId('resize-handle'), { clientX: 120 });

    expect(document.body.style.cursor).toBe('col-resize');
    expect(document.body.style.userSelect).toBe('none');

    fireEvent.mouseUp(document);
    expect(document.body.style.cursor).toBe('');
    expect(document.body.style.userSelect).toBe('');
  });

  it('组件卸载时会清理拖拽副作用', () => {
    const view = render(<ResizeHarness />);
    fireEvent.mouseDown(screen.getByTestId('resize-handle'), { clientX: 120 });

    expect(document.body.style.cursor).toBe('col-resize');
    expect(document.body.style.userSelect).toBe('none');

    view.unmount();
    expect(document.body.style.cursor).toBe('');
    expect(document.body.style.userSelect).toBe('');
  });

  it('拖拽期间会禁用 iframe 事件并在结束后恢复', () => {
    const iframe = document.createElement('iframe');
    iframe.style.pointerEvents = 'auto';
    document.body.appendChild(iframe);

    render(<ResizeHarness />);
    fireEvent.mouseDown(screen.getByTestId('resize-handle'), { clientX: 120 });

    expect(iframe.style.pointerEvents).toBe('none');

    fireEvent.mouseUp(document);
    expect(iframe.style.pointerEvents).toBe('auto');

    iframe.remove();
  });

  it('组件卸载时会恢复 iframe 事件', () => {
    const iframe = document.createElement('iframe');
    document.body.appendChild(iframe);

    const view = render(<ResizeHarness />);
    fireEvent.mouseDown(screen.getByTestId('resize-handle'), { clientX: 120 });

    expect(iframe.style.pointerEvents).toBe('none');

    view.unmount();
    expect(iframe.style.pointerEvents).toBe('');

    iframe.remove();
  });
});
