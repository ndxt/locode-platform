import React from 'react';
import type { ComponentContract } from '@shenbi/schema';
import { useTranslation } from '@shenbi/i18n';
import { PalettePanel } from './PalettePanel';
import { buildPagePaletteAssets } from './page-palette-assets';

export interface ComponentPanelProps {
  contracts?: ComponentContract[];
  onInsert?: (componentType: string) => void;
  onStartDrag?: (componentType: string) => void;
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

  return (
    <PalettePanel
      assetGroups={assetGroups}
      layout="grid"
      onInsert={handleInsert}
      onStartDrag={handleStartDrag}
      onEndDrag={onEndDrag}
    />
  );
}

export const ComponentPanel = React.memo(ComponentPanelBase);
