import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  groupApplicationMenuModulesByParent,
  loadApplicationMenuModules,
} from './application-menu';

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
}));

vi.mock('../../../locode-shell/src/locode/client', () => ({
  LocodeApiClient: vi.fn(function LocodeApiClient() {
    return { request: mocks.request };
  }),
}));

describe('loadApplicationMenuModules', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads the authorized module tree and flattens it using the response hierarchy', async () => {
    mocks.request.mockResolvedValue([
      {
        moduleId: 'root-late',
        moduleName: '晚排序菜单',
        moduleType: 'O',
        isInToolbar: 'T',
        preModuleId: 'stale-root',
        orderInd: '20',
        iconUri: 'late-icon',
        children: [
          {
            id: 'child-page',
            name: '子页面',
            moduleType: 'O',
            isInToolbar: true,
            preModuleId: 'wrong-parent',
            orderInd: 1,
            pageCode: 'page-child',
            moduleUrl: '/child',
          },
        ],
      },
      {
        moduleId: 'root-early',
        moduleName: '早排序菜单',
        moduleType: 'O',
        isInToolbar: 'T',
        orderInd: 10,
      },
    ]);

    await expect(loadApplicationMenuModules('app /cn')).resolves.toEqual([
      {
        moduleId: 'root-early',
        moduleName: '早排序菜单',
        moduleType: 'O',
        preModuleId: 'app /cn',
        pageCode: undefined,
        moduleUrl: undefined,
        iconUri: undefined,
        orderInd: 10,
      },
      {
        moduleId: 'root-late',
        moduleName: '晚排序菜单',
        moduleType: 'O',
        preModuleId: 'app /cn',
        pageCode: undefined,
        moduleUrl: undefined,
        iconUri: 'late-icon',
        orderInd: 20,
      },
      {
        moduleId: 'child-page',
        moduleName: '子页面',
        moduleType: 'O',
        preModuleId: 'root-late',
        pageCode: 'page-child',
        moduleUrl: '/child',
        iconUri: undefined,
        orderInd: 1,
      },
    ]);
    expect(mocks.request).toHaveBeenCalledOnce();
    expect(mocks.request).toHaveBeenCalledWith('/sys/auth/modules/app%20%2Fcn');
  });

  it('filters non-menu nodes and promotes visible descendants to the nearest visible ancestor', async () => {
    mocks.request.mockResolvedValue([
      {
        moduleId: 'hidden-root',
        moduleName: '隐藏根节点',
        moduleType: 'O',
        isInToolbar: 'F',
        children: [
          {
            moduleId: 'promoted-root',
            moduleName: '提升到应用根',
            moduleType: 'O',
            isInToolbar: 'T',
            orderInd: 2,
          },
        ],
      },
      {
        moduleId: 'non-menu-root',
        moduleName: '非菜单根节点',
        moduleType: 'C',
        isInToolbar: 'T',
        children: [
          {
            moduleId: 'first-promoted-root',
            moduleName: '首个提升菜单',
            moduleType: 'O',
            isInToolbar: true,
            orderInd: 1,
          },
        ],
      },
      {
        moduleId: 'visible-root',
        moduleName: '可见根节点',
        moduleType: 'O',
        isInToolbar: 'T',
        orderInd: 3,
        children: [
          {
            moduleId: 'hidden-child',
            moduleName: '隐藏子节点',
            moduleType: 'O',
            isInToolbar: false,
            children: [
              {
                moduleId: 'promoted-child',
                moduleName: '提升到可见父节点',
                moduleType: 'O',
                isInToolbar: 'T',
                orderInd: 1,
              },
            ],
          },
        ],
      },
    ]);

    const modules = await loadApplicationMenuModules('app-1');

    expect(modules.map((item) => item.moduleId)).toEqual([
      'first-promoted-root',
      'promoted-root',
      'visible-root',
      'promoted-child',
    ]);
    expect(modules.find((item) => item.moduleId === 'first-promoted-root')?.preModuleId).toBe(
      'app-1',
    );
    expect(modules.find((item) => item.moduleId === 'promoted-root')?.preModuleId).toBe('app-1');
    expect(modules.find((item) => item.moduleId === 'promoted-child')?.preModuleId).toBe(
      'visible-root',
    );
  });

  it('sorts every resulting sibling group by orderInd and keeps source order for ties', async () => {
    mocks.request.mockResolvedValue([
      {
        moduleId: 'root-unsorted',
        moduleName: '未排序根节点',
        moduleType: 'O',
        isInToolbar: 'T',
      },
      {
        moduleId: 'root-tie-first',
        moduleName: '同序号一',
        moduleType: 'O',
        isInToolbar: 'T',
        orderInd: 1,
        children: [
          {
            moduleId: 'child-tie-first',
            moduleName: '子菜单一',
            moduleType: 'O',
            isInToolbar: 'T',
            orderInd: 5,
          },
          {
            moduleId: 'child-early',
            moduleName: '子菜单提前',
            moduleType: 'O',
            isInToolbar: 'T',
            orderInd: 2,
          },
          {
            moduleId: 'child-tie-second',
            moduleName: '子菜单二',
            moduleType: 'O',
            isInToolbar: 'T',
            orderInd: 5,
          },
        ],
      },
      {
        moduleId: 'root-tie-second',
        moduleName: '同序号二',
        moduleType: 'O',
        isInToolbar: 'T',
        orderInd: 1,
      },
    ]);

    const modules = await loadApplicationMenuModules('app-1');
    const groups = groupApplicationMenuModulesByParent(modules, 'app-1');

    expect(groups.get('app-1')?.map((item) => item.moduleId)).toEqual([
      'root-tie-first',
      'root-tie-second',
      'root-unsorted',
    ]);
    expect(groups.get('root-tie-first')?.map((item) => item.moduleId)).toEqual([
      'child-early',
      'child-tie-first',
      'child-tie-second',
    ]);
  });

  it('returns an empty menu when the authorized endpoint has no modules', async () => {
    mocks.request.mockResolvedValue([]);

    await expect(loadApplicationMenuModules('empty-app')).resolves.toEqual([]);
    expect(mocks.request).toHaveBeenCalledOnce();
    expect(mocks.request).toHaveBeenCalledWith('/sys/auth/modules/empty-app');
  });

  it('propagates authorized endpoint failures without requesting the full module list', async () => {
    const error = new Error('菜单权限接口失败');
    mocks.request.mockRejectedValue(error);

    await expect(loadApplicationMenuModules('app-1')).rejects.toBe(error);
    expect(mocks.request).toHaveBeenCalledOnce();
    expect(mocks.request).toHaveBeenCalledWith('/sys/auth/modules/app-1');
  });
});
