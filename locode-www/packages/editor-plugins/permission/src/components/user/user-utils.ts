import type {
  PermissionOrgMember,
  PermissionOrgUnit,
  PermissionRole,
  PermissionRoleUserGrant,
  PermissionUser,
} from '../../types';
import { collectOrgDescendantIds, findOrgUnit, flattenOrgUnits } from '../org/org-utils';

export const USER_STATUS_LABELS: Record<PermissionUser['status'], string> = {
  active: '在职',
  disabled: '停用',
};

export const USER_TYPE_LABELS: Record<NonNullable<PermissionUser['userType']>, string> = {
  normal: '普通用户',
  admin: '管理员',
  external: '外部用户',
};

export interface UserFilters {
  keyword: string;
  orgId: string;
  duty: string;
  position: string;
  phone: string;
  tag: string;
  includeChildren: boolean;
}

export interface UserListRow {
  user: PermissionUser;
  primaryOrgName: string;
  orgMembers: PermissionOrgMember[];
}

export interface UserCleanupResult {
  roles: PermissionRole[];
  orgMembers: PermissionOrgMember[];
}

function getAllowedOrgIds(orgUnits: PermissionOrgUnit[], orgId: string, includeChildren: boolean) {
  if (!orgId) {
    return undefined;
  }
  const org = findOrgUnit(orgUnits, orgId);
  if (!org) {
    return new Set([orgId]);
  }
  return new Set([org.id, ...(includeChildren ? collectOrgDescendantIds(org) : [])]);
}

export function getUserPrimaryOrgName(user: PermissionUser, orgUnits: PermissionOrgUnit[]): string {
  const org = user.primaryOrgId ? findOrgUnit(orgUnits, user.primaryOrgId) : undefined;
  return org?.name ?? user.org;
}

export function filterUsers(
  users: PermissionUser[],
  orgMembers: PermissionOrgMember[],
  orgUnits: PermissionOrgUnit[],
  filters: UserFilters,
): UserListRow[] {
  const normalizedKeyword = filters.keyword.trim().toLowerCase();
  const normalizedPhone = filters.phone.trim().toLowerCase();
  const normalizedTag = filters.tag.trim().toLowerCase();
  const allowedOrgIds = getAllowedOrgIds(orgUnits, filters.orgId, filters.includeChildren);
  const orgRows = flattenOrgUnits(orgUnits);
  const orgNameMap = new Map(orgRows.map((org) => [org.id, org.name]));

  return users
    .map((user) => ({
      user,
      primaryOrgName: getUserPrimaryOrgName(user, orgUnits),
      orgMembers: orgMembers.filter((member) => member.userId === user.id),
    }))
    .filter(({ user, primaryOrgName, orgMembers: userOrgMembers }) => {
      const keywordMatched =
        !normalizedKeyword ||
        [
          user.name,
          user.account,
          user.phone,
          user.email,
          user.employeeNo,
          primaryOrgName,
          ...(user.tags ?? []),
        ]
          .join(' ')
          .toLowerCase()
          .includes(normalizedKeyword);
      const phoneMatched =
        !normalizedPhone ||
        [user.phone, user.account].join(' ').toLowerCase().includes(normalizedPhone);
      const tagMatched =
        !normalizedTag ||
        (user.tags ?? []).some((tag) => tag.toLowerCase().includes(normalizedTag));
      const orgMatched =
        !allowedOrgIds ||
        allowedOrgIds.has(user.primaryOrgId ?? '') ||
        userOrgMembers.some((member) => allowedOrgIds.has(member.orgId));
      const dutyMatched =
        !filters.duty || userOrgMembers.some((member) => member.duty === filters.duty);
      const positionMatched =
        !filters.position || userOrgMembers.some((member) => member.position === filters.position);

      return (
        keywordMatched && phoneMatched && tagMatched && orgMatched && dutyMatched && positionMatched
      );
    })
    .sort((a, b) => {
      const orderDelta = (a.user.order ?? 0) - (b.user.order ?? 0);
      if (orderDelta !== 0) {
        return orderDelta;
      }
      return a.user.account.localeCompare(b.user.account);
    })
    .map((row) => ({
      ...row,
      primaryOrgName: orgNameMap.get(row.user.primaryOrgId ?? '') ?? row.primaryOrgName,
    }));
}

export function cleanupUserReferences(
  userId: string,
  roles: PermissionRole[],
  orgMembers: PermissionOrgMember[],
): UserCleanupResult {
  return {
    roles: roles.map((role) => {
      const memberGrants = role.memberGrants?.filter((grant) => grant.userId !== userId);
      return {
        ...role,
        userIds: role.userIds.filter((id) => id !== userId),
        ...(role.memberGrants ? { memberGrants: memberGrants ?? [] } : {}),
      };
    }),
    orgMembers: orgMembers.filter((member) => member.userId !== userId),
  };
}

export function upsertUserRoleGrant(
  roles: PermissionRole[],
  roleId: string,
  grant: PermissionRoleUserGrant,
): PermissionRole[] {
  return roles.map((role) => {
    if (role.id !== roleId) {
      return role;
    }
    const existingGrants =
      role.memberGrants ??
      role.userIds.map((userId) => ({ userId, effectiveAt: '2026-01-01', expireAt: '' }));
    const exists = existingGrants.some((item) => item.userId === grant.userId);
    const memberGrants = exists
      ? existingGrants.map((item) => (item.userId === grant.userId ? { ...item, ...grant } : item))
      : [...existingGrants, grant];
    return {
      ...role,
      memberGrants,
      userIds: memberGrants.map((item) => item.userId),
    };
  });
}

export function removeUserRoleGrant(
  roles: PermissionRole[],
  roleId: string,
  userId: string,
): PermissionRole[] {
  return roles.map((role) => {
    if (role.id !== roleId) {
      return role;
    }
    const memberGrants = (
      role.memberGrants ??
      role.userIds.map((id) => ({ userId: id, effectiveAt: '2026-01-01', expireAt: '' }))
    ).filter((grant) => grant.userId !== userId);
    return {
      ...role,
      memberGrants,
      userIds: memberGrants.map((grant) => grant.userId),
    };
  });
}
