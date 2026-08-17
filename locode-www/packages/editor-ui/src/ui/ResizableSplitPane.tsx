import { Children, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';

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
  storageKey?: string;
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
  }, [defaultPaneWidth, sizedPane, storageKey, updatePaneWidth]);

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
      className={`resizable-split-pane ${
        sizedPane === 'right' ? 'resizable-split-pane--right-sized' : ''
      } ${isResizing ? 'resizable-split-pane--resizing' : ''} ${className ?? ''}`}
      style={
        {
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
        aria-orientation="vertical"
        tabIndex={0}
        onMouseDown={(event) => {
          event.preventDefault();
          setIsResizing(true);
        }}
        onKeyDown={handleKeyDown}
      />
      {panes[1]}
    </div>
  );
}
