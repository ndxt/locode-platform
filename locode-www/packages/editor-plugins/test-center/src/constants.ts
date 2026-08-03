import type { TestTargetFile } from './types';

export const TEST_CENTER_ACTIVITY_ITEM_ID = 'debug';
export const TEST_CENTER_PRIMARY_PANEL_ID = 'test-center.files';
export const TEST_CENTER_WORKBENCH_VIEW_ID = 'test-center';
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
    label: target ? `${target.name} · 用例` : '测试中心',
    activate: true,
    preview: true,
    params,
  };
}
