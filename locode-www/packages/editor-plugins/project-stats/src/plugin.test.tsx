import { describe, expect, it } from 'vitest';
import { createProjectStatsPlugin } from './plugin';
import { PROJECT_STATS_OVERVIEW_VIEW_ID } from './constants';

describe('editor-plugin-project-stats contributions', () => {
  it('provides the overview view for the shared runtime navigation', () => {
    const plugin = createProjectStatsPlugin();

    expect(plugin.id).toBe('shenbi.plugin.project-stats');
    expect(plugin.contributes?.activityBarItems).toBeUndefined();
    expect(plugin.contributes?.primaryPanels).toBeUndefined();
    expect(plugin.contributes?.workbenchViews).toEqual([
      expect.objectContaining({
        id: PROJECT_STATS_OVERVIEW_VIEW_ID,
        modeId: 'ide',
        label: '项目统计',
        render: expect.any(Function),
      }),
    ]);
  });
});
