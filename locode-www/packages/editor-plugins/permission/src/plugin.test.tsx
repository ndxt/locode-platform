import { describe, expect, it, vi } from 'vitest';
import { createPermissionPlugin } from './plugin';

vi.mock('@shenbi/editor-ui', () => ({
  ResizableSplitPane: () => null,
}));

describe('createPermissionPlugin', () => {
  it('contributes permission activity, sidebar panel, and workbench views', () => {
    const plugin = createPermissionPlugin();

    expect(plugin.contributes?.activityBarItems?.map((item) => item.id)).toEqual(['permission']);
    expect(plugin.contributes?.activityBarItems?.[0]?.target).toEqual({
      type: 'panel',
      panelId: 'permission',
    });
    expect(plugin.contributes?.activityBarItems?.[0]?.relatedFileTypes).toEqual(['menu']);
    expect(plugin.contributes?.activityBarItems?.[0]?.relatedViewIds).toEqual([
      'permission.menu',
      'permission.role',
      'permission.grant',
      'permission.dataScope',
    ]);
    expect(plugin.contributes?.primaryPanels?.map((panel) => panel.id)).toEqual(['permission']);
    expect(plugin.contributes?.commands?.map((command) => command.id)).toEqual([
      'permission.menu.syncGeneratedMenus',
      'permission.menu.getSyncContext',
      'permission.role.getState',
      'permission.role.create',
      'permission.role.update',
      'permission.role.delete',
      'permission.role.saveMembers',
      'permission.role.saveMenuPermissions',
      'permission.role.saveApiDataPermissions',
    ]);
    expect(plugin.contributes?.workbenchViews?.map((view) => view.id)).toEqual([
      'permission.menu',
      'permission.role',
      'permission.grant',
      'permission.dataScope',
    ]);
  });
});
