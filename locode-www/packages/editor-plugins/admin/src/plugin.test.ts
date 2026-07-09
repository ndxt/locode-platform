import { describe, expect, it } from 'vitest';
import { ADMIN_NAVIGATION_GROUPS } from './admin-navigation';
import { getVisibleAdminNavigationGroups } from './plugin';

describe('admin plugin navigation visibility', () => {
  it('shows department only for orgAdmin', () => {
    const groupIds = getVisibleAdminNavigationGroups(ADMIN_NAVIGATION_GROUPS, 'orgAdmin').map(
      (group) => group.id,
    );

    expect(groupIds).toContain('department');
    expect(groupIds).not.toContain('application');
    expect(groupIds).not.toContain('tenant');
  });

  it('shows application and tenant only for tenantOwner/tenantAdmin', () => {
    const ownerGroupIds = getVisibleAdminNavigationGroups(
      ADMIN_NAVIGATION_GROUPS,
      'tenantOwner',
    ).map((group) => group.id);
    const adminGroupIds = getVisibleAdminNavigationGroups(
      ADMIN_NAVIGATION_GROUPS,
      'tenantAdmin',
    ).map((group) => group.id);

    expect(ownerGroupIds).toContain('application');
    expect(ownerGroupIds).toContain('tenant');
    expect(ownerGroupIds).not.toContain('department');

    expect(adminGroupIds).toContain('application');
    expect(adminGroupIds).toContain('tenant');
    expect(adminGroupIds).not.toContain('department');
  });

  it('hides restricted groups for ordinary roles', () => {
    const groupIds = getVisibleAdminNavigationGroups(ADMIN_NAVIGATION_GROUPS, 'developer').map(
      (group) => group.id,
    );

    expect(groupIds).not.toContain('department');
    expect(groupIds).not.toContain('application');
    expect(groupIds).not.toContain('tenant');
  });
});
