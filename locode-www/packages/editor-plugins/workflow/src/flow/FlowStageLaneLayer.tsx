import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import type { FlowProtectionAction } from '../flow-layout-protection';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Columns3, Hand, Trash2 } from 'lucide-react';
import type { FlowStage, FlowStageLayoutDirection, FlowViewport } from '../types';
import {
  getFlowStageCode,
  getStageLaneHeight,
  getStageLaneWidth,
  getStageLaneX,
  getStageLaneY,
  reorderFlowStageLayouts,
  resizeFlowStageDividerLayout,
} from '../flow-stage-layout';

interface FlowStageLaneLayerProps {
  onStageProtection?: ((stageCode: string, action: FlowProtectionAction) => void) | undefined;
  onStageLayout?: ((stageCode: string) => void) | undefined;
  layer?: 'body' | 'controls' | undefined;
  stages: FlowStage[];
  direction: FlowStageLayoutDirection;
  viewport: FlowViewport;
  viewportWidth: number;
  viewportHeight: number;
  selectedStageCode?: string | undefined;
  readOnly?: boolean | undefined;
  onSelectStage?: ((stageCode: string) => void) | undefined;
  onStagePreviewChange?: ((stages: FlowStage[] | null) => void) | undefined;
  onStageReorder?: ((stages: FlowStage[]) => void) | undefined;
  onStageResize?: ((stages: FlowStage[]) => void) | undefined;
  onStageDelete?: ((stageCode: string) => void) | undefined;
}

interface StageDragState {
  kind: 'reorder' | 'resize';
  stageCode: string;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startLaneX: number;
  startLaneY: number;
  startLaneWidth: number;
  startLaneHeight: number;
  zoom: number;
  direction: FlowStageLayoutDirection;
  startStages: FlowStage[];
  hasDragged: boolean;
  previewStages: FlowStage[] | null;
  resizeDividerIndex?: number | undefined;
}

function getStageName(stage: FlowStage, index: number): string {
  return typeof stage.stageName === 'string' && stage.stageName.trim()
    ? stage.stageName.trim()
    : workflowText('flowStageLaneLayer.stageFallback', { index: index + 1 });
}

function getStageColor(stage: FlowStage): string {
  return typeof stage.stageColor === 'string' && stage.stageColor.trim()
    ? stage.stageColor.trim()
    : '#2563eb';
}

function getStageTimeLimit(stage: FlowStage): string {
  return typeof stage.timeLimit === 'string' && stage.timeLimit.trim()
    ? stage.timeLimit.trim()
    : '';
}

function getStageAccentColor(color: string): string {
  const normalizedColor = color.trim();
  if (!normalizedColor.startsWith('#')) {
    return normalizedColor;
  }
  const hex =
    normalizedColor.length === 4
      ? [
          '#',
          normalizedColor[1],
          normalizedColor[1],
          normalizedColor[2],
          normalizedColor[2],
          normalizedColor[3],
          normalizedColor[3],
        ].join('')
      : normalizedColor;
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) {
    return normalizedColor;
  }
  const value = match[1]!;
  const red = parseInt(value.slice(0, 2), 16);
  const green = parseInt(value.slice(2, 4), 16);
  const blue = parseInt(value.slice(4, 6), 16);
  const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
  if (luminance < 0.62) {
    return hex;
  }
  return `rgb(${Math.round(red * 0.46)}, ${Math.round(green * 0.46)}, ${Math.round(blue * 0.46)})`;
}

function setGlobalStageDragging(active: boolean): void {
  if (typeof document === 'undefined') {
    return;
  }
  document.body.classList.toggle('flow-stage-dragging', active);
}

