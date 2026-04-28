import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';

export type ResizeDirection = 'horizontal' | 'vertical';

export interface DocumentResizeOptions {
  event: ReactMouseEvent;
  direction: ResizeDirection;
  startSize: number;
  minSize: number;
  maxSize: number;
  reverse?: boolean | undefined;
  onResize: (size: number) => void;
  onResizeEnd?: ((size: number) => void) | undefined;
}

function clampSize(size: number, minSize: number, maxSize: number): number {
  return Math.min(Math.max(size, minSize), maxSize);
}

const iframePointerEventsSnapshots = new Map<HTMLIFrameElement, string>();
let iframePointerEventsLockCount = 0;

function suspendIframePointerEvents(): () => void {
  iframePointerEventsLockCount += 1;

  if (iframePointerEventsLockCount === 1) {
    document.querySelectorAll('iframe').forEach((iframe) => {
      iframePointerEventsSnapshots.set(iframe, iframe.style.pointerEvents);
      iframe.style.pointerEvents = 'none';
    });
  }

  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    iframePointerEventsLockCount = Math.max(0, iframePointerEventsLockCount - 1);
    if (iframePointerEventsLockCount > 0) {
      return;
    }
    iframePointerEventsSnapshots.forEach((pointerEvents, iframe) => {
      iframe.style.pointerEvents = pointerEvents;
    });
    iframePointerEventsSnapshots.clear();
  };
}

export function startDocumentResize({
  event,
  direction,
  startSize,
  minSize,
  maxSize,
  reverse = false,
  onResize,
  onResizeEnd,
}: DocumentResizeOptions): () => void {
  event.preventDefault();
  const startPos = direction === 'horizontal' ? event.clientX : event.clientY;
  const initialSize = clampSize(startSize, minSize, maxSize);
  let latestSize = initialSize;
  const restoreIframePointerEvents = suspendIframePointerEvents();

  document.body.style.cursor = direction === 'horizontal' ? 'col-resize' : 'row-resize';
  document.body.style.userSelect = 'none';

  const handleMouseMove = (moveEvent: MouseEvent) => {
    const currentPos = direction === 'horizontal' ? moveEvent.clientX : moveEvent.clientY;
    const delta = currentPos - startPos;
    const nextSize = clampSize(initialSize + (reverse ? -delta : delta), minSize, maxSize);
    latestSize = nextSize;
    onResize(nextSize);
  };

  const cleanup = () => {
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
    restoreIframePointerEvents();
    document.removeEventListener('mousemove', handleMouseMove);
    document.removeEventListener('mouseup', handleMouseUp);
  };

  const handleMouseUp = () => {
    cleanup();
    onResizeEnd?.(latestSize);
  };

  document.addEventListener('mousemove', handleMouseMove);
  document.addEventListener('mouseup', handleMouseUp);
  return cleanup;
}

export function useResize(initialSize: number, minSize: number, maxSize: number) {
  const [size, setSize] = useState(initialSize);
  const sizeRef = useRef(size);
  const cleanupRef = useRef<(() => void) | null>(null);
  sizeRef.current = size;

  useEffect(
    () => () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
    },
    [],
  );

  const startResize = (e: ReactMouseEvent, direction: ResizeDirection, reverse = false) => {
    cleanupRef.current?.();
    const cleanup = startDocumentResize({
      event: e,
      direction,
      reverse,
      startSize: sizeRef.current,
      minSize,
      maxSize,
      onResize: setSize,
      onResizeEnd: () => {
        if (cleanupRef.current === cleanup) {
          cleanupRef.current = null;
        }
      },
    });
    cleanupRef.current = cleanup;
  };

  return { size, startResize, setSize };
}
