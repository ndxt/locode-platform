import { mergeContributions, type PrimaryPanelContribution } from '@shenbi/editor-plugin-api';

export type { PrimaryPanelContribution } from '@shenbi/editor-plugin-api';

export function resolvePrimaryPanels(
  extensions?: PrimaryPanelContribution[],
): PrimaryPanelContribution[] {
  return mergeContributions([], extensions);
}