export function FlowStageLaneLayer({
  layer = 'controls',
  stages,
  direction,
  viewport,
  viewportWidth,
  viewportHeight,
  selectedStageCode,
  readOnly,
  onSelectStage,
  onStagePreviewChange,
  onStageReorder,
  onStageResize,
  onStageDelete,
  onStageProtection,
  onStageLayout,
}: FlowStageLaneLayerProps) {
  const locale = useCurrentLocale();
  const dragStateRef = useRef<StageDragState | null>(null);
  const previewFrameRef = useRef<number | null>(null);
  const pendingPreviewRef = useRef<FlowStage[] | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const visibleStages = useMemo(
    () =>
      stages
        .map((stage, index) => ({ stage, index, stageCode: getFlowStageCode(stage) }))
        .filter((item) => item.stageCode),
    [stages],
  );
  const orderedStages = useMemo(
    () =>
      [...visibleStages].sort((left, right) => {
        const leftAxis =
          direction === 'horizontal'
            ? getStageLaneX(left.stage, left.index)
            : getStageLaneY(left.stage, left.index);
        const rightAxis =
          direction === 'horizontal'
            ? getStageLaneX(right.stage, right.index)
            : getStageLaneY(right.stage, right.index);
        return leftAxis - rightAxis;
      }),
    [direction, visibleStages],
  );

  useEffect(() => {
    const scheduleStagePreview = (nextStages: FlowStage[]) => {
      pendingPreviewRef.current = nextStages;
      if (previewFrameRef.current !== null) {
        return;
      }
      previewFrameRef.current = window.requestAnimationFrame(() => {
        const pendingPreview = pendingPreviewRef.current;
        pendingPreviewRef.current = null;
        previewFrameRef.current = null;
        if (pendingPreview) {
          onStagePreviewChange?.(pendingPreview);
        }
      });
    };

    const cancelFrame = (frameRef: React.MutableRefObject<number | null>) => {
      if (frameRef.current === null) {
        return;
      }
      window.cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    };

    const handlePointerMove = (event: PointerEvent) => {
      const dragState = dragStateRef.current;
      if (!dragState) {
        return;
      }
      if (event.pointerId !== dragState.pointerId) {
        return;
      }
      const deltaX = (event.clientX - dragState.startClientX) / dragState.zoom;
      const deltaY = (event.clientY - dragState.startClientY) / dragState.zoom;
      if (Math.abs(deltaX) > 2 || Math.abs(deltaY) > 2) {
        dragState.hasDragged = true;
      }
      if (dragState.kind === 'reorder') {
        const draggedAxisCenter =
          dragState.direction === 'horizontal'
            ? dragState.startLaneX + deltaX + dragState.startLaneWidth / 2
            : dragState.startLaneY + deltaY + dragState.startLaneHeight / 2;
        const nextStages = reorderFlowStageLayouts(
          dragState.startStages,
          dragState.stageCode,
          draggedAxisCenter,
          dragState.direction,
        );
        dragState.previewStages = nextStages;
        scheduleStagePreview(nextStages);
        return;
      }
      const axisDelta = dragState.direction === 'horizontal' ? deltaX : deltaY;
      const nextStages = resizeFlowStageDividerLayout(
        dragState.startStages,
        dragState.resizeDividerIndex ?? 0,
        axisDelta,
        dragState.direction,
      );
      dragState.previewStages = nextStages;
      scheduleStagePreview(nextStages);
    };

    const handlePointerUp = (event: PointerEvent) => {
      const dragState = dragStateRef.current;
      if (!dragState) {
        return;
      }
      if (event.pointerId !== dragState.pointerId) {
        return;
      }
      dragStateRef.current = null;
      setIsDragging(false);
      setGlobalStageDragging(false);
      if (dragState.kind === 'reorder') {
        cancelFrame(previewFrameRef);
        pendingPreviewRef.current = null;
        onStagePreviewChange?.(null);
        if (dragState.hasDragged && dragState.previewStages) {
          onStageReorder?.(dragState.previewStages);
        }
        return;
      }
      cancelFrame(previewFrameRef);
      pendingPreviewRef.current = null;
      onStagePreviewChange?.(null);
      if (dragState.hasDragged && dragState.previewStages) {
        onStageResize?.(dragState.previewStages);
      }
    };

    const handlePointerCancel = (event: PointerEvent) => {
      const dragState = dragStateRef.current;
      if (dragState && event.pointerId !== dragState.pointerId) {
        return;
      }
      dragStateRef.current = null;
      setIsDragging(false);
      setGlobalStageDragging(false);
      cancelFrame(previewFrameRef);
      pendingPreviewRef.current = null;
      onStagePreviewChange?.(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      cancelFrame(previewFrameRef);
      setGlobalStageDragging(false);
    };
  }, [onStagePreviewChange, onStageReorder, onStageResize]);

  if (visibleStages.length === 0) {
    return null;
  }

  return (
    <div
      className={`flow-stage-layer flow-stage-layer--${layer}${
        isDragging ? ' flow-stage-layer--dragging' : ''
      }`}
      style={{ width: viewportWidth, height: viewportHeight }}
      aria-hidden={layer === 'body'}
    >
      {visibleStages.map(({ stage, index, stageCode }) => {
        const laneX = getStageLaneX(stage, index);
        const laneY = getStageLaneY(stage, index);
        const laneWidth = getStageLaneWidth(stage);
        const laneHeight = getStageLaneHeight(stage);
        const zoom = viewport.zoom > 0 ? viewport.zoom : 1;
        const screenLeft = direction === 'horizontal' ? viewport.x + laneX * zoom : 0;
        const screenTop = direction === 'vertical' ? viewport.y + laneY * zoom : 0;
        const screenWidth =
          direction === 'horizontal' ? Math.max(64, laneWidth * zoom) : viewportWidth;
        const screenHeight =
          direction === 'vertical' ? Math.max(64, laneHeight * zoom) : viewportHeight;
        const headerStyle =
          direction === 'vertical'
            ? ({
                top: Math.max(8, Math.min(screenHeight - 38, 8 - screenTop)),
              } as React.CSSProperties)
            : undefined;
        const isSelected = selectedStageCode === stageCode;
        const color = getStageColor(stage);
        const accentColor = getStageAccentColor(color);
        const timeLimit = getStageTimeLimit(stage);

        return (
          <div
            key={stageCode}
            className={`flow-stage-lane${isSelected ? ' flow-stage-lane--selected' : ''}`}
            style={
              {
                left: screenLeft,
                top: screenTop,
                width: screenWidth,
                height: screenHeight,
                '--flow-stage-color': color,
                '--flow-stage-accent': accentColor,
              } as React.CSSProperties
            }
          >
            {layer === 'body' ? <div className="flow-stage-lane__body" aria-hidden="true" /> : null}
            {layer === 'controls' ? (
              <button
                type="button"
                className="flow-stage-lane__header nopan"
                title={getStageName(stage, index)}
                style={headerStyle}
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onSelectStage?.(stageCode);
                }}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onSelectStage?.(stageCode);
                }}
              >
                <span className="flow-stage-lane__icon">
                  <Columns3 size={14} />
                </span>
                <span className="flow-stage-lane__text">
                  <span className="flow-stage-lane__name">{getStageName(stage, index)}</span>
                  <span className="flow-stage-lane__meta">
                    <span className="flow-stage-lane__code">{stageCode}</span>
                    {timeLimit ? (
                      <span
                        className="flow-stage-lane__deadline"
                        title={workflowText('flowStageLaneLayer.stageTimeLimit', {
                          limit: timeLimit,
                        })}
                      >
                        <Clock size={10} />
                        <span>{timeLimit}</span>
                      </span>
                    ) : null}
                  </span>
                </span>
              </button>
            ) : null}
            {layer === 'controls' && isSelected && !readOnly ? (
              <div className="flow-stage-lane__layout-actions nopan">
                <button
                  onClick={() =>
                    onStageProtection?.(stageCode, stage.layout?.fixed ? 'unfix' : 'fix')
                  }
                >
                  {stage.layout?.fixed
                    ? workflowText('flowStageLaneLayer.FlowStageLaneLayer.unfixStageLane')
                    : workflowText('flowStageLaneLayer.FlowStageLaneLayer.fixStageLaneArea')}
                </button>
                <button onClick={() => onStageProtection?.(stageCode, 'allow-auto')}>
                  {workflowText('flowStageLaneLayer.FlowStageLaneLayer.allowAutomaticPositioning')}
                </button>
                <button onClick={() => onStageLayout?.(stageCode)}>
                  {workflowText('flowStageLaneLayer.FlowStageLaneLayer.arrangeStageLaneContent')}
                </button>
              </div>
            ) : null}
            {layer === 'controls' && !readOnly ? (
              <button
                type="button"
                className="flow-stage-lane__reorder nopan"
                title={workflowText(
                  'flowStageLaneLayer.FlowStageLaneLayer.title.dragToReorderStages',
                )}
                aria-label={workflowText('flowStageLaneLayer.reorderStage', {
                  name: getStageName(stage, index),
                })}
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onSelectStage?.(stageCode);
                  dragStateRef.current = {
                    kind: 'reorder',
                    stageCode,
                    pointerId: event.pointerId,
                    startClientX: event.clientX,
                    startClientY: event.clientY,
                    startLaneX: laneX,
                    startLaneY: laneY,
                    startLaneWidth: laneWidth,
                    startLaneHeight: laneHeight,
                    zoom,
                    direction,
                    startStages: stages,
                    hasDragged: false,
                    previewStages: null,
                  };
                  setIsDragging(true);
                  setGlobalStageDragging(true);
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
              >
                <Hand size={13} />
              </button>
            ) : null}
            {layer === 'controls' && !readOnly ? (
              <button
                type="button"
                className="flow-stage-lane__delete nopan"
                title={workflowText('flowStageLaneLayer.FlowStageLaneLayer.title.deleteStage')}
                aria-label={workflowText('flowStageLaneLayer.deleteStage', {
                  name: getStageName(stage, index),
                })}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onStageDelete?.(stageCode);
                }}
              >
                <Trash2 size={13} />
              </button>
            ) : null}
          </div>
        );
      })}
      {!readOnly
        ? Array.from({ length: orderedStages.length + 1 }, (_, dividerIndex) => {
            const previousStage = orderedStages[dividerIndex - 1];
            const nextStage = orderedStages[dividerIndex];
            const referenceStage = nextStage ?? previousStage;
            if (!referenceStage) {
              return null;
            }
            const zoom = viewport.zoom > 0 ? viewport.zoom : 1;
            const dividerAxis = nextStage
              ? direction === 'horizontal'
                ? getStageLaneX(nextStage.stage, nextStage.index)
                : getStageLaneY(nextStage.stage, nextStage.index)
              : direction === 'horizontal'
                ? getStageLaneX(previousStage!.stage, previousStage!.index) +
                  getStageLaneWidth(previousStage!.stage)
                : getStageLaneY(previousStage!.stage, previousStage!.index) +
                  getStageLaneHeight(previousStage!.stage);
            const screenAxis =
              direction === 'horizontal'
                ? viewport.x + dividerAxis * zoom
                : viewport.y + dividerAxis * zoom;
            const visualStyle =
              direction === 'horizontal'
                ? ({
                    left: screenAxis - 6,
                    top: 0,
                    width: 12,
                    height: viewportHeight,
                  } as React.CSSProperties)
                : ({
                    left: 0,
                    top: screenAxis - 6,
                    width: viewportWidth,
                    height: 12,
                  } as React.CSSProperties);
            const hitboxStyle =
              direction === 'horizontal'
                ? ({
                    left: screenAxis - 12,
                    top: Math.max(0, viewportHeight / 2 - 44),
                    width: 24,
                    height: 88,
                  } as React.CSSProperties)
                : ({
                    left: Math.max(0, viewportWidth / 2 - 44),
                    top: screenAxis - 12,
                    width: 88,
                    height: 24,
                  } as React.CSSProperties);

            if (layer === 'body') {
              return (
                <div
                  key={`divider-${dividerIndex}`}
                  className={`flow-stage-lane__divider flow-stage-lane__divider--visual flow-stage-lane__divider--${direction}`}
                  style={visualStyle}
                  aria-hidden="true"
                >
                  <span className="flow-stage-lane__divider-line" aria-hidden="true" />
                  <span className="flow-stage-lane__divider-handle" aria-hidden="true" />
                </div>
              );
            }

            return (
              <button
                key={`divider-${dividerIndex}`}
                type="button"
                className={`flow-stage-lane__divider flow-stage-lane__divider--hitbox flow-stage-lane__divider--${direction} nopan`}
                title={
                  direction === 'vertical'
                    ? workflowText(
                        'flowStageLaneLayer.FlowStageLaneLayer.title.dragToAdjustStageHeight',
                      )
                    : workflowText(
                        'flowStageLaneLayer.FlowStageLaneLayer.title.dragToAdjustStageWidth',
                      )
                }
                aria-label={
                  direction === 'vertical'
                    ? workflowText(
                        'flowStageLaneLayer.FlowStageLaneLayer.aria-label.dragToAdjustStageHeight',
                      )
                    : workflowText(
                        'flowStageLaneLayer.FlowStageLaneLayer.aria-label.dragToAdjustStageWidth',
                      )
                }
                style={hitboxStyle}
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onSelectStage?.(referenceStage.stageCode);
                  onStagePreviewChange?.(null);
                  dragStateRef.current = {
                    kind: 'resize',
                    stageCode: referenceStage.stageCode,
                    pointerId: event.pointerId,
                    startClientX: event.clientX,
                    startClientY: event.clientY,
                    startLaneX: 0,
                    startLaneY: 0,
                    startLaneWidth: 0,
                    startLaneHeight: 0,
                    zoom,
                    direction,
                    startStages: stages,
                    hasDragged: false,
                    previewStages: null,
                    resizeDividerIndex: dividerIndex,
                  };
                  setIsDragging(true);
                  setGlobalStageDragging(true);
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
              />
            );
          })
        : null}
    </div>
  );
}
