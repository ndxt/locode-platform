import React from 'react';
import { ArrowDown, ArrowUp, Copy, GripVertical, Trash2 } from 'lucide-react';
import type {
  CanvasRendererHostRuntime,
  CanvasRendererRenderContext,
} from '@shenbi/editor-plugin-api';
import { CanvasSurface } from '../canvas/CanvasSurface';
import { DEVICE_FRAME_PADDING, DEVICE_PRESETS, STAGE_MIN_HEIGHT } from '../canvas/constants';
import type { CanvasDropIndicator } from '../canvas/drop-indicator';
import type { CanvasDropTarget, CanvasSurfaceHandle, CanvasToolMode } from '../canvas/types';
import { buildPageMinimapModel } from '../canvas/page-minimap-model';
import { useCanvasDragDrop } from '../hooks/useCanvasDragDrop';
import { useCanvasPan } from '../hooks/useCanvasPan';
import { useCanvasZoom } from '../hooks/useCanvasZoom';
import { SelectionOverlay, type SelectionOverlayAction } from './SelectionOverlay';
import { CanvasToolRail } from './CanvasToolRail';
import { CanvasZoomHud } from './CanvasZoomHud';
import { DevicePreviewBar } from './DevicePreviewBar';
import { PageDebugRuntimeProvider } from '../context/pageDebugRuntimeContext';
import { usePageDebugStore } from '../store/pageDebugStore';

export type PageCanvasRendererProps = CanvasRendererRenderContext;

const BACKGROUND_CLICK_MOVE_TOLERANCE = 4;
const DEFAULT_APPLICATIONS_RUNTIME_BASE = '/locode/v2/applications';
const CANVAS_CONTROL_SELECTOR = [
  '.canvas-tool-rail',
  '.canvas-zoom-hud',
  '.device-preview-bar',
  '.selection-overlay',
].join(',');

type ImportMetaWithRuntimeEnv = ImportMeta & {
  env?: {
    VITE_APPLICATIONS_RUNTIME_BASE?: string | undefined;
  };
};

interface DropIndicatorOverlayProps {
  indicator: CanvasDropIndicator | null;
}

function DropIndicatorOverlay({ indicator }: DropIndicatorOverlayProps) {
  if (!indicator) {
    return null;
  }

  const indicatorHeight = indicator.variant === 'line' ? 2 : Math.max(indicator.height, 24);

  return (
    <div
      className={`canvas-drop-indicator canvas-drop-indicator--${indicator.variant}`}
      style={{
        top: indicator.top,
        left: indicator.left,
        width: indicator.width,
        height: indicatorHeight,
      }}
    />
  );
}

function isNodeTarget(target: EventTarget | null): target is Node {
  return Boolean(target) && typeof (target as Node).nodeType === 'number';
}

function isElementTarget(target: EventTarget | null): target is Element {
  return (
    Boolean(target) &&
    typeof (target as Node).nodeType === 'number' &&
    (target as Node).nodeType === 1 &&
    typeof (target as Element).closest === 'function'
  );
}

function isPrimaryPointerButton(event: React.PointerEvent<HTMLElement>): boolean {
  const button = event.button;
  return button === 0 || button === undefined;
}

function getApplicationsRuntimeBase(): string {
  const configuredBase = (
    import.meta as ImportMetaWithRuntimeEnv
  ).env?.VITE_APPLICATIONS_RUNTIME_BASE?.trim();
  return configuredBase || DEFAULT_APPLICATIONS_RUNTIME_BASE;
}

export function buildApplicationsRuntimeUrl(pageId: string): string {
  const currentParams = new URLSearchParams(window.location.search);
  const applicationId =
    currentParams.get('applicationId')?.trim() || currentParams.get('id')?.trim() || undefined;
  const unit = currentParams.get('unit')?.trim();
  const token = currentParams.get('token')?.trim();
  const base = getApplicationsRuntimeBase();
  const baseWithSlash = base.endsWith('/') ? base : `${base}/`;
  const route = applicationId
    ? `/app/${encodeURIComponent(applicationId)}/page/${encodeURIComponent(pageId)}`
    : `/page/${encodeURIComponent(pageId)}`;
  const url = new URL(baseWithSlash, window.location.origin);
  const params = new URLSearchParams();
  if (unit) {
    params.set('unit', unit);
  }
  if (token) {
    params.set('token', token);
  }
  const query = params.toString();
  url.search = '';
  url.hash = query ? `${route}?${query}` : route;
  return url.toString();
}

