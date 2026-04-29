import React from 'react';
import type { ComponentContract } from '@shenbi/schema';
import type { CanvasRendererSidebarPointerDragRequest } from '@shenbi/editor-plugin-api';
import { useTranslation } from '@shenbi/i18n';
import {
  PalettePanel,
  type PaletteDragPayload,
  type PaletteItem,
  type PalettePointerDragStartRequest,
} from './PalettePanel';
import { buildPagePaletteAssets } from './page-palette-assets';

export interface ComponentPanelProps {
  contracts?: ComponentContract[];
  onInsert?: (componentType: string) => void;
  onStartDrag?: (componentType: string, request?: CanvasRendererSidebarPointerDragRequest) => void;
  onEndDrag?: () => void;
}

function ComponentPanelBase({
  contracts = [],
  onInsert,
  onStartDrag,
  onEndDrag,
}: ComponentPanelProps) {
  const { t } = useTranslation('editorUi');
  const assetGroups = React.useMemo(
    () =>
      buildPagePaletteAssets(
        contracts,
        t as unknown as (key: string, ...args: unknown[]) => string,
      ),
    [contracts, t],
  );
  const handleInsert = React.useCallback(
    (payload: { type: string }) => onInsert?.(payload.type),
    [onInsert],
  );
  const handleStartDrag = React.useCallback(
    (payload: { type: string }) => onStartDrag?.(payload.type),
    [onStartDrag],
  );
  const handleStartPointerDrag = React.useCallback(
    (payload: PaletteDragPayload, item: PaletteItem, request: PalettePointerDragStartRequest) => {
      if (payload.kind !== 'component') {
        return;
      }
      onStartDrag?.(payload.type, {
        componentType: payload.type,
        label: item.name || payload.label || payload.type,
        pointerId: request.pointerId,
        clientX: request.clientX,
        clientY: request.clientY,
        sourceElement: request.sourceElement,
      });
    },
    [onStartDrag],
  );

  return (
    <PalettePanel
      assetGroups={assetGroups}
      layout="grid"
      onInsert={handleInsert}
      onStartDrag={handleStartDrag}
      onStartPointerDrag={handleStartPointerDrag}
      onEndDrag={onEndDrag}
    />
  );
}

export const ComponentPanel = React.memo(ComponentPanelBase);
