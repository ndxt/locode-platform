import { Children, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type {
  CSSProperties,
  HTMLAttributes,
  KeyboardEvent,
  MouseEvent as ReactMouseEvent,
  ReactNode,
} from 'react';
import './resizable-split-pane.css';

export interface ResizableSplitPaneProps {
  children?: ReactNode;
  left?: ReactNode;
  right?: ReactNode;
  defaultLeftWidth?: number;
  defaultRightWidth?: number;
  minLeftWidth?: number;
  minRightWidth?: number;
  className?: string;
  resizerLabel?: string;
  resizerControls?: string;
  storageKey?: string;
  /** The host owns the ratio and saves it when a resize finishes. */
  leftShare?: {
    value: number;
    min: number;
    max: number;
    onCommit: (value: number) => void;
  };
}

type SizedPane = 'left' | 'right';

interface StoredPaneWidth {
  version: 1;
  sizedPane: SizedPane;
  width: number;
}

function readStoredPaneWidth(storageKey: string | undefined, sizedPane: SizedPane) {
  if (!storageKey || typeof window === 'undefined') {
    return undefined;
  }
  try {
    const storedValue = window.localStorage.getItem(storageKey);
    if (!storedValue) {
      return undefined;
    }
    const parsedValue = JSON.parse(storedValue) as Partial<StoredPaneWidth>;
    return parsedValue.version === 1 &&
      parsedValue.sizedPane === sizedPane &&
      typeof parsedValue.width === 'number' &&
      Number.isFinite(parsedValue.width) &&
      parsedValue.width > 0
      ? parsedValue.width
      : undefined;
  } catch {
    return undefined;
  }
}

function storePaneWidth(storageKey: string | undefined, sizedPane: SizedPane, width: number) {
  if (!storageKey || typeof window === 'undefined') {
    return;
  }
  try {
    const storedValue: StoredPaneWidth = { version: 1, sizedPane, width };
    window.localStorage.setItem(storageKey, JSON.stringify(storedValue));
  } catch {
    // Keep resizing usable when storage is unavailable or full.
  }
}

function useLeftShareResizer(leftShare: ResizableSplitPaneProps['leftShare']) {
  const [dragShare, setDragShare] = useState<number>();
  const drag = useRef<{
    pointerId: number;
    startX: number;
    share: number;
    width: number;
  } | null>(null);

  if (!leftShare) return undefined;
  const { value, min, max, onCommit } = leftShare;
  const share = dragShare ?? value;
  const clamp = (next: number) => Math.min(max, Math.max(min, next));
  const endDrag = () => {
    drag.current = null;
    setDragShare(undefined);
  };
  const attributes: HTMLAttributes<HTMLDivElement> = {
    'aria-valuemin': Math.round(min * 100),
    'aria-valuemax': Math.round(max * 100),
    'aria-valuenow': Math.round(share * 100),
    onPointerDown(event) {
      if (drag.current || event.button !== 0 || !event.isPrimary) return;
      const divider = event.currentTarget;
      const width = (divider.parentElement?.clientWidth ?? 0) - divider.offsetWidth;
      if (width <= 0) return;
      divider.setPointerCapture(event.pointerId);
      drag.current = { pointerId: event.pointerId, startX: event.clientX, share, width };
      setDragShare(share);
    },
    onPointerMove(event) {
      const start = drag.current;
      if (!start || start.pointerId !== event.pointerId) return;
      setDragShare(clamp(start.share + (event.clientX - start.startX) / start.width));
    },
    onPointerUp(event) {
      const start = drag.current;
      if (!start || start.pointerId !== event.pointerId) return;
      const finalShare = clamp(start.share + (event.clientX - start.startX) / start.width);
      if (finalShare !== start.share) onCommit(finalShare);
      endDrag();
    },
    onLostPointerCapture: endDrag,
    onKeyDown(event) {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      onCommit(clamp(share + (event.key === 'ArrowLeft' ? -0.02 : 0.02)));
    },
  };
  return { share, attributes, dragging: dragShare !== undefined };
}

export function ResizableSplitPane({
  children,
  left,
  right,
  defaultLeftWidth,
  defaultRightWidth,
  minLeftWidth = 400,
  minRightWidth = 500,
  className,
  resizerLabel = '调整左右区域宽度',
  resizerControls,
  leftShare,
  storageKey,
}: ResizableSplitPaneProps) {
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const sizedPane = defaultRightWidth !== undefined ? 'right' : 'left';
  const defaultPaneWidth = sizedPane === 'right' ? defaultRightWidth : defaultLeftWidth;
  const minPaneWidth = sizedPane === 'right' ? minRightWidth : minLeftWidth;
  const oppositeMinWidth = sizedPane === 'right' ? minLeftWidth : minRightWidth;
  const [paneWidth, setPaneWidth] = useState(
    () => readStoredPaneWidth(storageKey, sizedPane) ?? defaultPaneWidth ?? minPaneWidth,
  );
  const paneWidthRef = useRef(paneWidth);
  const [isResizing, setIsResizing] = useState(false);
  const shareResizer = useLeftShareResizer(leftShare);
  const proportional = !!leftShare;
  const panes = Children.toArray(children ?? [left, right]);

  const clampPaneWidth = useCallback(
    (width: number) => {
      const workspaceWidth = workspaceRef.current?.getBoundingClientRect().width;
      const maxWidth = workspaceWidth
        ? Math.max(minPaneWidth, workspaceWidth - oppositeMinWidth - 12)
        : (defaultPaneWidth ?? minPaneWidth) + 200;
      return Math.round(Math.min(Math.max(width, minPaneWidth), maxWidth));
    },
    [defaultPaneWidth, minPaneWidth, oppositeMinWidth],
  );

  const updatePaneWidth = useCallback(
    (width: number) => {
      const nextWidth = clampPaneWidth(width);
      paneWidthRef.current = nextWidth;
      setPaneWidth(nextWidth);
      return nextWidth;
    },
    [clampPaneWidth],
  );

  useLayoutEffect(() => {
    if (proportional) return;
    const storedPaneWidth = readStoredPaneWidth(storageKey, sizedPane);
    const initialPaneWidth = storedPaneWidth ?? defaultPaneWidth;
    if (initialPaneWidth !== undefined) {
      updatePaneWidth(initialPaneWidth);
      return;
    }
    const workspaceWidth = workspaceRef.current?.getBoundingClientRect().width;
    if (!workspaceWidth) {
      return;
    }
    updatePaneWidth((workspaceWidth - 12) / 2);
  }, [defaultPaneWidth, proportional, sizedPane, storageKey, updatePaneWidth]);

  useEffect(() => {
    if (!isResizing) {
      return;
    }

    const handleMouseMove = (event: MouseEvent) => {
      const workspaceRect = workspaceRef.current?.getBoundingClientRect();
      if (!workspaceRect) {
        return;
      }
      const nextWidth =
        sizedPane === 'right'
          ? workspaceRect.right - event.clientX
          : event.clientX - workspaceRect.left;
      updatePaneWidth(nextWidth);
    };
    const handleMouseUp = () => {
      storePaneWidth(storageKey, sizedPane, paneWidthRef.current);
      setIsResizing(false);
    };

    const previousCursor = document.body.style.cursor;
    const previousUserSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousUserSelect;
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing, sizedPane, storageKey, updatePaneWidth]);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
        return;
      }
      event.preventDefault();
      const delta = event.key === 'ArrowRight' ? 24 : -24;
      const nextWidth = updatePaneWidth(
        paneWidthRef.current + (sizedPane === 'right' ? -delta : delta),
      );
      storePaneWidth(storageKey, sizedPane, nextWidth);
    },
    [sizedPane, storageKey, updatePaneWidth],
  );

  return (
    <div
      ref={workspaceRef}
      className={[
        'resizable-split-pane',
        sizedPane === 'right' && 'resizable-split-pane--right-sized',
        proportional && 'resizable-split-pane--proportional',
        (isResizing || shareResizer?.dragging) && 'resizable-split-pane--resizing',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      style={
        {
          '--resizable-split-left-share': shareResizer?.share,
          '--resizable-split-left-width': `${sizedPane === 'left' ? paneWidth : (defaultLeftWidth ?? minLeftWidth)}px`,
          '--resizable-split-right-width': `${sizedPane === 'right' ? paneWidth : (defaultRightWidth ?? minRightWidth)}px`,
          '--resizable-split-left-min': `${minLeftWidth}px`,
          '--resizable-split-right-min': `${minRightWidth}px`,
        } as CSSProperties
      }
    >
      {panes[0]}
      <div
        className="resizable-split-pane__resizer"
        role="separator"
        aria-label={resizerLabel}
        aria-controls={resizerControls}
        aria-orientation="vertical"
        tabIndex={0}
        {...(shareResizer?.attributes ?? {
          onMouseDown(event: ReactMouseEvent<HTMLDivElement>) {
            event.preventDefault();
            setIsResizing(true);
          },
          onKeyDown: handleKeyDown,
        })}
      />
      {panes[1]}
    </div>
  );
}
