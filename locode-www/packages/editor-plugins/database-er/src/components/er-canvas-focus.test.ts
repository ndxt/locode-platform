import { describe, expect, it } from 'vitest';
import {
  buildErTableFocusViewport,
  ER_TABLE_FOCUS_CONFIG,
  shouldHydrateDatabaseReveal,
} from './er-canvas-focus';

describe('er-canvas-focus', () => {
  it('centers a table in the visible region above the bottom drawer', () => {
    const bounds = { x: 300, y: 240, width: 360, height: 180 };
    const viewportSize = { width: 1200, height: 900 };
    const drawerHeight = 468;
    const viewport = buildErTableFocusViewport({ bounds, viewportSize, drawerHeight })!;
    const visibleLeft = ER_TABLE_FOCUS_CONFIG.insetLeft;
    const visibleTop = ER_TABLE_FOCUS_CONFIG.insetTop;
    const visibleWidth =
      viewportSize.width - ER_TABLE_FOCUS_CONFIG.insetLeft - ER_TABLE_FOCUS_CONFIG.insetRight;
    const visibleHeight =
      viewportSize.height -
      ER_TABLE_FOCUS_CONFIG.insetTop -
      drawerHeight -
      ER_TABLE_FOCUS_CONFIG.drawerGap;
    const projectedCenterX = viewport.x + (bounds.x + bounds.width / 2) * viewport.zoom;
    const projectedCenterY = viewport.y + (bounds.y + bounds.height / 2) * viewport.zoom;

    expect(projectedCenterX).toBeCloseTo(visibleLeft + visibleWidth / 2);
    expect(projectedCenterY).toBeCloseTo(visibleTop + visibleHeight / 2);
    expect(projectedCenterY).toBeLessThan(viewportSize.height / 2);
  });

  it('zooms a tall table to fit the remaining visible height with padding', () => {
    const viewport = buildErTableFocusViewport({
      bounds: { x: 0, y: 0, width: 320, height: 420 },
      viewportSize: { width: 1200, height: 900 },
      drawerHeight: 360,
    })!;
    const visibleHeight =
      900 - ER_TABLE_FOCUS_CONFIG.insetTop - 360 - ER_TABLE_FOCUS_CONFIG.drawerGap;

    expect(viewport.zoom).toBeCloseTo(
      visibleHeight / (420 * (1 + ER_TABLE_FOCUS_CONFIG.padding * 2)),
    );
  });

  it('uses the full canvas below the top inset when no drawer is open', () => {
    const bounds = { x: 100, y: 100, width: 200, height: 100 };
    const viewport = buildErTableFocusViewport({
      bounds,
      viewportSize: { width: 1000, height: 700 },
      drawerHeight: 0,
    })!;
    const projectedCenterY = viewport.y + (bounds.y + bounds.height / 2) * viewport.zoom;
    const visibleHeight = 700 - ER_TABLE_FOCUS_CONFIG.insetTop;

    expect(projectedCenterY).toBeCloseTo(ER_TABLE_FOCUS_CONFIG.insetTop + visibleHeight / 2);
  });

  it('centers the table when only a very small positive region remains', () => {
    const bounds = { x: 100, y: 100, width: 200, height: 100 };
    const viewport = buildErTableFocusViewport({
      bounds,
      viewportSize: { width: 480, height: 500 },
      drawerHeight: 360,
    })!;
    const remainingHeight =
      500 - ER_TABLE_FOCUS_CONFIG.insetTop - 360 - ER_TABLE_FOCUS_CONFIG.drawerGap;
    const projectedCenterY = viewport.y + (bounds.y + bounds.height / 2) * viewport.zoom;

    expect(remainingHeight).toBe(20);
    expect(projectedCenterY).toBeCloseTo(ER_TABLE_FOCUS_CONFIG.insetTop + remainingHeight / 2);
    expect(viewport.zoom).toBe(ER_TABLE_FOCUS_CONFIG.minZoom);
  });

  it('does not invent a visible region when the drawer covers a tiny canvas', () => {
    expect(
      buildErTableFocusViewport({
        bounds: { x: 0, y: 0, width: 200, height: 100 },
        viewportSize: { width: 480, height: 320 },
        drawerHeight: 320,
      }),
    ).toBeUndefined();
  });

  it('returns undefined for unmeasured bounds or an unavailable viewport', () => {
    expect(
      buildErTableFocusViewport({
        bounds: { x: 0, y: 0, width: 0, height: 100 },
        viewportSize: { width: 1000, height: 700 },
        drawerHeight: 300,
      }),
    ).toBeUndefined();
    expect(
      buildErTableFocusViewport({
        bounds: { x: 0, y: 0, width: 200, height: 100 },
        viewportSize: { width: 0, height: 0 },
        drawerHeight: 300,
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
