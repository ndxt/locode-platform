import { afterEach, describe, expect, it } from 'vitest';
import { createApplicationMapPlugin } from './plugin';
import {
  APPLICATION_MAP_INSPECTOR_ID,
  APPLICATION_MAP_PANEL_ID,
  APPLICATION_MAP_WORKBENCH_VIEW_ID,
} from './constants';
import {
  clearPublishedApplicationMapPlanSession,
  getPublishedApplicationMapPlanSession,
} from './store';

afterEach(() => clearPublishedApplicationMapPlanSession('app-1'));

describe('application map plugin', () => {
  it('overrides the sitemap activity item and composes panel, workspace and inspector', () => {
    const plugin = createApplicationMapPlugin({ applicationName: '示例应用' });
    const activity = plugin.contributes?.activityBarItems?.find((item) => item.id === 'sitemap');
    expect(activity?.target).toEqual({
      type: 'workbenchMode',
      modeId: 'ide',
      panelId: APPLICATION_MAP_PANEL_ID,
      viewId: APPLICATION_MAP_WORKBENCH_VIEW_ID,
      label: '网站地图',
    });
    expect(
      plugin.contributes?.primaryPanels?.some((item) => item.id === APPLICATION_MAP_PANEL_ID),
    ).toBe(true);
    expect(
      plugin.contributes?.workbenchViews?.some(
        (item) => item.id === APPLICATION_MAP_WORKBENCH_VIEW_ID,
      ),
    ).toBe(true);
    expect(
      plugin.contributes?.inspectorTabs?.some((item) => item.id === APPLICATION_MAP_INSPECTOR_ID),
    ).toBe(true);
    expect(plugin.contributes?.commands?.map((item) => item.id)).toEqual(
      expect.arrayContaining([
        'applicationMap.scan',
        'applicationMap.save',
        'applicationMap.confirmBaseline',
      ]),
    );
  });

  it('retains plan updates even when the map workspace is not mounted yet', async () => {
    const plugin = createApplicationMapPlugin({ showWorkbench: false });
    expect(plugin.contributes?.activityBarItems?.[0]).toMatchObject({
      id: 'sitemap',
      hidden: true,
    });
    expect(plugin.contributes?.primaryPanels).toEqual([]);
    expect(plugin.contributes?.workbenchViews).toEqual([]);
    expect(plugin.contributes?.inspectorTabs).toEqual([]);
    expect(plugin.contributes?.commands?.map((item) => item.id)).toEqual([
      'applicationMap.planSessionUpdated',
    ]);
    const command = plugin.contributes?.commands?.find(
      (item) => item.id === 'applicationMap.planSessionUpdated',
    );
    const result = await command?.execute({} as never, {
      applicationId: 'app-1',
      planId: 'plan-before-workspace',
    });

    expect(result).toEqual({ accepted: true });
    expect(command?.when).toBe('false');
    expect(getPublishedApplicationMapPlanSession('app-1')?.planId).toBe('plan-before-workspace');
  });
});
