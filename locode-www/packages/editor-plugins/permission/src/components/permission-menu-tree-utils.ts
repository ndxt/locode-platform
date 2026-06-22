import type { PermissionMenuItem } from '../types';

export function flattenPermissionMenus(items: PermissionMenuItem[]): PermissionMenuItem[] {
  return items.flatMap((item) => [
    item,
    ...(item.children ? flattenPermissionMenus(item.children) : []),
  ]);
}

export function findPermissionMenu(
  items: PermissionMenuItem[],
  id: string,
): PermissionMenuItem | undefined {
  for (const item of items) {
    if (item.id === id) {
      return item;
    }
    const found = item.children ? findPermissionMenu(item.children, id) : undefined;
    if (found) {
      return found;
    }
  }
  return undefined;
}
