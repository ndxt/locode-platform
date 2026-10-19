import * as React from 'react';
import { PanelRight, PictureInPicture2 } from 'lucide-react';

export const FLOATING_AUXILIARY_PANEL_MARGIN = 16;
export const FLOATING_AUXILIARY_PANEL_MIN_WIDTH = 360;
export const FLOATING_AUXILIARY_PANEL_MIN_HEIGHT = 320;

export interface FloatingAuxiliaryPanelBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface FloatingAuxiliaryPanelFrameProps {
  children: (headerActionsContainer: HTMLElement | null) => React.ReactNode;
  containerRef: React.RefObject<HTMLElement | null>;
  dockedWidth: number;
  floatable: boolean;
  floating: boolean;
  floatingBounds: FloatingAuxiliaryPanelBounds;
  visible?: boolean;
  label: string;
  popOutLabel: string;
  restoreDockLabel: string;
  onDockedResizeStart: (event: React.MouseEvent) => void;
  onFloatingBoundsCommit: (bounds: FloatingAuxiliaryPanelBounds) => void;
  onToggleFloating: () => void;
}

type ResizeDirection = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

interface ContainerSize {
  width: number;
  height: number;
}

interface ActivePointerInteraction {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startBounds: FloatingAuxiliaryPanelBounds;
  resizeDirection?: ResizeDirection | undefined;
  latestBounds: FloatingAuxiliaryPanelBounds;
  pendingBounds?: FloatingAuxiliaryPanelBounds | undefined;
  animationFrame?: number | undefined;
  captureTarget: HTMLElement;
  removeListeners: () => void;
  restoreDocumentState: () => void;
}

const RESIZE_HANDLES: Array<{ direction: ResizeDirection; className: string }> = [
  {
    direction: 'n',
    className: '-top-2 left-4 right-4 h-4 cursor-n-resize',
  },
  {
    direction: 'ne',
    className: '-right-2 -top-2 h-5 w-5 cursor-ne-resize',
  },
  {
    direction: 'e',
    className: '-right-2 bottom-4 top-4 w-4 cursor-e-resize',
  },
  {
    direction: 'se',
    className: '-bottom-2 -right-2 h-5 w-5 cursor-se-resize',
  },
  {
    direction: 's',
    className: '-bottom-2 left-4 right-4 h-4 cursor-s-resize',
  },
  {
    direction: 'sw',
    className: '-bottom-2 -left-2 h-5 w-5 cursor-sw-resize',
  },
  {
    direction: 'w',
    className: '-left-2 bottom-4 top-4 w-4 cursor-w-resize',
  },
  {
    direction: 'nw',
    className: '-left-2 -top-2 h-5 w-5 cursor-nw-resize',
  },
];

