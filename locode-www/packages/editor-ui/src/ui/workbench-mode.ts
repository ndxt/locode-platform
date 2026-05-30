import type { WorkbenchModeId, WorkbenchViewContribution } from '@shenbi/editor-plugin-api';
import type { TabState } from '@shenbi/editor-core';
import { isWorkbenchTabState } from '@shenbi/editor-core';

export function getTabWorkbenchModeId(
  tab: TabState | undefined,
  workbenchViews: WorkbenchViewContribution[],
): WorkbenchModeId {
  if (!isWorkbenchTabState(tab)) {
    return 'ide';
  }
  const view = workbenchViews.find((entry) => entry.id === tab.viewId);
  return view?.modeId ?? 'ide';
}

export function canUseDesignerPanels(modeId: WorkbenchModeId): boolean {
  return modeId === 'ide';
}
