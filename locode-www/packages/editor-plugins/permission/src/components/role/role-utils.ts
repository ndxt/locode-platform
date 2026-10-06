import { permissionText } from '../../i18n';
import type { PermissionMenuItem, PermissionRole, PermissionUser } from '../../types';

export const ROLE_STATUS_LABELS: Record<PermissionRole['status'], string> = {
  enabled: permissionText('enabled'),
  disabled: permissionText('disabled'),
};

export function getUserInitials(name: string): string {
  return name.trim().slice(0, 1).toUpperCase();
}

export function getRoleUsers(role: PermissionRole, users: PermissionUser[]): PermissionUser[] {
  const userMap = new Map(users.map((user) => [user.id, user]));
  return role.userIds.flatMap((userId) => {
    const user = userMap.get(userId);
    return user ? [user] : [];
  });
}

export function collectMenuIds(items: PermissionMenuItem[]): string[] {
  return items.flatMap((item) => [
    item.id,
    ...(item.children ? collectMenuIds(item.children) : []),
  ]);
}

export function getMenuChildrenIds(item: PermissionMenuItem): string[] {
  return item.children ? collectMenuIds(item.children) : [];
}

export function isDisplayableMenuItem(item: PermissionMenuItem): boolean {
  return item.visible && item.status !== 'hidden';
}

export function filterDisplayableMenuTree(items: PermissionMenuItem[]): PermissionMenuItem[] {
  return items.flatMap((item) => {
    if (!isDisplayableMenuItem(item)) {
      return [];
    }
    const children = item.children ? filterDisplayableMenuTree(item.children) : [];
    return [
      {
        ...item,
        ...(children.length > 0 ? { children } : {}),
      },
    ];
  });
}
