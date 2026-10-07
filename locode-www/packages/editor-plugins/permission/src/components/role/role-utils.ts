import type { PermissionMenuItem } from '../../types';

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