export function clampFloatingAuxiliaryPanelBounds(
  bounds: FloatingAuxiliaryPanelBounds,
  container: ContainerSize,
): FloatingAuxiliaryPanelBounds {
  const safeContainerWidth = finiteOr(container.width, 0);
  const safeContainerHeight = finiteOr(container.height, 0);
  const maxWidth =
    safeContainerWidth > 0
      ? Math.max(
          FLOATING_AUXILIARY_PANEL_MIN_WIDTH,
          safeContainerWidth - FLOATING_AUXILIARY_PANEL_MARGIN * 2,
        )
      : Number.POSITIVE_INFINITY;
  const maxHeight =
    safeContainerHeight > 0
      ? Math.max(
          FLOATING_AUXILIARY_PANEL_MIN_HEIGHT,
          safeContainerHeight - FLOATING_AUXILIARY_PANEL_MARGIN * 2,
        )
      : Number.POSITIVE_INFINITY;
  const width = clamp(
    finiteOr(bounds.width, FLOATING_AUXILIARY_PANEL_MIN_WIDTH),
    FLOATING_AUXILIARY_PANEL_MIN_WIDTH,
    maxWidth,
  );
  const height = clamp(
    finiteOr(bounds.height, FLOATING_AUXILIARY_PANEL_MIN_HEIGHT),
    FLOATING_AUXILIARY_PANEL_MIN_HEIGHT,
    maxHeight,
  );
  const maxX =
    safeContainerWidth > 0
      ? Math.max(
          FLOATING_AUXILIARY_PANEL_MARGIN,
          safeContainerWidth - width - FLOATING_AUXILIARY_PANEL_MARGIN,
        )
      : Math.max(FLOATING_AUXILIARY_PANEL_MARGIN, finiteOr(bounds.x, 0));
  const maxY =
    safeContainerHeight > 0
      ? Math.max(
          FLOATING_AUXILIARY_PANEL_MARGIN,
          safeContainerHeight - height - FLOATING_AUXILIARY_PANEL_MARGIN,
        )
      : Math.max(FLOATING_AUXILIARY_PANEL_MARGIN, finiteOr(bounds.y, 0));

  return {
    x: clamp(
      finiteOr(bounds.x, FLOATING_AUXILIARY_PANEL_MARGIN),
      FLOATING_AUXILIARY_PANEL_MARGIN,
      maxX,
    ),
    y: clamp(
      finiteOr(bounds.y, FLOATING_AUXILIARY_PANEL_MARGIN),
      FLOATING_AUXILIARY_PANEL_MARGIN,
      maxY,
    ),
    width,
    height,
  };
}

