import { describe, expect, it } from 'vitest';
import {
  buildErTableFocusViewport,
  ER_TABLE_FOCUS_CONFIG,
  shouldHydrateDatabaseReveal,
} from './er-canvas-focus';

describe('er-canvas-focus', () => {
  it('centers a table inside the actual canvas viewport with standard margins', () => {
    const bounds = { x: 300, y: 240, width: 360, height: 180 };
    const viewportSize = { width: 1200, height: 450 };
    const viewport = buildErTableFocusViewport({ bounds, viewportSize })!;
    const visibleWidth =
      viewportSize.width - ER_TABLE_FOCUS_CONFIG.insetLeft - ER_TABLE_FOCUS_CONFIG.insetRight;
    const visibleHeight =
      viewportSize.height - ER_TABLE_FOCUS_CONFIG.insetTop - ER_TABLE_FOCUS_CONFIG.insetBottom;
    const projectedCenterX = viewport.x + (bounds.x + bounds.width / 2) * viewport.zoom;
    const projectedCenterY = viewport.y + (bounds.y + bounds.height / 2) * viewport.zoom;

    expect(projectedCenterX).toBeCloseTo(ER_TABLE_FOCUS_CONFIG.insetLeft + visibleWidth / 2);
    expect(projectedCenterY).toBeCloseTo(ER_TABLE_FOCUS_CONFIG.insetTop + visibleHeight / 2);
  });

  it('zooms a tall table to fit the resized canvas without subtracting console height again', () => {
    const viewport = buildErTableFocusViewport({
      bounds: { x: 0, y: 0, width: 320, height: 420 },
      viewportSize: { width: 1200, height: 540 },
    })!;
    const visibleHeight = 540 - ER_TABLE_FOCUS_CONFIG.insetTop - ER_TABLE_FOCUS_CONFIG.insetBottom;

    expect(viewport.zoom).toBeCloseTo(
      visibleHeight / (420 * (1 + ER_TABLE_FOCUS_CONFIG.padding * 2)),
    );
  });

  it('uses supplied chrome insets for a compact viewport', () => {
    const bounds = { x: 100, y: 100, width: 200, height: 100 };
    const viewport = buildErTableFocusViewport({
      bounds,
      viewportSize: { width: 480, height: 140 },
      insets: { top: 100, bottom: 20 },
    })!;
    const projectedCenterY = viewport.y + (bounds.y + bounds.height / 2) * viewport.zoom;

    expect(projectedCenterY).toBeCloseTo(110);
    expect(viewport.zoom).toBe(ER_TABLE_FOCUS_CONFIG.minZoom);
  });

  it('returns undefined for unmeasured bounds or an unavailable viewport', () => {
    expect(
      buildErTableFocusViewport({
        bounds: { x: 0, y: 0, width: 0, height: 100 },
        viewportSize: { width: 1000, height: 700 },
      }),
    ).toBeUndefined();
    expect(
      buildErTableFocusViewport({
        bounds: { x: 0, y: 0, width: 200, height: 100 },
        viewportSize: { width: 0, height: 0 },
      }),
    ).toBeUndefined();
  });
  it('hydrates reveal targets before the asynchronous resource flag catches up', () => {
    expect(
      shouldHydrateDatabaseReveal({
        isLocodeResourceFile: false,
        hasDocumentResourceRef: true,
        isAiContextContent: false,
      }),
    ).toBe(true);
    expect(
      shouldHydrateDatabaseReveal({
        isLocodeResourceFile: false,
        hasDocumentResourceRef: false,
        isAiContextContent: true,
      }),
    ).toBe(true);
    expect(
      shouldHydrateDatabaseReveal({
        isLocodeResourceFile: false,
        hasDocumentResourceRef: false,
        isAiContextContent: false,
      }),
    ).toBe(false);
  });
});
