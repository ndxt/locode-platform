import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { ResizableSplitPane } from './ResizableSplitPane';

const STORAGE_KEY = 'test:resizable-split-pane-width';

function renderRightSizedPane(defaultRightWidth = 500) {
  return render(
    <ResizableSplitPane defaultRightWidth={defaultRightWidth} storageKey={STORAGE_KEY}>
      <div>Left pane</div>
      <div>Right pane</div>
    </ResizableSplitPane>,
  );
}

function getSplitPane() {
  return screen.getByRole('separator', { name: '调整左右区域宽度' }).parentElement as HTMLElement;
}

describe('ResizableSplitPane width persistence', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('uses the configured default when no saved width exists', () => {
    renderRightSizedPane();

    expect(getSplitPane()).toHaveClass('resizable-split-pane--right-sized');
    expect(getSplitPane().style.getPropertyValue('--resizable-split-right-width')).toBe('500px');
  });

  it('saves the final dragged width and restores it after remounting', () => {
    const { unmount } = renderRightSizedPane();
    const resizer = screen.getByRole('separator', { name: '调整左右区域宽度' });
    const splitPane = getSplitPane();
    Object.defineProperty(splitPane, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        x: 0,
        y: 0,
        left: 0,
        right: 1200,
        top: 0,
        bottom: 600,
        width: 1200,
        height: 600,
        toJSON: () => ({}),
      }),
    });

    fireEvent.mouseDown(resizer, { clientX: 700 });
    fireEvent.mouseMove(window, { clientX: 520 });
    fireEvent.mouseUp(window);

    expect(splitPane.style.getPropertyValue('--resizable-split-right-width')).toBe('680px');
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '')).toEqual({
      version: 1,
      sizedPane: 'right',
      width: 680,
    });

    unmount();
    renderRightSizedPane();

    expect(getSplitPane().style.getPropertyValue('--resizable-split-right-width')).toBe('680px');
  });

  it('persists keyboard resizing', () => {
    renderRightSizedPane();
    const resizer = screen.getByRole('separator', { name: '调整左右区域宽度' });

    fireEvent.keyDown(resizer, { key: 'ArrowLeft' });

    expect(getSplitPane().style.getPropertyValue('--resizable-split-right-width')).toBe('524px');
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '')).toMatchObject({
      sizedPane: 'right',
      width: 524,
    });
  });

  it('rehydrates when a right-sized configuration is added during a rerender', () => {
    const { rerender } = render(
      <ResizableSplitPane>
        <div>Left pane</div>
        <div>Right pane</div>
      </ResizableSplitPane>,
    );

    rerender(
      <ResizableSplitPane defaultRightWidth={500} storageKey={STORAGE_KEY}>
        <div>Left pane</div>
        <div>Right pane</div>
      </ResizableSplitPane>,
    );

    expect(getSplitPane()).toHaveClass('resizable-split-pane--right-sized');
    expect(getSplitPane().style.getPropertyValue('--resizable-split-right-width')).toBe('500px');
  });

  it('ignores an invalid saved width', () => {
    window.localStorage.setItem(STORAGE_KEY, '{invalid-json');

    renderRightSizedPane();

    expect(getSplitPane().style.getPropertyValue('--resizable-split-right-width')).toBe('500px');
  });
});
