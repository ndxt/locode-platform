import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  resolveDockedAuxiliaryPanelSize,
  useDockedAuxiliaryPanelSize,
} from './useDockedAuxiliaryPanelSize';

describe('docked auxiliary panel space', () => {
  it('reserves file-context and Inspector space before calculating the drag boundary', () => {
    const bounds = resolveDockedAuxiliaryPanelSize(800, 1400, 256 + 300);
    expect(bounds.size).toBe(524);
    expect(bounds.maxSize).toBe(524);
    expect(bounds.size + bounds.canvasMinWidth + 256 + 300).toBe(1400);
  });

  it('reduces the canvas reservation before letting a narrow container clip the auxiliary panel', () => {
    const narrow = resolveDockedAuxiliaryPanelSize(800, 430, 0);
    expect(narrow.size).toBe(200);
    expect(narrow.canvasMinWidth).toBe(230);
    const tiny = resolveDockedAuxiliaryPanelSize(800, 150, 0);
    expect(tiny.size).toBe(150);
    expect(tiny.minSize).toBe(150);
    expect(tiny.canvasMinWidth).toBe(0);
  });

  it('reacts to container ResizeObserver changes and side panels without changing preferences', () => {
    let measuredWidth = 1200;
    let notify: ResizeObserverCallback | undefined;
    const disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          notify = callback;
        }
        observe() {}
        disconnect = disconnect;
      },
    );
    const element = document.createElement('div');
    element.getBoundingClientRect = () => ({ width: measuredWidth }) as DOMRect;
    const container = { current: element };
    const { result, rerender, unmount } = renderHook(
      ({ reservedWidth }) =>
        useDockedAuxiliaryPanelSize({ container, preferredWidth: 700, reservedWidth }),
      { initialProps: { reservedWidth: 256 } },
    );
    expect(result.current.size).toBe(624);
    act(() => {
      measuredWidth = 1000;
      notify?.([], {} as ResizeObserver);
    });
    expect(result.current.size).toBe(424);
    rerender({ reservedWidth: 0 });
    expect(result.current.size).toBe(680);
    act(() => {
      measuredWidth = 1300;
      notify?.([], {} as ResizeObserver);
    });
    expect(result.current.size).toBe(700);
    unmount();
    expect(disconnect).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });
});
