import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';

interface PermissionSplitPaneProps {
  left: ReactNode;
  right: ReactNode;
  defaultLeftWidth?: number;
  minLeftWidth?: number;
  minRightWidth?: number;
  className?: string;
  resizerLabel?: string;
}

export function PermissionSplitPane({
  left,
  right,
  defaultLeftWidth = 640,
  minLeftWidth = 360,
  minRightWidth = 500,
  className,
  resizerLabel = '调整左右区域宽度',
}: PermissionSplitPaneProps) {
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const [leftWidth, setLeftWidth] = useState(defaultLeftWidth);
  const [isResizing, setIsResizing] = useState(false);

  const clampLeftWidth = useCallback(
    (width: number) => {
      const workspaceWidth = workspaceRef.current?.getBoundingClientRect().width;
      const maxWidth = workspaceWidth
        ? Math.max(minLeftWidth, workspaceWidth - minRightWidth - 12)
        : defaultLeftWidth + 200;
      return Math.round(Math.min(Math.max(width, minLeftWidth), maxWidth));
    },
    [defaultLeftWidth, minLeftWidth, minRightWidth],
  );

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
      className={`permission-split-pane ${isResizing ? 'permission-split-pane--resizing' : ''} ${
        className ?? ''
      }`}
      style={
        {
          '--permission-split-left-width': `${leftWidth}px`,
          '--permission-split-left-min': `${minLeftWidth}px`,
          '--permission-split-right-min': `${minRightWidth}px`,
        } as CSSProperties
      }
    >
      {left}
      <div
        className="permission-split-pane__resizer"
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
      {right}
    </div>
  );
}
