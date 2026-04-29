import { Children, useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';

interface DictionarySplitPaneProps {
  children: ReactNode;
  defaultLeftWidth?: number;
  minLeftWidth?: number;
  minRightWidth?: number;
  className?: string;
  resizerLabel?: string;
}

export function DictionarySplitPane({
  children,
  defaultLeftWidth = 520,
  minLeftWidth = 380,
  minRightWidth = 620,
  className,
  resizerLabel = '调整左右区域宽度',
}: DictionarySplitPaneProps) {
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const [leftWidth, setLeftWidth] = useState(defaultLeftWidth);
  const [isResizing, setIsResizing] = useState(false);
  const panes = Children.toArray(children);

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
      className={`dictionary-split-pane ${
        isResizing ? 'dictionary-split-pane--resizing' : ''
      } ${className ?? ''}`}
      style={
        {
          '--dictionary-split-left-width': `${leftWidth}px`,
          '--dictionary-split-left-min': `${minLeftWidth}px`,
          '--dictionary-split-right-min': `${minRightWidth}px`,
        } as CSSProperties
      }
    >
      {panes[0]}
      <div
        className="dictionary-split-pane__resizer"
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
