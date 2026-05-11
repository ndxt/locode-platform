import React from 'react';
import type { SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import { PalettePanel, type PaletteAssetGroup } from '@shenbi/editor-ui';
import { buildFlowPaletteAssets } from '../palette';
import { usePublishedFlowDocument } from '../flow-store';

const START_NODE_DISABLED_REASON = '画布中已存在开始节点，开始节点只能存在一个';

function disableStartNodeAsset(assetGroups: PaletteAssetGroup[]): PaletteAssetGroup[] {
  return assetGroups.map((group) => ({
    ...group,
    assets: group.assets.map((asset) =>
      asset.type === 'start'
        ? {
            ...asset,
            description: START_NODE_DISABLED_REASON,
            draggable: false,
            insertable: false,
          }
        : asset,
    ),
  }));
}

export function FlowNodePanel({ context }: { context?: SidebarTabRenderContext | undefined }) {
  const document = usePublishedFlowDocument(context?.file?.id);
  const hasStartNode = Boolean(document?.nodes.some((node) => node.type === 'start'));
  const assetGroups = React.useMemo(() => {
    const groups = buildFlowPaletteAssets();
    return hasStartNode ? disableStartNodeAsset(groups) : groups;
  }, [hasStartNode]);

  return <PalettePanel assetGroups={assetGroups} layout="grid" showGroupHeaders />;
}
