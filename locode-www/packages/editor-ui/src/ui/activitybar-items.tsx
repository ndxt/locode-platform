import { mergeContributions, type ActivityBarItemContribution } from '@shenbi/editor-plugin-api';

export type {
  ActivityBarItemContribution,
  ActivityBarItemIconProps,
  ActivityBarSection,
} from '@shenbi/editor-plugin-api';

export function resolveActivityBarItems(
  extensions?: ActivityBarItemContribution[],
): ActivityBarItemContribution[] {
  return mergeContributions([], extensions);
}
