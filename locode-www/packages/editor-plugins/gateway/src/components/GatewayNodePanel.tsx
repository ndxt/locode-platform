import React from 'react';
import { useCurrentLocale } from '@shenbi/i18n';
import { PalettePanel } from '@shenbi/editor-ui';
import { buildGatewayPaletteAssets } from './gateway-palette-assets';

export function GatewayNodePanel() {
  const locale = useCurrentLocale();
  const assetGroups = React.useMemo(() => buildGatewayPaletteAssets(locale), [locale]);

  return <PalettePanel assetGroups={assetGroups} layout="grid" showGroupHeaders />;
}
