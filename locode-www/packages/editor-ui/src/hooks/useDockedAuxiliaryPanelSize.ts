import { useLayoutEffect, useState, type RefObject } from 'react';

const MIN_AUXILIARY_WIDTH = 200;
const MAX_AUXILIARY_WIDTH = 800;
const MIN_CANVAS_WIDTH = 320;

export function resolveDockedAuxiliaryPanelSize(
  preferredWidth: number,
  containerWidth: number | null,
  reservedWidth: number,
) {
  const availableWidth =
    containerWidth === null ? null : Math.max(0, containerWidth - reservedWidth);
  const canvasMinWidth =
    availableWidth === null
      ? MIN_CANVAS_WIDTH
      : Math.min(MIN_CANVAS_WIDTH, Math.max(0, availableWidth - MIN_AUXILIARY_WIDTH));
  const maxSize =
    availableWidth === null
      ? MAX_AUXILIARY_WIDTH
      : Math.min(MAX_AUXILIARY_WIDTH, availableWidth - canvasMinWidth);
  const minSize = Math.min(MIN_AUXILIARY_WIDTH, maxSize);

  return {
    size: Math.min(Math.max(preferredWidth, minSize), maxSize),
    minSize,
    maxSize,
    canvasMinWidth,
  };
}

/** Viewport constraints affect presentation, not the user's saved width preference. */
export function useDockedAuxiliaryPanelSize({
  container,
  preferredWidth,
  reservedWidth,
}: {
  container: RefObject<HTMLDivElement | null>;
  preferredWidth: number;
  reservedWidth: number;
}) {
  const [containerWidth, setContainerWidth] = useState<number | null>(null);

  useLayoutEffect(() => {
    const element = container.current;
    if (!element) return;
    const measure = () => {
      const width = element.getBoundingClientRect().width || element.clientWidth;
      setContainerWidth(width > 0 ? width : null);
    };
    measure();
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : undefined;
    observer?.observe(element);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [container]);

  return resolveDockedAuxiliaryPanelSize(preferredWidth, containerWidth, reservedWidth);
}
