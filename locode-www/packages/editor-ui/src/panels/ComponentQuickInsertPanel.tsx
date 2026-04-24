import React from 'react';
import type { ComponentContract } from '@shenbi/schema';
import { useTranslation } from '@shenbi/i18n';
import { PalettePanel } from './PalettePanel';
import { buildPagePaletteAssets } from './page-palette-assets';

export interface ComponentQuickInsertPanelProps {
  contracts?: ComponentContract[] | undefined;
  onInsert?: ((componentType: string) => void) | undefined;
  onClose: () => void;
}

export function ComponentQuickInsertPanel({
  contracts = [],
  onInsert,
  onClose,
}: ComponentQuickInsertPanelProps) {
  const { t } = useTranslation('editorUi');
  const assetGroups = React.useMemo(
    () =>
      buildPagePaletteAssets(contracts, t as unknown as (key: string, ...args: unknown[]) => string),
    [contracts, t],
  );

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') {
        return;
      }
      event.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [onClose]);

  return (
    <div
      data-testid="component-quick-insert-panel"
      className="h-[520px] max-h-[calc(100vh-140px)] w-[420px] max-w-[calc(100vw-48px)]"
    >
      <PalettePanel
        assetGroups={assetGroups}
        layout="grid"
        insertKind="quick-insert"
        variant="overlay"
        dragEnabled={false}
        autoFocusSearch
        searchInputTestId="component-quick-insert-search"
        onInsert={(payload) => {
          onInsert?.(payload.type);
          onClose();
        }}
      />
    </div>
  );
}
