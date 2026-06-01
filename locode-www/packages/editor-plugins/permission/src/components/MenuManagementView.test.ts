import { describe, expect, it } from 'vitest';
import { normalizeMenuFileDocument } from './MenuManagementView';

describe('normalizeMenuFileDocument', () => {
  it('fills missing menu fields so legacy menu files do not crash rendering', () => {
    const normalized = normalizeMenuFileDocument(
      {
        name: '菜单配置',
        menus: [
          {
            id: 'menu-1',
            name: '菜单一',
            children: [
              {
                id: 'menu-1-1',
                name: '子菜单',
                permission: 'system:user',
              },
            ],
          },
        ],
      },
      undefined,
    );

    expect(normalized.menus[0]).toMatchObject({
      id: 'menu-1',
      name: '菜单一',
      route: '',
      component: '',
      permission: '',
      icon: 'icon-menu',
      status: 'enabled',
      visible: true,
      cache: true,
      external: false,
      externalUrl: '',
      openMode: 'internal',
      remark: '',
    });
    expect(normalized.menus[0]?.children?.[0]).toMatchObject({
      id: 'menu-1-1',
      parentId: 'menu-1',
      permission: 'system:user',
      route: '',
      component: '',
    });
  });

  it('drops non-object menu rows and preserves hidden status defaults', () => {
    const normalized = normalizeMenuFileDocument(
      {
        menus: [
          null,
          {
            id: 'hidden-menu',
            name: '隐藏菜单',
            status: 'hidden',
          },
        ],
      },
      '菜单',
    );

    expect(normalized.menus).toHaveLength(1);
    expect(normalized.menus[0]).toMatchObject({
      id: 'hidden-menu',
      status: 'hidden',
      visible: false,
    });
  });
});
