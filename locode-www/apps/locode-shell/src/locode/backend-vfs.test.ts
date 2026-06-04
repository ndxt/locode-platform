import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PageSchema } from '@shenbi/schema';
import { clearLocodeModuleListCache } from './application';
import { LocodeBackendVfsAdapter } from './backend-vfs';
import { LocodeApiClient } from './client';

function createPageContent(id: string, name: string): PageSchema {
  return {
    id,
    name,
    state: {},
    params: {},
    methods: {},
    lifecycle: {},
    body: [],
    dialogs: [],
  };
}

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

  it('creates page drafts with the requested file id', async () => {
    const request = vi.fn(
      async (path: string, options?: { method?: string; body?: Record<string, unknown> }) => {
        if (path === '/app/info/app-1') {
          return {
            applicationId: 'app-1',
            appName: '测试应用',
            topUnit: 'unit-1',
          };
        }
        if (path === '/page/info/draft' && options?.method === 'POST') {
          return { pageId: options.body?.pageId };
        }
        if (path === '/app/module/list/app-1') {
          return [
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
              moduleId: 'visible-module',
              applicationId: 'app-1',
              moduleName: '可见模块',
            },
          ];
        }
        if (path === '/page/info/draft/module/visible-module') {
          return [
            {
              pageId: 'page-json-id',
              applicationId: 'app-1',
              moduleId: 'visible-module',
              pageName: '指定页面',
            },
          ];
        }
        if (
          path === '/dde/info/draft/module/visible-module' ||
          path === '/flow/define/module/visible-module/map'
        ) {
          return [];
        }
        throw new Error(`Unexpected request: ${path}`);
      },
    );
    vi.spyOn(LocodeApiClient.prototype, 'request').mockImplementation(
      request as unknown as LocodeApiClient['request'],
    );
    const adapter = new LocodeBackendVfsAdapter({
      source: 'locode',
      projectId: 'app-1',
      applicationId: 'app-1',
      moduleId: 'visible-module',
    });

    const node = await adapter.createFile(
      'app-1',
      null,
      '指定页面',
      'page',
      createPageContent('page-json-id', '指定页面'),
      { id: 'page-json-id' },
    );

    expect(node.id).toBe('page-json-id');
    expect(request).toHaveBeenCalledWith(
      '/page/info/draft',
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({
          pageId: 'page-json-id',
          pageName: '指定页面',
        }),
      }),
    );
  });

  it('creates mobile page drafts through the page backend API', async () => {
    const request = vi.fn(
      async (path: string, options?: { method?: string; body?: Record<string, unknown> }) => {
        if (path === '/app/info/app-1') {
          return {
            applicationId: 'app-1',
            appName: '测试应用',
            topUnit: 'unit-1',
          };
        }
        if (path === '/page/info/draft' && options?.method === 'POST') {
          return { pageId: options.body?.pageId };
        }
        if (path === '/app/module/list/app-1') {
          return [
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
              moduleId: 'visible-module',
              applicationId: 'app-1',
              moduleName: '可见模块',
            },
          ];
        }
        if (path === '/page/info/draft/module/visible-module') {
          return [
            {
              pageId: 'mobile-json-id',
              applicationId: 'app-1',
              moduleId: 'visible-module',
              pageName: '移动页面',
            },
          ];
        }
        if (
          path === '/dde/info/draft/module/visible-module' ||
          path === '/flow/define/module/visible-module/map'
        ) {
          return [];
        }
        throw new Error(`Unexpected request: ${path}`);
      },
    );
    vi.spyOn(LocodeApiClient.prototype, 'request').mockImplementation(
      request as unknown as LocodeApiClient['request'],
    );
    const adapter = new LocodeBackendVfsAdapter({
      source: 'locode',
      projectId: 'app-1',
      applicationId: 'app-1',
      moduleId: 'visible-module',
    });

    const node = await adapter.createFile(
      'app-1',
      null,
      '移动页面',
      'mobile',
      {
        ...createPageContent('mobile-json-id', '移动页面'),
        viewport: { mode: 'content', widthMode: 'fixed', width: 375 },
      },
      { id: 'mobile-json-id' },
    );

    expect(node.id).toBe('mobile-json-id');
    expect(node.fileType).toBe('mobile');
    expect(request).toHaveBeenCalledWith(
      '/page/info/draft',
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({
          pageId: 'mobile-json-id',
          pageName: '移动页面',
          pageDefinition: expect.stringContaining('"surface":"mobile"'),
        }),
      }),
    );
  });

  it('throws when the backend returns a different requested file id', async () => {
    const request = vi.fn(async (path: string, options?: { method?: string }) => {
      if (path === '/app/info/app-1') {
        return {
          applicationId: 'app-1',
          appName: '测试应用',
          topUnit: 'unit-1',
        };
      }
      if (path === '/page/info/draft' && options?.method === 'POST') {
        return { pageId: 'backend-page-id' };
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
      moduleId: 'visible-module',
    });

    await expect(
      adapter.createFile(
        'app-1',
        null,
        '指定页面',
        'page',
        createPageContent('page-json-id', '指定页面'),
        { id: 'page-json-id' },
      ),
    ).rejects.toThrow('后台返回的文件ID与请求不一致: page-json-id -> backend-page-id');
  });
});