export function FloatingAuxiliaryPanelFrame({
  children,
  containerRef,
  dockedWidth,
  floatable,
  floating,
  floatingBounds,
  visible = true,
  label,
  popOutLabel,
  restoreDockLabel,
  onDockedResizeStart,
  onFloatingBoundsCommit,
  onToggleFloating,
}: FloatingAuxiliaryPanelFrameProps) {
  const titleId = React.useId();
  const [headerActionsContainer, setHeaderActionsContainer] = React.useState<HTMLDivElement | null>(
    null,
  );
  const frameRef = React.useRef<HTMLDivElement | null>(null);
  const interactionRef = React.useRef<ActivePointerInteraction | null>(null);
  const boundsRef = React.useRef(floatingBounds);
  const commitBoundsRef = React.useRef(onFloatingBoundsCommit);
  commitBoundsRef.current = onFloatingBoundsCommit;

  const applyBounds = React.useCallback((bounds: FloatingAuxiliaryPanelBounds) => {
    const frame = frameRef.current;
    if (!frame) return;
    frame.style.width = `${bounds.width}px`;
    frame.style.height = `${bounds.height}px`;
    frame.style.transform = `translate3d(${bounds.x}px, ${bounds.y}px, 0)`;
  }, []);

  const finishInteraction = React.useCallback(
    (commit: boolean) => {
      const interaction = interactionRef.current;
      if (!interaction) return;
      interactionRef.current = null;
      if (interaction.animationFrame !== undefined) {
        window.cancelAnimationFrame(interaction.animationFrame);
      }
      if (interaction.pendingBounds) interaction.latestBounds = interaction.pendingBounds;
      const finalBounds = clampFloatingAuxiliaryPanelBounds(
        commit ? interaction.latestBounds : interaction.startBounds,
        readContainerSize(containerRef.current),
      );
      boundsRef.current = finalBounds;
      applyBounds(finalBounds);
      interaction.removeListeners();
      interaction.restoreDocumentState();
      try {
        interaction.captureTarget.releasePointerCapture?.(interaction.pointerId);
      } catch {
        // The pointer may already have been released by the browser.
      }
      if (commit) commitBoundsRef.current(finalBounds);
    },
    [applyBounds, containerRef],
  );

  const startPointerInteraction = React.useCallback(
    (event: React.PointerEvent, resizeDirection?: ResizeDirection) => {
      if (!visible || !floating || event.button !== 0) return;
      if (
        !resizeDirection &&
        (event.target as HTMLElement).closest('button, input, select, textarea, a')
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      finishInteraction(false);
      const startBounds = clampFloatingAuxiliaryPanelBounds(
        boundsRef.current,
        readContainerSize(containerRef.current),
      );
      const restoreDocumentState = suspendDocumentInteractions(
        resizeDirection ? `${resizeDirection}-resize` : 'grabbing',
      );
      const captureTarget = event.currentTarget as HTMLElement;
      try {
        captureTarget.setPointerCapture?.(event.pointerId);
      } catch {
        // Document-level listeners below remain as a fallback for older browsers.
      }
      const handleDocumentPointerMove = (pointerEvent: PointerEvent) => {
        const interaction = interactionRef.current;
        if (!interaction || interaction.pointerId !== pointerEvent.pointerId) return;
        const containerSize = readContainerSize(containerRef.current);
        const deltaX = pointerEvent.clientX - interaction.startClientX;
        const deltaY = pointerEvent.clientY - interaction.startClientY;
        const nextBounds = interaction.resizeDirection
          ? resizeBounds(
              interaction.startBounds,
              interaction.resizeDirection,
              deltaX,
              deltaY,
              containerSize,
            )
          : clampFloatingAuxiliaryPanelBounds(
              {
                ...interaction.startBounds,
                x: interaction.startBounds.x + deltaX,
                y: interaction.startBounds.y + deltaY,
              },
              containerSize,
            );
        interaction.latestBounds = nextBounds;
        interaction.pendingBounds = nextBounds;
        if (interaction.animationFrame !== undefined) return;
        interaction.animationFrame = window.requestAnimationFrame(() => {
          const current = interactionRef.current;
          if (!current || current !== interaction) return;
          current.animationFrame = undefined;
          if (!current.pendingBounds) return;
          applyBounds(current.pendingBounds);
          current.pendingBounds = undefined;
        });
      };
      const handleDocumentPointerUp = (pointerEvent: PointerEvent) => {
        const interaction = interactionRef.current;
        if (!interaction || interaction.pointerId !== pointerEvent.pointerId) return;
        finishInteraction(true);
      };
      const handleDocumentPointerCancel = (pointerEvent: PointerEvent) => {
        const interaction = interactionRef.current;
        if (!interaction || interaction.pointerId !== pointerEvent.pointerId) return;
        finishInteraction(false);
      };
      const handleLostPointerCapture = (pointerEvent: PointerEvent) => {
        const interaction = interactionRef.current;
        if (!interaction || interaction.pointerId !== pointerEvent.pointerId) return;
        finishInteraction(false);
      };
      const handleWindowBlur = () => finishInteraction(false);
      const removeListeners = () => {
        document.removeEventListener('pointermove', handleDocumentPointerMove);
        document.removeEventListener('pointerup', handleDocumentPointerUp);
        document.removeEventListener('pointercancel', handleDocumentPointerCancel);
        captureTarget.removeEventListener('lostpointercapture', handleLostPointerCapture);
        window.removeEventListener('blur', handleWindowBlur);
      };
      interactionRef.current = {
        pointerId: event.pointerId,
        startClientX: event.clientX,
        startClientY: event.clientY,
        startBounds,
        resizeDirection,
        latestBounds: startBounds,
        captureTarget,
        removeListeners,
        restoreDocumentState,
      };
      document.addEventListener('pointermove', handleDocumentPointerMove);
      document.addEventListener('pointerup', handleDocumentPointerUp);
      document.addEventListener('pointercancel', handleDocumentPointerCancel);
      captureTarget.addEventListener('lostpointercapture', handleLostPointerCapture);
      window.addEventListener('blur', handleWindowBlur);
    },
    [applyBounds, containerRef, finishInteraction, floating, visible],
  );

  React.useLayoutEffect(() => {
    if (!visible || !floating || interactionRef.current) return;
    const nextBounds = clampFloatingAuxiliaryPanelBounds(
      floatingBounds,
      readContainerSize(containerRef.current),
    );
    boundsRef.current = nextBounds;
    applyBounds(nextBounds);
    if (!sameBounds(nextBounds, floatingBounds)) commitBoundsRef.current(nextBounds);
  }, [applyBounds, containerRef, floating, floatingBounds, visible]);

  React.useEffect(() => {
    if (!visible || !floating) return;
    const container = containerRef.current;
    const clampToContainer = () => {
      if (interactionRef.current) return;
      const nextBounds = clampFloatingAuxiliaryPanelBounds(
        boundsRef.current,
        readContainerSize(container),
      );
      if (sameBounds(nextBounds, boundsRef.current)) return;
      boundsRef.current = nextBounds;
      applyBounds(nextBounds);
      commitBoundsRef.current(nextBounds);
    };
    const resizeObserver =
      container && typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(clampToContainer)
        : undefined;
    if (container && resizeObserver) resizeObserver.observe(container);
    window.addEventListener('resize', clampToContainer);
    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('resize', clampToContainer);
    };
  }, [applyBounds, containerRef, floating, visible]);

  React.useEffect(() => {
    if (!visible) finishInteraction(false);
  }, [finishInteraction, visible]);

  React.useEffect(() => () => finishInteraction(false), [finishInteraction]);

  const frameStyle: React.CSSProperties = floating
    ? {
        width: floatingBounds.width,
        height: floatingBounds.height,
        transform: `translate3d(${floatingBounds.x}px, ${floatingBounds.y}px, 0)`,
        contain: 'layout',
        display: visible ? undefined : 'none',
      }
    : { width: dockedWidth, display: visible ? undefined : 'none' };

  return (
    <div
      ref={frameRef}
      aria-hidden={!visible}
      aria-labelledby={titleId}
      aria-modal={floating ? false : undefined}
      role={floating ? 'dialog' : 'complementary'}
      data-auxiliary-panel-mode={floating ? 'floating' : 'docked'}
      style={frameStyle}
      className={
        floating
          ? 'absolute left-0 top-0 z-[115] flex flex-col overflow-visible'
          : 'relative h-full min-w-0 shrink-0 flex flex-col border-l border-border-ide'
      }
    >
      <div
        className={
          floating
            ? 'flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border-ide bg-bg-panel shadow-2xl'
            : 'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden'
        }
      >
        {floatable ? (
          <div
            data-auxiliary-panel-drag-handle={floating ? 'true' : undefined}
            className={`h-8 shrink-0 flex items-center gap-2 border-b border-border-ide bg-bg-panel px-2 ${floating ? 'cursor-grab active:cursor-grabbing' : ''}`}
            style={{ touchAction: 'none' }}
            onPointerDown={(event) => startPointerInteraction(event)}
          >
            <button
              type="button"
              className="shrink-0 rounded p-1 text-text-secondary transition-colors hover:bg-bg-activity-bar hover:text-text-primary"
              aria-label={floating ? restoreDockLabel : popOutLabel}
              title={floating ? restoreDockLabel : popOutLabel}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={onToggleFloating}
            >
              {floating ? <PanelRight size={14} /> : <PictureInPicture2 size={14} />}
            </button>
            <h2
              id={titleId}
              className="min-w-0 flex-1 truncate text-[11px] font-semibold text-text-secondary"
            >
              {label}
            </h2>
            <div
              ref={setHeaderActionsContainer}
              data-auxiliary-panel-header-actions="true"
              className="ml-auto flex shrink-0 items-center"
              onPointerDown={(event) => event.stopPropagation()}
            />
          </div>
        ) : (
          <h2 id={titleId} className="sr-only">
            {label}
          </h2>
        )}

        <div className="flex-1 min-h-0 min-w-0 overflow-hidden">
          {children(floatable ? headerActionsContainer : null)}
        </div>
      </div>

      {floating
        ? RESIZE_HANDLES.map(({ direction, className }) => (
            <div
              key={direction}
              aria-hidden="true"
              data-auxiliary-panel-resize={direction}
              className={`absolute z-20 ${className}`}
              style={{ touchAction: 'none' }}
              onPointerDown={(event) => startPointerInteraction(event, direction)}
            />
          ))
        : null}

      {!floating ? (
        <div
          data-auxiliary-panel-docked-resize="true"
          className="absolute left-0 top-0 bottom-0 w-1 -ml-[2px] cursor-col-resize hover:bg-primary z-20 transition-colors"
          onMouseDown={onDockedResizeStart}
        />
      ) : null}
    </div>
  );
}

