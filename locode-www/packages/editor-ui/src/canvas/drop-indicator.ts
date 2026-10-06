import { i18n } from '@shenbi/i18n/core';
import type { CanvasRect, CanvasDropTarget } from './types';

export interface CanvasDropIndicator {
  target: CanvasDropTarget;
  top: number;
  left: number;
  width: number;
  height: number;
  variant: 'line' | 'frame';
  label?: string;
  candidateLabel?: string;
  targetLabel?: string;
}

export function resolveNodeDropIndicator(
  nodeId: string,
  rect: CanvasRect,
  localY: number,
  canDropInside: boolean,
  targetLabel?: string,
): CanvasDropIndicator {
  const beforeAfterThreshold = Math.min(Math.max(rect.height * 0.25, 16), 40);
  const offsetY = localY - rect.top;
  const placement =
    offsetY <= beforeAfterThreshold
      ? 'before'
      : offsetY >= rect.height - beforeAfterThreshold
        ? 'after'
        : 'inside';

  const normalizedPlacement =
    placement === 'inside' && !canDropInside
      ? offsetY < rect.height / 2
        ? 'before'
        : 'after'
      : placement;

  const indicator: CanvasDropIndicator =
    normalizedPlacement === 'inside'
      ? {
          target: { placement: normalizedPlacement, targetNodeSchemaId: nodeId },
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
          variant: 'frame',
        }
      : {
          target: { placement: normalizedPlacement, targetNodeSchemaId: nodeId },
          top: normalizedPlacement === 'before' ? rect.top : rect.top + rect.height,
          left: rect.left,
          width: rect.width,
          height: 0,
          variant: 'line',
        };

  if (targetLabel) {
    indicator.targetLabel = targetLabel;
    // A drag can remain active across a locale switch. Preserve accessors instead
    // of spreading their current values into the indicator.
    Object.defineProperties(
      indicator,
      Object.getOwnPropertyDescriptors({
        get label() {
          return i18n.t(`shellChrome.drop.${normalizedPlacement}`, {
            ns: 'editorUi',
            name: targetLabel,
          });
        },
        get candidateLabel() {
          return i18n.t(`shellChrome.drop.${normalizedPlacement}Candidate`, {
            ns: 'editorUi',
            name: targetLabel,
          });
        },
      }),
    );
  }
  return indicator;
}
