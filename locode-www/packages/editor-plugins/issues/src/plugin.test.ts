import { describe, expect, it } from 'vitest';
import { CircleDot } from 'lucide-react';
import { createIssuesPlugin } from './plugin';
import { ISSUES_ACTIVITY_ITEM_ID, ISSUES_LIST_VIEW_ID, ISSUES_PRIMARY_PANEL_ID } from './constants';

describe('Issues plugin manifest', () => {
  it('registers the activity entry, default list and statistics panel', () => {
    const plugin = createIssuesPlugin();
    expect(plugin.contributes?.activityBarItems?.[0]).toMatchObject({
      id: ISSUES_ACTIVITY_ITEM_ID,
      icon: CircleDot,
      order: 90,
      target: {
        type: 'workbenchMode',
        modeId: 'ide',
        panelId: ISSUES_PRIMARY_PANEL_ID,
        viewId: ISSUES_LIST_VIEW_ID,
      },
    });
    expect(
      plugin.contributes?.workbenchViews?.some((view) => view.id === ISSUES_LIST_VIEW_ID),
    ).toBe(true);
  });
  it('associates embedded workbench views with Issues', () => {
    const plugin = createIssuesPlugin({ relatedViewIds: ['test-center'] });
    expect(plugin.contributes?.activityBarItems?.[0]?.relatedViewIds).toContain('test-center');
  });
});
