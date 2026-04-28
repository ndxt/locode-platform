import {
  type InspectorTabContribution,
  type InspectorTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { createBuiltinInspectorTabs } from '@shenbi/editor-plugin-setter';

export type {
  InspectorTabContribution,
  InspectorTabRenderContext,
} from '@shenbi/editor-plugin-api';

export function resolveInspectorTabs(
  extensions?: InspectorTabContribution[],
): InspectorTabContribution[] {
  return [...createBuiltinInspectorTabs(), ...(extensions ?? [])];
}

export function isInspectorTabAvailable(
  tab: InspectorTabContribution,
  context: InspectorTabRenderContext,
): boolean {
  const fileTypes = tab.fileTypes;
  if (fileTypes && fileTypes.length > 0 && !fileTypes.includes(context.file?.type ?? '')) {
    return false;
  }
  return !tab.shouldRender || tab.shouldRender(context);
}

export function getAvailableInspectorTabs(
  tabs: InspectorTabContribution[],
  context: InspectorTabRenderContext,
): InspectorTabContribution[] {
  const tabById = new Map<string, InspectorTabContribution>();
  for (const tab of tabs) {
    if (isInspectorTabAvailable(tab, context)) {
      tabById.set(tab.id, tab);
    }
  }
  return [...tabById.values()].sort((left, right) => (left.order ?? 0) - (right.order ?? 0));
}
