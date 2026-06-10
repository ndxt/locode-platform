import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Columns3, Trash2 } from 'lucide-react';
import type { FlowStage, FlowStageLayoutDirection, FlowViewport } from '../types';
import {
  getFlowStageCode,
  getStageLaneHeight,
  getStageLaneWidth,
  getStageLaneX,
  getStageLaneY,
  reorderFlowStageLayouts,
} from '../flow-stage-layout';

interface FlowStageLaneLayerProps {
  layer?: 'body' | 'controls' | undefined;
  stages: FlowStage[];
  direction: FlowStageLayoutDirection;
  viewport: FlowViewport;
  viewportWidth: number;
  viewportHeight: number;
  selectedStageCode?: string | undefined;
  readOnly?: boolean | undefined;
  onSelectStage?: ((stageCode: string) => void) | undefined;
  onStageChange?: ((stageCode: string, patch: Record<string, unknown>) => void) | undefined;
  onStagePreviewChange?: ((stages: FlowStage[] | null) => void) | undefined;
  onStageReorder?: ((stages: FlowStage[]) => void) | undefined;
  onStageDelete?: ((stageCode: string) => void) | undefined;
}

interface StageDragState {
  kind: 'move' | 'resize';
  stageCode: string;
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
}

function getStageName(stage: FlowStage, index: number): string {
  return typeof stage.stageName === 'string' && stage.stageName.trim()
    ? stage.stageName.trim()
    : `阶段 ${index + 1}`;
}

function getStageColor(stage: FlowStage): string {
  return typeof stage.stageColor === 'string' && stage.stageColor.trim()
    ? stage.stageColor.trim()
    : '#2563eb';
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
  onStageChange,
  onStagePreviewChange,
  onStageReorder,
  onStageDelete,
}: FlowStageLaneLayerProps) {
  const dragStateRef = useRef<StageDragState | null>(null);
  const [draftLayout, setDraftLayout] = useState<
    Record<string, Partial<Record<'laneX' | 'laneY' | 'laneWidth' | 'laneHeight', number>>>
  >({});

  const visibleStages = useMemo(
    () =>
      stages
        .map((stage, index) => ({ stage, index, stageCode: getFlowStageCode(stage) }))
        .filter((item) => item.stageCode),
    [stages],
  );

  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      const dragState = dragStateRef.current;
      if (!dragState) {
        return;
      }
      const deltaX = (event.clientX - dragState.startClientX) / dragState.zoom;
      const deltaY = (event.clientY - dragState.startClientY) / dragState.zoom;
      if (Math.abs(deltaX) > 2 || Math.abs(deltaY) > 2) {
        dragState.hasDragged = true;
      }
      if (dragState.kind === 'move') {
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
        onStagePreviewChange?.(nextStages);
        return;
      }
      const nextPatch =
        dragState.direction === 'horizontal'
          ? { laneWidth: Math.max(80, Math.round(dragState.startLaneWidth + deltaX)) }
          : { laneHeight: Math.max(80, Math.round(dragState.startLaneHeight + deltaY)) };
      setDraftLayout((current) => ({
        ...current,
        [dragState.stageCode]: nextPatch,
      }));
    };

    const handlePointerUp = () => {
      const dragState = dragStateRef.current;
      if (!dragState) {
        return;
      }
      dragStateRef.current = null;
      if (dragState.kind === 'move') {
        onStagePreviewChange?.(null);
        if (dragState.hasDragged && dragState.previewStages) {
          onStageReorder?.(dragState.previewStages);
        }
        return;
      }
      setDraftLayout((current) => {
        const nextPatch = current[dragState.stageCode];
        const next = { ...current };
        delete next[dragState.stageCode];
        if (nextPatch && onStageChange) {
          onStageChange(dragState.stageCode, nextPatch);
        }
        return next;
      });
    };

    const handlePointerCancel = () => {
      dragStateRef.current = null;
      setDraftLayout({});
      onStagePreviewChange?.(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [onStageChange, onStagePreviewChange, onStageReorder]);

  if (visibleStages.length === 0) {
    return null;
  }

  return (
    <div
      className={`flow-stage-layer flow-stage-layer--${layer}`}
      style={{ width: viewportWidth, height: viewportHeight }}
      aria-hidden={layer === 'body'}
    >
      {visibleStages.map(({ stage, index, stageCode }) => {
        const draft = draftLayout[stageCode] ?? {};
        const laneX = draft.laneX ?? getStageLaneX(stage, index);
        const laneY = draft.laneY ?? getStageLaneY(stage, index);
        const laneWidth = getStageLaneWidth(stage);
        const laneHeight = getStageLaneHeight(stage);
        const resolvedLaneWidth = draft.laneWidth ?? laneWidth;
        const resolvedLaneHeight = draft.laneHeight ?? laneHeight;
        const zoom = viewport.zoom > 0 ? viewport.zoom : 1;
        const screenLeft = direction === 'horizontal' ? viewport.x + laneX * zoom : 0;
        const screenTop = direction === 'vertical' ? viewport.y + laneY * zoom : 0;
        const screenWidth =
          direction === 'horizontal' ? Math.max(64, resolvedLaneWidth * zoom) : viewportWidth;
        const screenHeight =
          direction === 'vertical' ? Math.max(64, resolvedLaneHeight * zoom) : viewportHeight;
        const headerStyle =
          direction === 'vertical'
            ? ({
                top: Math.max(8, Math.min(screenHeight - 38, 8 - screenTop)),
              } as React.CSSProperties)
            : undefined;
        const isSelected = selectedStageCode === stageCode;
        const color = getStageColor(stage);
        const accentColor = getStageAccentColor(color);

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
                  if (readOnly) {
                    return;
                  }
                  dragStateRef.current = {
                    kind: 'move',
                    stageCode,
                    startClientX: event.clientX,
                    startClientY: event.clientY,
                    startLaneX: laneX,
                    startLaneY: laneY,
                    startLaneWidth: resolvedLaneWidth,
                    startLaneHeight: resolvedLaneHeight,
                    zoom,
                    direction,
                    startStages: stages,
                    hasDragged: false,
                    previewStages: null,
                  };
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
                  <span className="flow-stage-lane__code">{stageCode}</span>
                </span>
              </button>
            ) : null}
            {layer === 'controls' && !readOnly ? (
              <button
                type="button"
                className={`flow-stage-lane__resize flow-stage-lane__resize--${direction} nopan`}
                title={direction === 'vertical' ? '调整阶段高度' : '调整阶段宽度'}
                aria-label={
                  direction === 'vertical'
                    ? `调整阶段 ${getStageName(stage, index)} 高度`
                    : `调整阶段 ${getStageName(stage, index)} 宽度`
                }
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onSelectStage?.(stageCode);
                  dragStateRef.current = {
                    kind: 'resize',
                    stageCode,
                    startClientX: event.clientX,
                    startClientY: event.clientY,
                    startLaneX: laneX,
                    startLaneY: laneY,
                    startLaneWidth: resolvedLaneWidth,
                    startLaneHeight: resolvedLaneHeight,
                    zoom,
                    direction,
                    startStages: stages,
                    hasDragged: false,
                    previewStages: null,
                  };
                }}
              />
            ) : null}
            {layer === 'controls' && !readOnly ? (
              <button
                type="button"
                className="flow-stage-lane__delete nopan"
                title="删除阶段"
                aria-label={`删除阶段 ${getStageName(stage, index)}`}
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
    </div>
  );
}