function hasPointerMovedBeyondThreshold(
  event: React.PointerEvent<HTMLElement>,
  startX: number,
  startY: number,
): boolean {
  return (
    Math.abs(event.clientX - startX) > BACKGROUND_CLICK_MOVE_TOLERANCE ||
    Math.abs(event.clientY - startY) > BACKGROUND_CLICK_MOVE_TOLERANCE
  );
}

export function PageCanvasRenderer(props: PageCanvasRendererProps) {
  const { surface, canvasHost, file } = props;
  const {
    children,
    renderMode = 'direct',
    theme = 'light',
    readOnly: canvasReadOnly = false,
    debugActive = false,
    debugRunEpoch = 0,
  } = surface;
  const { selection, editing, overlay, interaction } = canvasHost;
  const {
    selectedNodeSchemaId,
    selectedOverlayNodeSchemaId,
    selectedNodeTreeId,
    hoveredNodeSchemaId,
    breadcrumbItems,
    onBreadcrumbSelect,
    onBreadcrumbHover,
    onDeselectNode,
  } = selection;
  const {
    canDropInsideNode,
    onInsertComponent,
    onMoveSelectedNode,
    canDeleteSelectedNode,
    canDuplicateSelectedNode,
    canMoveSelectedNodeUp,
    canMoveSelectedNodeDown,
  } = editing;
  const {
    selectionActions: externalOverlayActions,
    cursorClassName: externalCursorClassName,
    onSurfaceReady: onCanvasSurfaceReady,
    onContextMenu: onCanvasContextMenu,
  } = overlay;
  const {
    activeTool: externalCanvasTool,
    setActiveTool: externalSetActiveCanvasTool,
    onRuntimeReady: onCanvasRuntimeReady,
  } = interaction;

  // Debug paused state from store
  const activeFileId = (file as { id?: string } | undefined)?.id ?? '';
  const debugPaused = usePageDebugStore((state) =>
    Boolean(activeFileId && state.files[activeFileId]?.currentPauseFrame),
  );
  const debugPauseActionKey = usePageDebugStore((state) =>
    activeFileId ? (state.files[activeFileId]?.currentActionKey ?? null) : null,
  );
  const handleOpenRuntimePage = React.useCallback(() => {
    if (!activeFileId) {
      return;
    }
    window.open(buildApplicationsRuntimeUrl(activeFileId), '_blank', 'noopener,noreferrer');
  }, [activeFileId]);

  const [canvasSurface, setCanvasSurface] = React.useState<CanvasSurfaceHandle | null>(null);
  const canvasScrollRef = React.useRef<HTMLElement | null>(null);
  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const [localCanvasTool, setLocalCanvasTool] = React.useState<CanvasToolMode>('select');
  const activeCanvasTool = (externalCanvasTool as CanvasToolMode | undefined) ?? localCanvasTool;
  const setActiveCanvasTool =
    (externalSetActiveCanvasTool as ((mode: CanvasToolMode) => void) | undefined) ??
    setLocalCanvasTool;
  const [activeDeviceId, setActiveDeviceId] = React.useState('desktop');
  const fallbackDevice = DEVICE_PRESETS[DEVICE_PRESETS.length - 1]!;
  const activeDevice = React.useMemo(
    () => DEVICE_PRESETS.find((device) => device.id === activeDeviceId) ?? fallbackDevice,
    [activeDeviceId, fallbackDevice],
  );
  const [customStageWidth, setCustomStageWidth] = React.useState<number | null>(null);
  const stageWidth = customStageWidth ?? activeDevice.width;
  const [showDeviceFrame, setShowDeviceFrame] = React.useState(false);
  const [debugVisualActive, setDebugVisualActive] = React.useState(debugActive);

  React.useEffect(() => {
    if (debugActive) {
      setDebugVisualActive(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setDebugVisualActive(false);
    }, 300);
    return () => {
      window.clearTimeout(timer);
    };
  }, [debugActive]);

  // Build viewport class: amber for running, red for paused
  const stageViewportDebugClass = debugVisualActive
    ? debugPaused
      ? ' stage-viewport--debug-paused'
      : ' stage-viewport--debug'
    : '';
  const stageViewportExitClass =
    !debugActive && debugVisualActive ? ' stage-viewport--debug-exit' : '';
  const stageViewportClassName = `relative z-10 stage-viewport rounded-sm overflow-hidden border border-border-ide${stageViewportDebugClass}${stageViewportExitClass}`;

  // Debug indicator badge
  const stageDebugIndicator = debugVisualActive ? (
    <div
      className={`stage-debug-indicator${debugPaused ? ' stage-debug-indicator--paused' : ''}${debugActive ? '' : ' stage-debug-indicator--exit'}`}
      aria-label={debugPaused ? 'Debug Paused' : 'Debug Running'}
    >
      <span className="stage-debug-indicator__dot" />
      <span>{debugPaused ? 'PAUSED' : 'DEBUG RUNNING'}</span>
      <span className="stage-debug-indicator__epoch">#{debugRunEpoch}</span>
    </div>
  ) : null;

  // Pause overlay (shown when breakpoint is hit)
  const stagePauseOverlay =
    debugActive && debugPaused ? (
      <div className="stage-pause-overlay">
        <div className="stage-pause-overlay__card">
          <div className="stage-pause-overlay__title">⏸ Paused on Breakpoint</div>
          {debugPauseActionKey ? (
            <div className="stage-pause-overlay__scope">{debugPauseActionKey}</div>
          ) : null}
        </div>
      </div>
    ) : null;

  const runtimeChildren = React.useMemo(
    () => (
      <PageDebugRuntimeProvider value={{ debugActive, debugRunEpoch }}>
        {children}
      </PageDebugRuntimeProvider>
    ),
    [children, debugActive, debugRunEpoch],
  );
  const surfaceRuntimeChildren = React.useMemo(
    () => <React.Fragment key={`page-runtime-${debugRunEpoch}`}>{runtimeChildren}</React.Fragment>,
    [debugRunEpoch, runtimeChildren],
  );

  const zoom = useCanvasZoom({
    canvasScrollRef,
    stageRef,
    canvasSurface,
    stageWidth,
    selectedNodeSchemaId,
  });
  const pan = useCanvasPan({
    canvasScrollRef,
    canvasSurface,
    activeCanvasTool,
    syncCanvasViewportState: zoom.syncCanvasViewportState,
    closeZoomMenu: () => zoom.setZoomMenuState({ open: false }),
  });
  const dragDrop = useCanvasDragDrop({
    stageRef,
    canvasSurface,
    canvasScale: zoom.canvasScale,
    stageWidth,
    stageContentHeightRef: zoom.stageContentHeightRef,
    activeCanvasTool,
    canvasReadOnly,
    selectedNodeSchemaId,
    selectedNodeTreeId,
    canCanvasDropInsideNode: canDropInsideNode,
    onCanvasInsertComponent: onInsertComponent as
      | ((componentType: string, target: CanvasDropTarget) => void)
      | undefined,
    onCanvasMoveSelectedNode: onMoveSelectedNode as
      | ((target: CanvasDropTarget) => void)
      | undefined,
  });

  const {
    canvasScale,
    canvasViewportState,
    stageContentHeight,
    canvasWorkspaceWidth,
    canvasWorkspaceHeight,
    canvasStageLeft,
    canvasStageTop: canvasWorkspaceStageTop,
    zoomMenuState,
    setZoomMenuState,
    zoomMenuRef,
    canvasChromeRef,
    updateCanvasScalePreset,
    fitCanvasToViewport,
  } = zoom;
  const {
    isSpacePressed,
    isCanvasPanning,
    handleCanvasPointerDown,
    handleCanvasPointerMove,
    handleCanvasPointerUp,
  } = pan;
  const {
    canvasDragSession,
    canvasDropIndicator,
    canvasDropCandidates,
    activeDropCandidateId,
    canvasDragPreview,
    isSelectedNodeDragging,
    clearCanvasDragState,
    handleCanvasDragOver,
    handleCanvasDragLeave,
    handleCanvasDrop,
    handleSelectedDragStart,
    handleSelectedPointerDown,
    handleCanvasDropCandidateHover,
  } = dragDrop;

  React.useEffect(() => {
    onCanvasSurfaceReady?.(canvasSurface);
  }, [canvasSurface, onCanvasSurfaceReady]);

  // 打开/切换页面文件后自动执行「适应画布」（与工具栏 Fit View / 命令 canvas.fitView 一致），
  // 避免每次手动点选或按 Shift+1。延后一帧并短延迟：等 scroll 容器有尺寸且 iframe 内容高度同步后再算缩放。
  React.useEffect(() => {
    if (!activeFileId || !canvasSurface) {
      return;
    }
    let cancelled = false;
    const runFit = () => {
      if (!cancelled) {
        fitCanvasToViewport();
      }
    };
    const rafId = requestAnimationFrame(() => {
      requestAnimationFrame(runFit);
    });
    const timerId = window.setTimeout(runFit, 150);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [activeFileId, canvasSurface, fitCanvasToViewport]);

  // Use refs so the runtime object identity stays stable across renders.
  // This prevents a render loop: runtime changes → useEffect fires →
  // setCanvasRuntime in AppShell → re-render → new runtime → loop.
  const zoomRef = React.useRef(zoom);
  zoomRef.current = zoom;
  const canvasScaleRef = React.useRef(canvasScale);
  canvasScaleRef.current = canvasScale;
  const dragDropRef = React.useRef(dragDrop);
  dragDropRef.current = dragDrop;
  const isSpacePressedRef = React.useRef(isSpacePressed);
  isSpacePressedRef.current = isSpacePressed;
  const isCanvasPanningRef = React.useRef(isCanvasPanning);
  isCanvasPanningRef.current = isCanvasPanning;
  const canvasDragSessionRef = React.useRef(canvasDragSession);
  canvasDragSessionRef.current = canvasDragSession;
  const backgroundPointerRef = React.useRef<{
    pointerId: number | undefined;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);

  const isCanvasBackgroundPointerTarget = React.useCallback(
    (target: EventTarget | null) => {
      if (!isNodeTarget(target)) {
        return false;
      }
      if (canvasSurface?.hostElement?.contains(target)) {
        return false;
      }
      if (isElementTarget(target) && target.closest(CANVAS_CONTROL_SELECTOR)) {
        return false;
      }
      return true;
    },
    [canvasSurface],
  );

  const canTrackCanvasBackgroundPointer = React.useCallback(
    (event: React.PointerEvent<HTMLElement>) =>
      Boolean(onDeselectNode) &&
      !debugActive &&
      isPrimaryPointerButton(event) &&
      activeCanvasTool !== 'pan' &&
      !isSpacePressed &&
      !isCanvasPanning &&
      !canvasDragSession &&
      isCanvasBackgroundPointerTarget(event.target),
    [
      activeCanvasTool,
      canvasDragSession,
      debugActive,
      isCanvasBackgroundPointerTarget,
      isCanvasPanning,
      isSpacePressed,
      onDeselectNode,
    ],
  );

  const handleCanvasMainPointerDown = React.useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      handleCanvasPointerDown(event);
      if (!canTrackCanvasBackgroundPointer(event)) {
        backgroundPointerRef.current = null;
        return;
      }
      backgroundPointerRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        moved: false,
      };
    },
    [canTrackCanvasBackgroundPointer, handleCanvasPointerDown],
  );

  const handleCanvasMainPointerMove = React.useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      handleCanvasPointerMove(event);
      const session = backgroundPointerRef.current;
      if (!session || session.pointerId !== event.pointerId || session.moved) {
        return;
      }
      if (hasPointerMovedBeyondThreshold(event, session.startX, session.startY)) {
        session.moved = true;
      }
    },
    [handleCanvasPointerMove],
  );

  const handleCanvasMainPointerUp = React.useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      handleCanvasPointerUp(event);
      const session = backgroundPointerRef.current;
      backgroundPointerRef.current = null;
      if (
        !session ||
        session.pointerId !== event.pointerId ||
        session.moved ||
        hasPointerMovedBeyondThreshold(event, session.startX, session.startY)
      ) {
        return;
      }
      if (
        activeCanvasTool === 'pan' ||
        isSpacePressedRef.current ||
        isCanvasPanningRef.current ||
        canvasDragSessionRef.current ||
        !isCanvasBackgroundPointerTarget(event.target)
      ) {
        return;
      }
      onDeselectNode?.();
    },
    [activeCanvasTool, handleCanvasPointerUp, isCanvasBackgroundPointerTarget, onDeselectNode],
  );

  const handleCanvasMainPointerCancel = React.useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      backgroundPointerRef.current = null;
      handleCanvasPointerUp(event);
    },
    [handleCanvasPointerUp],
  );

  const runtime = React.useMemo<CanvasRendererHostRuntime>(
    () => ({
      zoomIn: () => zoomRef.current.zoomCanvasIn(),
      zoomOut: () => zoomRef.current.zoomCanvasOut(),
      resetZoom: () => zoomRef.current.resetCanvasZoom(),
      fitCanvas: () => zoomRef.current.fitCanvasToViewport(),
      centerCanvas: () => zoomRef.current.centerCanvasStage(),
      focusSelection: () => zoomRef.current.focusCanvasSelection(),
      getScale: () => canvasScaleRef.current,
      startSidebarDragComponent: (componentType: string) => {
        dragDropRef.current.handleSidebarStartDragComponent?.(componentType);
      },
      startSidebarPointerDragComponent: (request) =>
        dragDropRef.current.handleSidebarStartPointerDragComponent?.(request) ?? false,
      endSidebarDragComponent: () => dragDropRef.current.handleSidebarEndDragComponent(),
      isSpacePanActive: () => isSpacePressedRef.current,
      isCanvasPanning: () => isCanvasPanningRef.current,
      hasCanvasDragSession: () => Boolean(canvasDragSessionRef.current),
    }),
    [],
  );

  const onCanvasRuntimeReadyRef = React.useRef(onCanvasRuntimeReady);
  onCanvasRuntimeReadyRef.current = onCanvasRuntimeReady;

  React.useEffect(() => {
    onCanvasRuntimeReadyRef.current?.(runtime);
    return () => {
      onCanvasRuntimeReadyRef.current?.(null);
    };
  }, [runtime]);

  const canvasCursorClassName =
    externalCursorClassName ??
    (isCanvasPanning
      ? 'cursor-grabbing'
      : isSpacePressed || activeCanvasTool === 'pan'
        ? 'canvas-cursor-grab'
        : 'cursor-default');
  const canFocusCanvasSelection = Boolean(selectedNodeSchemaId && canvasSurface);
  const selectionOverlayActions = React.useMemo(() => {
    if (externalOverlayActions) {
      return externalOverlayActions.map<SelectionOverlayAction>((action) => ({
        id: action.id,
        title: action.title,
        icon: action.icon ?? null,
        ...(action.disabled !== undefined ? { disabled: action.disabled } : {}),
        onRun: action.onRun ?? (() => undefined),
      }));
    }

    const actions: SelectionOverlayAction[] = [];
    if (canDuplicateSelectedNode !== false) {
      actions.push({
        id: 'canvas.duplicateSelectedNode',
        title: 'Duplicate',
        icon: <Copy size={12} />,
        onRun: () => undefined,
      });
    }
    if (canMoveSelectedNodeUp !== false) {
      actions.push({
        id: 'canvas.moveSelectedNodeUp',
        title: 'Move Up',
        icon: <ArrowUp size={12} />,
        onRun: () => undefined,
      });
    }
    if (canMoveSelectedNodeDown !== false) {
      actions.push({
        id: 'canvas.moveSelectedNodeDown',
        title: 'Move Down',
        icon: <ArrowDown size={12} />,
        onRun: () => undefined,
      });
    }
    if (canDeleteSelectedNode !== false) {
      actions.push({
        id: 'canvas.deleteSelectedNode',
        title: 'Delete',
        icon: <Trash2 size={12} />,
        onRun: () => undefined,
      });
    }
    return actions;
  }, [
    canDeleteSelectedNode,
    canDuplicateSelectedNode,
    canMoveSelectedNodeDown,
    canMoveSelectedNodeUp,
    externalOverlayActions,
  ]);

  const framePad =
    showDeviceFrame && activeDevice.frame ? DEVICE_FRAME_PADDING[activeDevice.frame] : undefined;
  const framePadH = framePad ? framePad[1] + framePad[3] : 0;
  const framePadV = framePad ? framePad[0] + framePad[2] : 0;
  const stageViewportHeight = Math.max(stageContentHeight, STAGE_MIN_HEIGHT);
  const minimapModel = React.useMemo(
    () =>
      buildPageMinimapModel({
        viewportState: canvasViewportState,
        canvasScale,
        stageWidth,
        stageHeight: stageViewportHeight,
        stageLeft: canvasStageLeft,
        stageTop: canvasWorkspaceStageTop,
      }),
    [
      canvasScale,
      canvasStageLeft,
      canvasViewportState,
      stageContentHeight,
      stageViewportHeight,
      stageWidth,
      canvasWorkspaceStageTop,
    ],
  );
  const alternateDropCandidates = React.useMemo(
    () => canvasDropCandidates.filter((candidate) => candidate.id !== activeDropCandidateId),
    [activeDropCandidateId, canvasDropCandidates],
  );

  return (
    <div className="relative flex flex-1 min-h-0 flex-col">
      <div ref={canvasChromeRef} className="canvas-toolbar-layer">
        <CanvasToolRail
          activeTool={activeCanvasTool}
          spacePanActive={isSpacePressed}
          focusSelectionDisabled={!canFocusCanvasSelection}
          onSelectTool={() => setActiveCanvasTool('select')}
          onPanTool={() => setActiveCanvasTool('pan')}
          onFit={() => fitCanvasToViewport()}
          onCenter={() => zoom.centerCanvasStage()}
          onFocusSelection={() => zoom.focusCanvasSelection()}
        />
        <CanvasZoomHud
          scale={canvasScale}
          minimapModel={minimapModel}
          menuOpen={zoomMenuState.open}
          menuRef={zoomMenuRef}
          onZoomOut={() => zoom.zoomCanvasOut()}
          onZoomIn={() => zoom.zoomCanvasIn()}
          onToggleMenu={() => setZoomMenuState((current) => ({ open: !current.open }))}
          onSelectScale={(nextScale) => {
            updateCanvasScalePreset(nextScale);
          }}
          onFit={() => {
            fitCanvasToViewport();
            setZoomMenuState({ open: false });
          }}
        />
      </div>
      <main
        data-shenbi-shortcut-area="canvas"
        ref={(node) => {
          canvasScrollRef.current = node;
        }}
        className={`flex-1 overflow-auto scrollbar-hide relative canvas-grid ${canvasCursorClassName}`}
        onContextMenu={onCanvasContextMenu}
        onPointerDown={handleCanvasMainPointerDown}
        onPointerMove={handleCanvasMainPointerMove}
        onPointerUp={handleCanvasMainPointerUp}
        onPointerCancel={handleCanvasMainPointerCancel}
        onDragOver={handleCanvasDragOver}
        onDrop={handleCanvasDrop}
        onDragLeave={handleCanvasDragLeave}
      >
        <div
          className="relative"
          style={{
            width: `${canvasWorkspaceWidth}px`,
            height: `${canvasWorkspaceHeight}px`,
            minWidth: `${canvasWorkspaceWidth}px`,
            minHeight: `${canvasWorkspaceHeight}px`,
          }}
        >
          <div
            ref={stageRef}
            className="absolute"
            style={{
              left: `${canvasStageLeft}px`,
              top: `${canvasWorkspaceStageTop}px`,
              width: `${stageWidth + framePadH}px`,
              minHeight: `${STAGE_MIN_HEIGHT + framePadV}px`,
              transform: `translate3d(0, 0, 0) scale(${canvasScale})`,
              transformOrigin: 'top left',
              willChange: 'transform',
              backfaceVisibility: 'hidden',
            }}
          >
            {framePad ? (
              <div className={`device-frame device-frame--${activeDevice.frame}`}>
                <div
                  className={stageViewportClassName}
                  style={{
                    width: `${stageWidth}px`,
                    minHeight: `${STAGE_MIN_HEIGHT}px`,
                    height: `${stageViewportHeight}px`,
                  }}
                >
                  {stageDebugIndicator}
                  {stagePauseOverlay}
                  <CanvasSurface
                    mode={renderMode}
                    themeClassName={`theme-${theme}`}
                    pointerEventsDisabled={Boolean(canvasDragSession)}
                    onReady={setCanvasSurface}
                  >
                    {surfaceRuntimeChildren}
                  </CanvasSurface>
                  <DropIndicatorOverlay indicator={canvasDropIndicator} />
                </div>
              </div>
            ) : (
              <div
                className={stageViewportClassName}
                style={{
                  width: `${stageWidth}px`,
                  minHeight: `${STAGE_MIN_HEIGHT}px`,
                  height: `${stageViewportHeight}px`,
                }}
              >
                {stageDebugIndicator}
                {stagePauseOverlay}
                <CanvasSurface
                  mode={renderMode}
                  themeClassName={`theme-${theme}`}
                  pointerEventsDisabled={Boolean(canvasDragSession)}
                  onReady={setCanvasSurface}
                >
                  {surfaceRuntimeChildren}
                </CanvasSurface>
                <DropIndicatorOverlay indicator={canvasDropIndicator} />
              </div>
            )}
          </div>

          <div
            className="absolute"
            style={{
              left: `${canvasStageLeft + (framePad ? framePad[3] * canvasScale : 0)}px`,
              top: `${canvasWorkspaceStageTop + (framePad ? framePad[0] * canvasScale : 0)}px`,
              width: `${stageWidth * canvasScale}px`,
              height: `${stageViewportHeight * canvasScale}px`,
              pointerEvents: 'none',
              zIndex: 20,
            }}
          >
            {!debugActive && (
              <SelectionOverlay
                surface={canvasSurface}
                selectedNodeSchemaId={selectedNodeSchemaId}
                selectedOverlayNodeSchemaId={selectedOverlayNodeSchemaId}
                externalHoverNodeSchemaId={
                  activeCanvasTool === 'pan' ? undefined : hoveredNodeSchemaId
                }
                ancestorItems={breadcrumbItems}
                actions={selectionOverlayActions}
                onSelectAncestor={onBreadcrumbSelect}
                onHoverAncestor={onBreadcrumbHover}
                hoverEnabled={activeCanvasTool !== 'pan'}
                dragSelectedEnabled={
                  !canvasReadOnly && activeCanvasTool !== 'pan' && Boolean(selectedNodeTreeId)
                }
                onStartDragSelected={handleSelectedDragStart}
                onPointerDownSelected={handleSelectedPointerDown}
                onEndDragSelected={clearCanvasDragState}
                suppressSelected={isSelectedNodeDragging}
                canvasScale={canvasScale}
              />
            )}
          </div>

          {canvasDragPreview ? (
            <div
              className="canvas-drag-preview"
              style={{
                left: canvasDragPreview.clientX + 14,
                top: canvasDragPreview.clientY + 14,
              }}
            >
              <GripVertical size={14} strokeWidth={2.2} />
              <span>{canvasDragPreview.label}</span>
              {canvasDropIndicator?.label ? (
                <span className="canvas-drag-preview__target">{canvasDropIndicator.label}</span>
              ) : null}
            </div>
          ) : null}
          {canvasDragPreview && alternateDropCandidates.length > 0 ? (
            <div
              className="canvas-drag-target-options"
              style={{
                left: canvasDragPreview.clientX + 14,
                top: canvasDragPreview.clientY + 48,
              }}
            >
              <span className="canvas-drag-target-options__label">切换到</span>
              {alternateDropCandidates.map((candidate) => (
                <button
                  key={candidate.id}
                  type="button"
                  className="canvas-drag-target-options__item"
                  onPointerEnter={() => handleCanvasDropCandidateHover(candidate.id)}
                  onMouseEnter={() => handleCanvasDropCandidateHover(candidate.id)}
                >
                  {candidate.label}
                </button>
              ))}
            </div>
          ) : null}

          <div
            className="absolute flex items-center justify-center"
            style={{
              left: `${canvasStageLeft}px`,
              top: `${canvasWorkspaceStageTop - 48}px`,
              width: `${(stageWidth + framePadH) * canvasScale}px`,
              pointerEvents: 'none',
              zIndex: 20,
            }}
          >
            <DevicePreviewBar
              presets={DEVICE_PRESETS}
              activeDeviceId={activeDeviceId}
              stageWidth={stageWidth}
              stageMinHeight={STAGE_MIN_HEIGHT}
              scale={canvasViewportState.scale}
              showDeviceFrame={showDeviceFrame}
              hasFrame={Boolean(activeDevice.frame)}
              onSelectDevice={(id) => {
                setActiveDeviceId(id);
              }}
              onChangeWidth={setCustomStageWidth}
              onToggleFrame={() => setShowDeviceFrame((value) => !value)}
              onSelectScale={updateCanvasScalePreset}
              onFit={fitCanvasToViewport}
              onRun={activeFileId ? handleOpenRuntimePage : undefined}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
