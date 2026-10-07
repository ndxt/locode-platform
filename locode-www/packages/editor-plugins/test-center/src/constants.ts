import { i18n } from './i18n';
import type { TestTargetFile } from './types';

export const TEST_CENTER_WORKBENCH_VIEW_ID = 'test-center';
export const TEST_CENTER_ACTIVITY_ITEM_ID = 'test-center.activity';
export const TEST_CENTER_PRIMARY_PANEL_ID = 'test-center';
export const TEST_CENTER_RUN_TARGETS_COMMAND_ID = 'testCenter.runTargets';

export function buildTestCenterOpenViewPayload(
  target: TestTargetFile | undefined,
  targetId: string,
) {
  const params: Record<string, string> = { targetFileId: targetId };
  if (target) {
    params.targetFileType = target.fileType;
    params.targetName = target.name;
    if (target.path) params.targetPath = target.path;
  }
  return {
    viewId: TEST_CENTER_WORKBENCH_VIEW_ID,
    instanceId: targetId,
    label: target
      ? i18n.t('tab.targetCases', { ns: 'pluginTestCenter', name: target.name })
      : i18n.t('title', { ns: 'pluginTestCenter' }),
    activate: true,
    preview: true,
    params,
  };
}
