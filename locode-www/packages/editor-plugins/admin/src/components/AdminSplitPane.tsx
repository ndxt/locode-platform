import { Children, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';

interface AdminSplitPaneProps {
  children: ReactNode;
  defaultLeftWidth?: number;
  minLeftWidth?: number;
  minRightWidth?: number;
  className?: string;
  resizerLabel?: string;
}

export function AdminSplitPane({
  children,
  defaultLeftWidth,
  minLeftWidth = 400,
  minRightWidth = 500,
  className,
  resizerLabel = '调整左右区域宽度',
}: AdminSplitPaneProps) {
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const [leftWidth, setLeftWidth] = useState(defaultLeftWidth ?? minLeftWidth);
  const [isResizing, setIsResizing] = useState(false);
  const panes = Children.toArray(children);

  const clampLeftWidth = useCallback(
    (width: number) => {
      const workspaceWidth = workspaceRef.current?.getBoundingClientRect().width;
      const maxWidth = workspaceWidth
        ? Math.max(minLeftWidth, workspaceWidth - minRightWidth - 12)
        : (defaultLeftWidth ?? minLeftWidth) + 200;
      return Math.round(Math.min(Math.max(width, minLeftWidth), maxWidth));
    },
    [defaultLeftWidth, minLeftWidth, minRightWidth],
  );

  useLayoutEffect(() => {
    if (defaultLeftWidth !== undefined) {
      return;
    }
    const workspaceWidth = workspaceRef.current?.getBoundingClientRect().width;
    if (!workspaceWidth) {
      return;
    }
    setLeftWidth(clampLeftWidth((workspaceWidth - 12) / 3));
  }, [clampLeftWidth, defaultLeftWidth]);

  useEffect(() => {
    if (!isResizing) {
      return;
    }

    const handleMouseMove = (event: MouseEvent) => {
      const workspaceRect = workspaceRef.current?.getBoundingClientRect();
      if (!workspaceRect) {
        return;
      }
      setLeftWidth(clampLeftWidth(event.clientX - workspaceRect.left));
    };
    const handleMouseUp = () => {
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
  }, [clampLeftWidth, isResizing]);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
        return;
      }
      event.preventDefault();
      setLeftWidth((previous) =>
        clampLeftWidth(previous + (event.key === 'ArrowRight' ? 24 : -24)),
      );
    },
    [clampLeftWidth],
  );

  return (
    <div
      ref={workspaceRef}
      className={`admin-split-pane ${
        isResizing ? 'admin-split-pane--resizing' : ''
      } ${className ?? ''}`}
      style={
        {
          '--admin-split-left-width': `${leftWidth}px`,
          '--admin-split-left-min': `${minLeftWidth}px`,
          '--admin-split-right-min': `${minRightWidth}px`,
        } as CSSProperties
      }
    >
      {panes[0]}
      <div
        className="admin-split-pane__resizer"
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
      {panes.slice(1)}
    </div>
  );
}
