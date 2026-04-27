import React from 'react';
import { PalettePanel } from '@shenbi/editor-ui';
import { buildFlowPaletteAssets } from '../palette';

export function FlowNodePanel() {
  const assetGroups = React.useMemo(() => buildFlowPaletteAssets(), []);

  return <PalettePanel assetGroups={assetGroups} layout="grid" showGroupHeaders />;
}