function resizeBounds(
  start: FloatingAuxiliaryPanelBounds,
  direction: ResizeDirection,
  deltaX: number,
  deltaY: number,
  container: ContainerSize,
): FloatingAuxiliaryPanelBounds {
  const right = start.x + start.width;
  const bottom = start.y + start.height;
  let left = start.x;
  let top = start.y;
  let nextRight = right;
  let nextBottom = bottom;

  if (direction.includes('w')) {
    left = clamp(
      start.x + deltaX,
      FLOATING_AUXILIARY_PANEL_MARGIN,
      right - FLOATING_AUXILIARY_PANEL_MIN_WIDTH,
    );
  }
  if (direction.includes('e')) {
    nextRight = clamp(
      right + deltaX,
      left + FLOATING_AUXILIARY_PANEL_MIN_WIDTH,
      Math.max(
        left + FLOATING_AUXILIARY_PANEL_MIN_WIDTH,
        container.width - FLOATING_AUXILIARY_PANEL_MARGIN,
      ),
    );
  }
  if (direction.includes('n')) {
    top = clamp(
      start.y + deltaY,
      FLOATING_AUXILIARY_PANEL_MARGIN,
      bottom - FLOATING_AUXILIARY_PANEL_MIN_HEIGHT,
    );
  }
  if (direction.includes('s')) {
    nextBottom = clamp(
      bottom + deltaY,
      top + FLOATING_AUXILIARY_PANEL_MIN_HEIGHT,
      Math.max(
        top + FLOATING_AUXILIARY_PANEL_MIN_HEIGHT,
        container.height - FLOATING_AUXILIARY_PANEL_MARGIN,
      ),
    );
  }

  return clampFloatingAuxiliaryPanelBounds(
    {
      x: left,
      y: top,
      width: nextRight - left,
      height: nextBottom - top,
    },
    container,
  );
}

