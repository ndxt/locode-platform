import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearLocodeModuleListCache } from './application';
import { LocodeBackendVfsAdapter } from './backend-vfs';
import { LocodeApiClient } from './client';

describe('LocodeBackendVfsAdapter', () => {
  afterEach(() => {
    clearLocodeModuleListCache();
    vi.restoreAllMocks();
  });

  it('hides the internal db module and all descendant resource directories', async () => {
    const modules = [
      {
        moduleId: 'app-1_files',
        applicationId: 'app-1',
        moduleName: '内部文件模块（勿删）',
      },
      {
        moduleId: 'app-1_flow',
        applicationId: 'app-1',
        moduleName: '内部流程模块（勿删）',
      },
      {
        moduleId: 'app-1_db',
        applicationId: 'app-1',
        moduleName: '内部资源模块（勿删）',
      },
      {
        moduleId: 'app-1_svc-1',
        applicationId: 'app-1',
        preModuleId: 'app-1_db',
        moduleName: 'AI测试库',
      },
      {
        moduleId: 'app-1_svc-1-child',
        applicationId: 'app-1',
        preModuleId: 'app-1_svc-1',
        moduleName: '内部子目录',
      },
      {
        moduleId: 'visible-module',
        applicationId: 'app-1',
        moduleName: '可见模块',
      },
    ];
    const request = vi.fn(async (path: string) => {
      if (path === '/app/info/app-1') {
        return {
          applicationId: 'app-1',
          appName: '测试应用',
          topUnit: 'unit-1',
        };
      }
      if (path === '/app/module/list/app-1') {
        return modules;
      }
      if (
        path === '/page/info/draft/module/visible-module' ||
        path === '/dde/info/draft/module/visible-module' ||
        path === '/flow/define/module/visible-module/map'
      ) {
        return [];
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    vi.spyOn(LocodeApiClient.prototype, 'request').mockImplementation(
      request as unknown as LocodeApiClient['request'],
    );
    const adapter = new LocodeBackendVfsAdapter({
      source: 'locode',
      projectId: 'app-1',
      applicationId: 'app-1',
    });

    const tree = await adapter.listTree('app-1');

    expect(tree.map((node) => node.id)).toEqual(['visible-module']);
    expect(request).not.toHaveBeenCalledWith(
      '/page/info/draft/module/app-1_svc-1',
      expect.anything(),
    );
    expect(request).not.toHaveBeenCalledWith(
      '/dde/info/draft/module/app-1_svc-1',
      expect.anything(),
    );
    expect(request).not.toHaveBeenCalledWith(
      '/flow/define/module/app-1_svc-1/map',
      expect.anything(),
    );
  });
});
