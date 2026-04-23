import React, { createContext, useContext, useState } from 'react';
import { createPortal } from 'react-dom';
import { startDocumentResize } from '../hooks/useResize';

export interface PanelSidecarResizeState {
  sizes: Record<string, number>;
  onSizeChange: (key: string, size: number) => void;
  minSize?: number | undefined;
  maxSize?: number | undefined;
}

interface PanelSidecarContextValue {
  host: HTMLDivElement | null;
  resize?: PanelSidecarResizeState | undefined;
}

const PanelSidecarContext = createContext<PanelSidecarContextValue | null>(null);

export function PanelSidecarProvider({
  children,
  resize,
}: {
  children: React.ReactNode;
  resize?: PanelSidecarResizeState | undefined;
}) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);

  return (
    <PanelSidecarContext.Provider value={{ host, ...(resize ? { resize } : {}) }}>
      {children}
      <div
        ref={setHost}
        className="pointer-events-none absolute left-full inset-y-0 z-[110]"
        data-testid="panel-sidecar-host"
      />
    </PanelSidecarContext.Provider>
  );
}

export interface PanelSidecarPortalProps {
  children: React.ReactNode;
  className?: string | undefined;
  testId?: string | undefined;
  width: string;
  maxWidth?: string | undefined;
  resizeKey?: string | undefined;
  defaultResizeWidth?: number | undefined;
  minResizeWidth?: number | undefined;
  maxResizeWidth?: number | undefined;
  resizable?: boolean | undefined;
}

export function PanelSidecarPortal({
  children,
  className,
  testId,
  width,
  maxWidth,
  resizeKey,
  defaultResizeWidth,
  minResizeWidth,
  maxResizeWidth,
  resizable = true,
}: PanelSidecarPortalProps) {
  const context = useContext(PanelSidecarContext);
  const host = context?.host;
  const resize = context?.resize;
  const resizeCleanupRef = React.useRef<(() => void) | null>(null);

  React.useEffect(
    () => () => {
      resizeCleanupRef.current?.();
      resizeCleanupRef.current = null;
    },
    [],
  );

  if (!host) {
    return null;
  }

  const resizeEnabled = Boolean(resizable && resize && resizeKey && defaultResizeWidth);
  const resolvedMinResizeWidth = minResizeWidth ?? resize?.minSize ?? 280;
  const resolvedMaxResizeWidth = maxResizeWidth ?? resize?.maxSize ?? 960;
  const fallbackResizeWidth = defaultResizeWidth
    ? Math.min(Math.max(defaultResizeWidth, resolvedMinResizeWidth), resolvedMaxResizeWidth)
    : undefined;
  const resolvedResizeWidth =
    resizeEnabled && resizeKey && fallbackResizeWidth
      ? Math.min(
          Math.max(resize?.sizes[resizeKey] ?? fallbackResizeWidth, resolvedMinResizeWidth),
          resolvedMaxResizeWidth,
        )
      : undefined;
  const resolvedWidth = resolvedResizeWidth ? `${resolvedResizeWidth}px` : width;

  const handleResizeMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!resize || !resizeKey || !resolvedResizeWidth) {
      return;
    }
    resizeCleanupRef.current?.();
    const cleanup = startDocumentResize({
      event,
      direction: 'horizontal',
      startSize: resolvedResizeWidth,
      minSize: resolvedMinResizeWidth,
      maxSize: resolvedMaxResizeWidth,
      onResize: (nextSize) => resize.onSizeChange(resizeKey, nextSize),
      onResizeEnd: () => {
        if (resizeCleanupRef.current === cleanup) {
          resizeCleanupRef.current = null;
        }
      },
    });
    resizeCleanupRef.current = cleanup;
  };

  return createPortal(
    <div
      {...(testId ? { 'data-testid': testId } : {})}
      className={`pointer-events-auto relative h-full bg-bg-panel border-l border-r border-border-ide/60 dark:border-white/10 shadow-[8px_0_24px_rgba(0,0,0,0.15)] dark:shadow-[-8px_0_32px_rgba(0,0,0,0.6)] flex flex-col animate-in slide-in-from-left-4 duration-200 ${className ?? ''}`}
      style={{
        width: resolvedWidth,
        ...(maxWidth ? { maxWidth } : {}),
      }}
    >
      {children}
      {resizeEnabled ? (
        <div
          data-testid={testId ? `${testId}-resize-handle` : 'panel-sidecar-resize-handle'}
          className="absolute right-0 top-0 bottom-0 z-30 w-1 cursor-col-resize hover:bg-primary transition-colors"
          onMouseDown={handleResizeMouseDown}
        />
      ) : null}
    </div>,
    host,
  );
}
