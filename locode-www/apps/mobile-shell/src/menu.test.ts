import { describe, expect, it } from 'vitest';
import { buildShellMenu, splitShellTabs, type ShellMenuEntry } from './menu';

function page(key: string, title = key): ShellMenuEntry {
  return { key, title, pageId: key, pages: [] };
}

describe('buildShellMenu', () => {
  it.each([0, 1, 2, 3, 4, 5, 6, 7, 8])(
    'retains all %i business entries within five bottom destinations',
    (count) => {
      const entries = Array.from({ length: count }, (_, index) => page(String(index)));
      const result = splitShellTabs(entries);
      expect([...result.tabs, ...result.overflow]).toEqual(entries);
      expect(
        result.tabs.length + (result.overflow.length ? 1 : 0) + (count ? 0 : 1) + 2,
      ).toBeLessThanOrEqual(5);
    },
  );
  it('opens a root page directly and lists descendant pages of a folder', () => {
    const menu = buildShellMenu([
      {
        moduleId: 'folder',
        moduleName: '业务',
        moduleType: 'O',
        isInToolbar: 'T',
        orderInd: 1,
        children: [
          {
            moduleId: 'list',
            moduleName: '列表',
            moduleType: 'O',
            isInToolbar: 'T',
            pageCode: 'page-list',
            children: [
              {
                moduleId: 'hidden-under-page',
                moduleType: 'O',
                isInToolbar: 'T',
                pageCode: 'nope',
              },
            ],
          },
          {
            moduleId: 'group',
            moduleName: '分组',
            moduleType: 'C',
            children: [
              {
                moduleId: 'detail',
                moduleName: '详情',
                moduleType: 'O',
                isInToolbar: true,
                pageCode: 'page-detail',
              },
            ],
          },
        ],
      },
      {
        moduleId: 'home',
        moduleName: '首页',
        moduleType: 'O',
        isInToolbar: 'T',
        orderInd: 2,
        pageCode: 'page-home',
        children: [
          {
            moduleId: 'child',
            moduleName: '子页面',
            moduleType: 'O',
            isInToolbar: 'T',
            pageCode: 'page-child',
          },
        ],
      },
    ]);

    expect(menu.overflow).toEqual([]);
    expect(menu.tabs).toEqual([
      {
        key: 'folder',
        title: '业务',
        pages: [
          { key: 'list', title: '列表', pageId: 'page-list' },
          { key: 'detail', title: '详情', pageId: 'page-detail' },
        ],
      },
      { key: 'home', title: '首页', pageId: 'page-home', pages: [] },
    ]);
  });

  it('drops hidden menu subtrees and empty folders', () => {
    const menu = buildShellMenu({
      data: [
        {
          moduleId: 'hidden-root',
          moduleName: '隐藏',
          moduleType: 'O',
          isInToolbar: 'F',
          children: [
            {
              moduleId: 'buried',
              moduleName: '不应出现',
              moduleType: 'O',
              isInToolbar: 'T',
              pageCode: 'buried-page',
            },
          ],
        },
        {
          moduleId: 'container',
          moduleName: '容器',
          moduleType: 'C',
          children: [
            {
              moduleId: 'promoted',
              moduleName: '提升',
              moduleType: 'O',
              isInToolbar: 'T',
              pageCode: 'promoted-page',
              orderInd: 1,
            },
          ],
        },
        {
          moduleId: 'empty-folder',
          moduleName: '空目录',
          moduleType: 'O',
          isInToolbar: 'T',
          orderInd: 2,
        },
      ],
    });

    expect(menu.tabs.map((entry) => entry.key)).toEqual(['promoted']);
    expect(menu.tabs[0]?.pageId).toBe('promoted-page');
  });

  it('reserves chat and profile destinations and moves excess menus into overflow', () => {
    const entries = ['a', 'b', 'c', 'd', 'e', 'f'].map((key) => page(key));
    expect(splitShellTabs(entries.slice(0, 3))).toEqual({
      tabs: entries.slice(0, 3),
      overflow: [],
    });
    expect(splitShellTabs(entries)).toEqual({
      tabs: entries.slice(0, 2),
      overflow: entries.slice(2),
    });
  });
});
