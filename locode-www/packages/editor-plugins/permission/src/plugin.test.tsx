import { describe, expect, it } from 'vitest';
import { createPermissionPlugin } from './plugin';

describe('createPermissionPlugin', () => {
  it('contributes permission activity, sidebar panel, and workbench views', () => {
    const plugin = createPermissionPlugin();

    expect(plugin.contributes?.activityBarItems?.map((item) => item.id)).toEqual(['permission']);
    expect(plugin.contributes?.activityBarItems?.[0]?.target).toEqual({
      type: 'panel',
      panelId: 'permission',
    });
    expect(plugin.contributes?.primaryPanels?.map((panel) => panel.id)).toEqual(['permission']);
    expect(plugin.contributes?.commands?.map((command) => command.id)).toEqual([
      'permission.menu.syncGeneratedMenus',
      'permission.menu.getSyncContext',
    ]);
    expect(plugin.contributes?.workbenchViews?.map((view) => view.id)).toEqual([
      'permission.menu',
      'permission.role',
      'permission.grant',
      'permission.org',
      'permission.user',
    ]);
  });
});
