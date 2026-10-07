import { describe, expect, it } from 'vitest';
import { CircleDot } from 'lucide-react';
import { changeLanguage } from '@shenbi/i18n';
import { createIssuesPlugin } from './plugin';
import {
  ISSUES_ACTIVITY_ITEM_ID,
  ISSUES_COMPOSE_VIEW_ID,
  ISSUES_DETAIL_VIEW_ID,
  ISSUES_LIST_VIEW_ID,
  ISSUES_PRIMARY_PANEL_ID,
  ISSUES_STATS_VIEW_ID,
} from './constants';

describe('Issues plugin manifest', () => {
  it('relabels the same contributions and handlers in both locales', async () => {
    await changeLanguage('zh-CN');
    const plugin = createIssuesPlugin();
    const activity = plugin.contributes!.activityBarItems![0]!;
    const panel = plugin.contributes!.primaryPanels![0]!;
    const command = plugin.contributes!.commands![0]!;
    const render = panel.render;
    const execute = command.execute;
    expect(activity.label).toBe('任务');
    expect(command.title).toBe('保存当前任务');
    expect(Object.getOwnPropertyDescriptor(activity, 'label')?.get).toBeTypeOf('function');
    await changeLanguage('en-US');
    expect(activity.label).toBe('Issues');
    expect(activity.target?.type === 'workbenchMode' && activity.target.label).toBe('Issue list');
    expect(panel.label).toBe('Issues');
    expect(command.title).toBe('Save current issue');
    expect(command.category).toBe('Issues');
    expect(panel.render).toBe(render);
    expect(command.execute).toBe(execute);
    await changeLanguage('zh-CN');
    expect(activity.label).toBe('任务');
  });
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
  it('associates only issue views with the activity entry, keeping Test Center independent', () => {
    const plugin = createIssuesPlugin();
    expect(plugin.contributes?.activityBarItems?.[0]?.relatedViewIds).toEqual([
      ISSUES_LIST_VIEW_ID,
      ISSUES_STATS_VIEW_ID,
      ISSUES_DETAIL_VIEW_ID,
      ISSUES_COMPOSE_VIEW_ID,
    ]);
  });
});
