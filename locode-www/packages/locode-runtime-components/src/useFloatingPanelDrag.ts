import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from 'react';

const VIEWPORT_MARGIN = 8;
const INTERACTIVE_TARGET =
  'button, a, input, textarea, select, [role="button"], [contenteditable="true"]';
type Offset = { x: number; y: number };
const INITIAL_OFFSET: Offset = { x: 0, y: 0 };

function constrain(rect: DOMRect, x: number, y: number, ownerWindow: Window): Offset {
  const { visualViewport } = ownerWindow;
  const left = (visualViewport?.offsetLeft ?? 0) + VIEWPORT_MARGIN;
  const top = (visualViewport?.offsetTop ?? 0) + VIEWPORT_MARGIN;
  const width = visualViewport?.width ?? ownerWindow.innerWidth;
  const height = visualViewport?.height ?? ownerWindow.innerHeight;
  return {
    x: Math.max(left, Math.min(x, left + Math.max(0, width - rect.width - 2 * VIEWPORT_MARGIN))),
    y: Math.max(top, Math.min(y, top + Math.max(0, height - rect.height - 2 * VIEWPORT_MARGIN))),
  };
}

/** Keep the configured corner/host offset as the anchor; remember only a local drag offset. */
export function useFloatingPanelDrag(
  panelRef: RefObject<HTMLDivElement | null>,
  enabled: boolean,
  visible: boolean,
  position: string,
) {
  const [offset, setOffset] = useState<Offset>(INITIAL_OFFSET);
  const offsetRef = useRef(offset);
  const [moving, setMoving] = useState(false);
  const cleanupRef = useRef<(() => void) | null>(null);

  const updateOffset = useCallback((next: Offset) => {
    offsetRef.current = next;
    setOffset((previous) => (previous.x === next.x && previous.y === next.y ? previous : next));
  }, []);

  const stopDragging = useCallback(() => {
    const cleanup = cleanupRef.current;
    cleanupRef.current = null;
    cleanup?.();
    setMoving(false);
  }, []);

  // Author configuration wins over a position chosen earlier in this component's lifetime.
  useLayoutEffect(() => {
    stopDragging();
    updateOffset(INITIAL_OFFSET);
  }, [enabled, position, stopDragging, updateOffset]);

  useLayoutEffect(() => {
    if (!enabled || !visible) {
      stopDragging();
      return;
    }
    const panel = panelRef.current;
    const ownerWindow = panel?.ownerDocument.defaultView;
    if (!panel || !ownerWindow) return;
    let frame = 0;
    const keepVisible = () => {
      const rect = panel.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const point = constrain(rect, rect.left, rect.top, ownerWindow);
      const scaleX = panel.offsetWidth ? rect.width / panel.offsetWidth : 1;
      const scaleY = panel.offsetHeight ? rect.height / panel.offsetHeight : 1;
      updateOffset({
        x: offsetRef.current.x + (point.x - rect.left) / scaleX,
        y: offsetRef.current.y + (point.y - rect.top) / scaleY,
      });
    };
    const schedule = () => {
      stopDragging();
      ownerWindow.cancelAnimationFrame(frame);
      frame = ownerWindow.requestAnimationFrame(keepVisible);
    };
    // Wait for the configured anchor and a reset offset to be painted together.
    frame = ownerWindow.requestAnimationFrame(keepVisible);
    const observer = new ResizeObserver(schedule);
    observer.observe(panel);
    ownerWindow.addEventListener('resize', schedule);
    ownerWindow.visualViewport?.addEventListener('resize', schedule);
    ownerWindow.visualViewport?.addEventListener('scroll', schedule);
    return () => {
      ownerWindow.cancelAnimationFrame(frame);
      observer.disconnect();
      ownerWindow.removeEventListener('resize', schedule);
      ownerWindow.visualViewport?.removeEventListener('resize', schedule);
      ownerWindow.visualViewport?.removeEventListener('scroll', schedule);
      stopDragging();
    };
  }, [enabled, visible, position, panelRef, stopDragging, updateOffset]);

  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (!enabled || event.button !== 0 || event.pointerType !== 'mouse') return;
      const target = event.target as Element;
      if (target.closest?.(INTERACTIVE_TARGET)) return;
      const panel = panelRef.current;
      const ownerWindow = panel?.ownerDocument.defaultView;
      if (!panel || !ownerWindow) return;
      stopDragging();
      const handle = event.currentTarget;
      const pointerId = event.pointerId;
      const rect = panel.getBoundingClientRect();
      const scaleX = panel.offsetWidth ? rect.width / panel.offsetWidth : 1;
      const scaleY = panel.offsetHeight ? rect.height / panel.offsetHeight : 1;
      if (!rect.width || !rect.height || !scaleX || !scaleY) return;
      const start = { x: event.clientX, y: event.clientY };
      const initialOffset = offsetRef.current;
      const move = (next: globalThis.PointerEvent) => {
        if (next.pointerId !== pointerId) return;
        next.preventDefault();
        const point = constrain(
          rect,
          rect.left + next.clientX - start.x,
          rect.top + next.clientY - start.y,
          ownerWindow,
        );
        updateOffset({
          x: initialOffset.x + (point.x - rect.left) / scaleX,
          y: initialOffset.y + (point.y - rect.top) / scaleY,
        });
      };
      const end = (next: globalThis.PointerEvent) => {
        if (next.pointerId === pointerId) stopDragging();
      };
      cleanupRef.current = () => {
        ownerWindow.removeEventListener('pointermove', move, true);
        ownerWindow.removeEventListener('pointerup', end, true);
        ownerWindow.removeEventListener('pointercancel', end, true);
        ownerWindow.removeEventListener('blur', stopDragging);
        handle.removeEventListener('lostpointercapture', end);
        if (handle.hasPointerCapture?.(pointerId)) handle.releasePointerCapture(pointerId);
      };
      ownerWindow.addEventListener('pointermove', move, true);
      ownerWindow.addEventListener('pointerup', end, true);
      ownerWindow.addEventListener('pointercancel', end, true);
      ownerWindow.addEventListener('blur', stopDragging);
      handle.addEventListener('lostpointercapture', end);
      try {
        handle.setPointerCapture(pointerId);
      } catch {
        // Window listeners also cover environments without pointer capture.
      }
      event.preventDefault();
      setMoving(true);
    },
    [enabled, panelRef, stopDragging, updateOffset],
  );

  return {
    onPointerDown,
    cursor: enabled ? (moving ? 'grabbing' : 'move') : undefined,
    transform:
      enabled && (offset.x || offset.y) ? `translate(${offset.x}px, ${offset.y}px)` : undefined,
  };
}
