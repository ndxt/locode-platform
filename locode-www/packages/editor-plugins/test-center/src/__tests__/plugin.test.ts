import { describe, expect, it } from 'vitest';
import {
  TEST_CENTER_ACTIVITY_ITEM_ID,
  TEST_CENTER_PRIMARY_PANEL_ID,
  TEST_CENTER_WORKBENCH_VIEW_ID,
  createTestCenterPlugin,
} from '../plugin';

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
});