function readContainerSize(element: HTMLElement | null): ContainerSize {
  if (!element) return { width: 0, height: 0 };
  const rect = element.getBoundingClientRect();
  return {
    width: rect.width || element.clientWidth,
    height: rect.height || element.clientHeight,
  };
}

function suspendDocumentInteractions(cursor: string): () => void {
  const previousCursor = document.body.style.cursor;
  const previousUserSelect = document.body.style.userSelect;
  const iframePointerEvents = new Map<HTMLIFrameElement, string>();
  document.querySelectorAll('iframe').forEach((iframe) => {
    iframePointerEvents.set(iframe, iframe.style.pointerEvents);
    iframe.style.pointerEvents = 'none';
  });
  document.body.style.cursor = cursor;
  document.body.style.userSelect = 'none';
  return () => {
    document.body.style.cursor = previousCursor;
    document.body.style.userSelect = previousUserSelect;
    iframePointerEvents.forEach((pointerEvents, iframe) => {
      iframe.style.pointerEvents = pointerEvents;
    });
  };
}

function sameBounds(
  left: FloatingAuxiliaryPanelBounds,
  right: FloatingAuxiliaryPanelBounds,
): boolean {
  return (
    left.x === right.x &&
    left.y === right.y &&
    left.width === right.width &&
    left.height === right.height
  );
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}
