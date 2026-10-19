import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useCanvasZoom } from './useCanvasZoom';

afterEach(() => vi.unstubAllGlobals());

it('fits the page and centers its scaled bounds in the viewport', () => {
  const viewport = document.createElement('div');
  Object.defineProperties(viewport, {
    clientWidth: { value: 1000 },
    clientHeight: { value: 800 },
  });
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.push(callback);
    return frames.length;
  });
  const options = {
    canvasScrollRef: { current: viewport },
    stageRef: { current: null },
    canvasSurface: null,
    stageWidth: 2000,
    stageHeight: 1000,
    workspaceBaseSize: 10000,
    workspaceStageTop: 2000,
  };
  const { result } = renderHook(() => useCanvasZoom(options));
  viewport.scrollLeft = 0;
  viewport.scrollTop = 0;

  act(() => {
    result.current.fitCanvasToViewport();
    frames.splice(0).forEach((callback) => callback(0));
  });

  expect(result.current.canvasScale).toBeCloseTo(0.42);
  expect(viewport.scrollLeft).toBe(4500);
  expect(viewport.scrollTop).toBe(1810);
  expect(result.current.canvasViewportState).toMatchObject({
    scale: 0.42,
    scrollLeft: 4500,
    scrollTop: 1810,
  });
});
