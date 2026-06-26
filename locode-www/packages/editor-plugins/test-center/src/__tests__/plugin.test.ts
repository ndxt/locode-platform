import { describe, expect, it, vi } from 'vitest';

vi.mock('@shenbi/monaco-tools', () => ({
  MonacoContent: () => null,
}));

import {
  TEST_CENTER_ACTIVITY_ITEM_ID,
  TEST_CENTER_PRIMARY_PANEL_ID,
  TEST_CENTER_WORKBENCH_VIEW_ID,
  createTestCenterPlugin,
} from '../plugin';
import { buildTestCenterOpenViewPayload, resolveTestCenterNodeStats } from '../TestCenterPanel';

describe('test center plugin', () => {
  it('overrides the built-in debug activity item and opens only the test file panel', () => {
    const plugin = createTestCenterPlugin();
    const activity = plugin.contributes?.activityBarItems?.find(
      (item) => item.id === TEST_CENTER_ACTIVITY_ITEM_ID,
    );

    expect(activity?.target).toEqual({
      type: 'panel',
      panelId: TEST_CENTER_PRIMARY_PANEL_ID,
    });
    expect(activity?.relatedViewIds).toEqual([TEST_CENTER_WORKBENCH_VIEW_ID]);
    expect(plugin.contributes?.primaryPanels?.[0]?.id).toBe(TEST_CENTER_PRIMARY_PANEL_ID);
    expect(plugin.contributes?.workbenchViews?.[0]?.id).toBe(TEST_CENTER_WORKBENCH_VIEW_ID);
  });

  it('opens a dedicated test case workbench tab for each target file', () => {
    const payload = buildTestCenterOpenViewPayload(
      {
        id: 'api-1',
        name: '空白证查询',
        fileType: 'api',
        path: '/空白证管理/空白证查询.api.json',
      },
      'api-1',
    );

    expect(payload).toEqual({
      viewId: TEST_CENTER_WORKBENCH_VIEW_ID,
      instanceId: 'api-1',
      label: '空白证查询 · 用例',
      activate: true,
      preview: true,
      params: {
        targetFileId: 'api-1',
        targetFileType: 'api',
        targetName: '空白证查询',
        targetPath: '/空白证管理/空白证查询.api.json',
      },
    });
  });

  it('shows zero test stats for unloaded target files', () => {
    expect(
      resolveTestCenterNodeStats(
        {
          id: 'api-1',
          type: 'file',
          name: '查询.api.json',
          fileType: 'api',
          path: '/查询.api.json',
        },
        {},
      ),
    ).toMatchObject({
      total: 0,
      enabled: 0,
      passed: 0,
      failed: 0,
      skipped: 0,
      notRun: 0,
    });

    expect(
      resolveTestCenterNodeStats(
        {
          id: 'flow-1',
          type: 'file',
          name: '审批.flow.json',
          fileType: 'flow',
          path: '/审批.flow.json',
        },
        {},
      ),
    ).toBeUndefined();
    expect(
      resolveTestCenterNodeStats(
        { id: 'dir-1', type: 'directory', name: '目录', path: '/目录' },
        {},
      ),
    ).toBe(undefined);
  });

  it('uses indexed stats for target files when available', () => {
    expect(
      resolveTestCenterNodeStats(
        {
          id: 'api-1',
          type: 'file',
          name: '查询.api.json',
          fileType: 'api',
          path: '/查询.api.json',
        },
        {
          'api-1': {
            total: 7,
            enabled: 6,
            passed: 3,
            failed: 1,
            skipped: 0,
            notRun: 3,
            lastStatus: 'failed',
          },
        },
      ),
    ).toMatchObject({
      total: 7,
      passed: 3,
      failed: 1,
      notRun: 3,
    });
  });
});
