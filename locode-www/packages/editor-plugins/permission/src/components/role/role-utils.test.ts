import { describe, expect, it } from 'vitest';
import type { PermissionMenuItem } from '../../types';
import { collectMenuIds, filterDisplayableMenuTree } from './role-utils';

function createMenu(
  id: string,
  name: string,
  visible: boolean,
  children?: PermissionMenuItem[],
): PermissionMenuItem {
  return {
    id,
    parentId: null,
    name,
    order: 1,
    status: visible ? 'enabled' : 'hidden',
    route: '',
    component: '',
    permission: '',
    icon: '',
    visible,
    cache: true,
    external: false,
    externalUrl: '',
    openMode: 'internal',
    remark: '',
    ...(children ? { children } : {}),
  };
}

describe('role menu utils', () => {
  it('keeps only displayable menu subtrees for role and grant authorization views', () => {
    const menus = [
      createMenu('business', '空白证管理', true, [
        createMenu('business-list', '空白证入库查询', true),
      ]),
      createMenu('hidden-support', '隐藏辅助模块', false, [
        createMenu('hidden-support-child', '隐藏辅助子项', true),
      ]),
      createMenu('hidden-normal', '隐藏菜单', false),
    ];

    const displayMenus = filterDisplayableMenuTree(menus);

    expect(collectMenuIds(displayMenus)).toEqual(['business', 'business-list']);
  });
});
