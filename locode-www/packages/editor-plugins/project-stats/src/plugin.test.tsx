import { describe, expect, it } from 'vitest';
import { createProjectStatsPlugin } from './plugin';
import {
  PROJECT_STATS_ACTIVITY_ITEM_ID,
  PROJECT_STATS_OVERVIEW_VIEW_ID,
  PROJECT_STATS_PRIMARY_PANEL_ID,
} from './constants';

describe('editor-plugin-project-stats contributions', () => {
  it('contributes the top-most activity bar entry with a primary panel and overview view', () => {
    const plugin = createProjectStatsPlugin();

    expect(plugin.id).toBe('shenbi.plugin.project-stats');
    expect(plugin.contributes?.activityBarItems).toEqual([
      expect.objectContaining({
        id: PROJECT_STATS_ACTIVITY_ITEM_ID,
        label: '项目统计',
        // order 5 < sitemap(20)，保证位于左侧导航最上方；active 使其成为默认选中项。
        order: 5,
        section: 'main',
        active: true,
        target: { type: 'panel', panelId: PROJECT_STATS_PRIMARY_PANEL_ID },
        relatedViewIds: [PROJECT_STATS_OVERVIEW_VIEW_ID],
      }),
    ]);
    expect(plugin.contributes?.primaryPanels).toEqual([
      expect.objectContaining({
        id: PROJECT_STATS_PRIMARY_PANEL_ID,
        label: '项目统计',
      }),
    ]);
    expect(plugin.contributes?.workbenchViews).toEqual([
      expect.objectContaining({
        id: PROJECT_STATS_OVERVIEW_VIEW_ID,
        label: '项目统计',
      }),
    ]);
  });
});
