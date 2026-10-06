import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import React from 'react';
import type { SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import { PalettePanel, type PaletteAssetGroup } from '@shenbi/editor-ui';
import { buildFlowPaletteAssets } from '../palette';
import { usePublishedFlowDocument } from '../flow-store';

function disableStartNodeAsset(assetGroups: PaletteAssetGroup[]): PaletteAssetGroup[] {
  return assetGroups.map((group) => ({
    ...group,
    assets: group.assets.map((asset) =>
      asset.type === 'start'
        ? {
            ...asset,
            description: workflowText(
              'flowNodePanel.START_NODE_DISABLED_REASON.aStartNodeAlreadyExistsOnlyOneStart',
            ),
            draggable: false,
            insertable: false,
          }
        : asset,
    ),
  }));
}

export function FlowNodePanel({ context }: { context?: SidebarTabRenderContext | undefined }) {
  const locale = useCurrentLocale();
  const document = usePublishedFlowDocument(context?.file?.id);
  const hasStartNode = Boolean(document?.nodes.some((node) => node.type === 'start'));
  const assetGroups = React.useMemo(() => {
    const groups = buildFlowPaletteAssets();
    return hasStartNode ? disableStartNodeAsset(groups) : groups;
  }, [hasStartNode, locale]);

  return <PalettePanel assetGroups={assetGroups} layout="grid" showGroupHeaders />;
}
