import type { Viewport } from '@xyflow/react';

export interface ErTableFocusBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ErTableFocusViewportSize {
  width: number;
  height: number;
}

export interface ErTableFocusInsets {
  left: number;
  top: number;
  right: number;
  bottomGap: number;
}

export interface ErTableFocusViewportOptions {
  bounds: ErTableFocusBounds;
  viewportSize: ErTableFocusViewportSize;
  drawerHeight: number;
  insets?: Partial<ErTableFocusInsets>;
  padding?: number;
  minZoom?: number;
  maxZoom?: number;
}

export const ER_TABLE_FOCUS_CONFIG = {
  insetLeft: 32,
  insetTop: 104,
  insetRight: 32,
  drawerGap: 16,
  padding: 0.2,
  minZoom: 0.5,
  maxZoom: 1,
  duration: 240,
} as const;

export function shouldHydrateDatabaseReveal(options: {
  isLocodeResourceFile: boolean;
  hasDocumentResourceRef: boolean;
  isAiContextContent: boolean;
}) {
  return (
    options.isLocodeResourceFile || options.hasDocumentResourceRef || options.isAiContextContent
  );
}

function isPositiveFinite(value: number) {
  return Number.isFinite(value) && value > 0;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Fits one ER table into the part of the canvas that remains visible above the
 * bottom table drawer. The drawer overlays React Flow, so its height must be
 * treated as an inset instead of relying on React Flow's container dimensions.
 */
export function buildErTableFocusViewport(
  options: ErTableFocusViewportOptions,
): Viewport | undefined {
  const { bounds, viewportSize } = options;
  if (
    !isPositiveFinite(bounds.width) ||
    !isPositiveFinite(bounds.height) ||
    !isPositiveFinite(viewportSize.width) ||
    !isPositiveFinite(viewportSize.height)
  ) {
    return undefined;
  }

  const insets: ErTableFocusInsets = {
    left: options.insets?.left ?? ER_TABLE_FOCUS_CONFIG.insetLeft,
    top: options.insets?.top ?? ER_TABLE_FOCUS_CONFIG.insetTop,
    right: options.insets?.right ?? ER_TABLE_FOCUS_CONFIG.insetRight,
    bottomGap: options.insets?.bottomGap ?? ER_TABLE_FOCUS_CONFIG.drawerGap,
  };
  const left = clamp(insets.left, 0, Math.max(0, viewportSize.width - 1));
  const top = clamp(insets.top, 0, Math.max(0, viewportSize.height - 1));
  const right = clamp(insets.right, 0, Math.max(0, viewportSize.width - left - 1));
  const drawerHeight = Math.max(
    0,
    Number.isFinite(options.drawerHeight) ? options.drawerHeight : 0,
  );
  const visibleWidth = viewportSize.width - left - right;
  const visibleHeight =
    viewportSize.height - top - drawerHeight - (drawerHeight > 0 ? insets.bottomGap : 0);
  if (visibleWidth <= 0 || visibleHeight <= 0) {
    return undefined;
  }
  const padding = Math.max(0, options.padding ?? ER_TABLE_FOCUS_CONFIG.padding);
  const minZoom = options.minZoom ?? ER_TABLE_FOCUS_CONFIG.minZoom;
  const maxZoom = Math.max(minZoom, options.maxZoom ?? ER_TABLE_FOCUS_CONFIG.maxZoom);
  const paddedWidth = bounds.width * (1 + padding * 2);
  const paddedHeight = bounds.height * (1 + padding * 2);
  const zoom = clamp(
    Math.min(visibleWidth / paddedWidth, visibleHeight / paddedHeight, maxZoom),
    minZoom,
    maxZoom,
  );
  const boundsCenterX = bounds.x + bounds.width / 2;
  const boundsCenterY = bounds.y + bounds.height / 2;

  return {
    x: left + visibleWidth / 2 - boundsCenterX * zoom,
    y: top + visibleHeight / 2 - boundsCenterY * zoom,
    zoom,
  };
}
