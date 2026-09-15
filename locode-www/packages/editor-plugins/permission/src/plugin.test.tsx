import { describe, expect, it, vi } from 'vitest';
import { createPermissionPlugin } from './plugin';

vi.mock('@shenbi/editor-ui', () => ({
  ResizableSplitPane: () => null,
}));

describe('createPermissionPlugin', () => {
  it('contributes permission activity, sidebar panel, and workbench views', () => {
    const plugin = createPermissionPlugin();

    expect(plugin.contributes?.activityBarItems).toBeUndefined();
    expect(plugin.contributes?.primaryPanels).toBeUndefined();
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
    ]);
  });
});
