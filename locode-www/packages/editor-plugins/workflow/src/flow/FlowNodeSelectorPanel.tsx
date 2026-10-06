import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import React, { useEffect, useRef } from 'react';
import { PalettePanel, filterPaletteAssetGroupsByInsertKind } from '@shenbi/editor-ui';
import type { FlowNodeType } from '../types';
import type { FlowNodeSelectorPanelProps } from '../types';

export function FlowNodeSelectorPanel({
  position,
  assetGroups,
  insertKind,
  onSelectNode,
  onClose,
}: FlowNodeSelectorPanelProps) {
  const locale = useCurrentLocale();
  const panelRef = useRef<HTMLDivElement>(null);
  const filteredAssetGroups = React.useMemo(
    () => filterPaletteAssetGroupsByInsertKind(assetGroups, insertKind),
    [assetGroups, insertKind],
  );

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) {
        onClose();
      }
    };

    document.addEventListener('mousedown', handleClickOutside, true);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside, true);
    };
  }, [onClose]);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('keydown', handleEscape);
    };
  }, [onClose]);

  return (
    <div
      ref={panelRef}
      className="flow-node-selector"
      style={{
        left: `${position.x}px`,
        top: `${position.y}px`,
      }}
    >
      <PalettePanel
        assetGroups={filteredAssetGroups}
        layout="grid"
        insertKind={insertKind}
        variant="overlay"
        dragEnabled={false}
        autoFocusSearch
        searchPlaceholder={workflowText(
          'flowNodeSelectorPanel.FlowNodeSelectorPanel.searchPlaceholder.searchNodes',
        )}
        onInsert={(payload) => {
          onSelectNode(payload.type as FlowNodeType);
          onClose();
        }}
      />
    </div>
  );
}
