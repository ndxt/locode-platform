import { describe, expect, it, vi } from 'vitest';
import { ADMIN_NAVIGATION_GROUPS } from './admin-navigation';
import { getVisibleAdminNavigationGroups } from './admin-permissions';
import { createAdminPlugin } from './plugin';

vi.mock('./components/AdminWorkbenchView', () => ({ AdminWorkbenchView: () => null }));

describe('admin plugin navigation visibility', () => {
  it.each(['tenantMember', 'orgAdmin', 'tenantOwner'])(
    'registers management navigation only in admin mode for %s',
    (tenantRole) => {
      const plugin = createAdminPlugin({ runtimeContext: { topUnit: 'system', tenantRole } });
      const items = plugin.contributes!.activityBarItems!;
      const expectedGroupIds = getVisibleAdminNavigationGroups(
        ADMIN_NAVIGATION_GROUPS,
        'system',
        tenantRole,
      ).map((group) => `admin.group.${group.id}`);

      expect(items.map((item) => item.id)).toEqual([
        'admin.myApplications',
        ...expectedGroupIds,
        'admin.personalSettings',
      ]);
      expect(items.every((item) => item.modeId === 'admin')).toBe(true);
      expect(items.every((item) => item.target?.type === 'workbenchMode')).toBe(true);
      expect(items.map((item) => item.target)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ modeId: 'admin', viewId: 'admin.myApplications' }),
          expect.objectContaining({ modeId: 'admin', viewId: 'admin.personalSettings' }),
        ]),
      );
    },
  );

  it('shows department only for orgAdmin', () => {
    const groupIds = getVisibleAdminNavigationGroups(
      ADMIN_NAVIGATION_GROUPS,
      'system',
      'orgAdmin',
    ).map((group) => group.id);

    expect(groupIds).toContain('department');
    expect(groupIds).not.toContain('application');
    expect(groupIds).not.toContain('tenant');
  });

  it('shows application for tenantOwner/tenantAdmin and tenant only under system', () => {
    const systemTenantGroup = getVisibleAdminNavigationGroups(
      ADMIN_NAVIGATION_GROUPS,
      'system',
      'tenantOwner',
    ).find((group) => group.id === 'tenant');
    const nonSystemTenantGroup = getVisibleAdminNavigationGroups(
      ADMIN_NAVIGATION_GROUPS,
      'tenant-01',
      'tenantOwner',
    ).find((group) => group.id === 'tenant');

    const ownerGroupIds = getVisibleAdminNavigationGroups(
      ADMIN_NAVIGATION_GROUPS,
      'system',
      'tenantOwner',
    ).map((group) => group.id);
    const adminGroupIds = getVisibleAdminNavigationGroups(
      ADMIN_NAVIGATION_GROUPS,
      'system',
      'tenantAdmin',
    ).map((group) => group.id);

    expect(ownerGroupIds).toContain('application');
    expect(ownerGroupIds).toContain('tenant');
    expect(ownerGroupIds).not.toContain('department');
    expect(systemTenantGroup?.items.map((item) => item.id)).toContain('admin.tenant');

    expect(adminGroupIds).toContain('application');
    expect(adminGroupIds).toContain('tenant');
    expect(adminGroupIds).not.toContain('department');

    expect(nonSystemTenantGroup?.items.map((item) => item.id)).not.toContain('admin.tenant');
  });

  it('hides restricted groups for ordinary roles', () => {
    const groupIds = getVisibleAdminNavigationGroups(
      ADMIN_NAVIGATION_GROUPS,
      'system',
      'tenantMember',
    ).map((group) => group.id);

    expect(groupIds).not.toContain('department');
    expect(groupIds).not.toContain('application');
    expect(groupIds).not.toContain('tenant');
  });
});
