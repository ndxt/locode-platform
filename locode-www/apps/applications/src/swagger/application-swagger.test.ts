import { describe, expect, it, vi } from 'vitest';
import {
  type ApplicationSwaggerClient,
  buildApplicationSwaggerSpec,
  loadApplicationSwaggerGroups,
} from './application-swagger';

function createSwaggerExtProps(title: string, path: string, warnings: string[] = []) {
  return {
    swagger: {
      ...(warnings.length > 0 ? { warnings } : {}),
      spec: {
        openapi: '3.0.3',
        info: { title, version: '1.0.0' },
        paths: {
          [path]: {
            post: {
              summary: title,
              responses: { '200': { description: 'OK' } },
            },
          },
        },
      },
    },
  };
}

function createFileTree(apiIds: string[]) {
  return {
    version: 1,
    applicationId: 'app-1',
    updatedAt: '2026-07-10T00:00:00.000Z',
    tombstones: [],
    nodes: [
      {
        id: 'dir-blank',
        type: 'directory',
        name: '空白证管理',
        parentId: null,
        createdAt: 1,
        updatedAt: 1,
      },
      ...apiIds.map((id, index) => ({
        id: `file-${id}`,
        type: 'file',
        fileType: 'api',
        name: `接口${index + 1}`,
        parentId: 'dir-blank',
        remoteId: id,
        remoteModuleId: 'app-1_files',
        createdAt: 1,
        updatedAt: 1,
      })),
    ],
  };
}

describe('application swagger loader', () => {
  it('loads swagger directly from the application API draft list and groups by directory', async () => {
    const request = vi.fn(async (path: string, options?: unknown): Promise<unknown> => {
      if (path === '/app/module/tableDesign/app-1_files') {
        return { locodeIde: { fileTree: createFileTree(['api-1', 'api-2']) } };
      }
      if (path === '/dde/info/draft/module/app-1_files') {
        expect(options).toEqual({ query: { pageNo: 1, pageSize: 500 } });
        return {
          list: [
            {
              optApiId: 'api-1',
              optName: '空白证入库查询',
              extProps: createSwaggerExtProps('空白证入库查询', '/blank-cert/in/query', [
                '动态脚本结果未解析',
              ]),
            },
            { optApiId: 'api-2', optName: '未生成 Swagger', extProps: {} },
          ],
          totalRows: 2,
        };
      }
      throw new Error(`unexpected request: ${path}`);
    });

    const result = await loadApplicationSwaggerGroups(
      { request: request as ApplicationSwaggerClient['request'] },
      'app-1',
    );

    expect(result.groups).toHaveLength(1);
    expect(result.groups[0]?.folderPath).toBe('空白证管理');
    expect(result.groups[0]?.apis.map((api) => api.name)).toEqual(['空白证入库查询']);
    expect(result.groups[0]?.apis[0]?.warnings).toEqual(['动态脚本结果未解析']);
    expect(result.totalApiCount).toBe(2);
    expect(result.swaggerApiCount).toBe(1);
    expect(result.failedApiCount).toBe(0);
    expect(result.warnings).toEqual([]);
    expect(request).not.toHaveBeenCalledWith('/dde/info/draft/api-1');
  });

  it('reads API detail only when the draft list omits extProps and accepts JSON strings', async () => {
    const request = vi.fn(async (path: string): Promise<unknown> => {
      if (path === '/app/module/tableDesign/app-1_files') {
        return { locodeIde: { fileTree: createFileTree(['api-1']) } };
      }
      if (path === '/dde/info/draft/module/app-1_files') {
        return { list: [{ optApiId: 'api-1', optName: '空白证申请保存' }], totalRows: 1 };
      }
      if (path === '/dde/info/draft/api-1') {
        return {
          optApiId: 'api-1',
          optName: '空白证申请保存',
          extProps: JSON.stringify(
            createSwaggerExtProps('空白证申请保存', '/blank-cert/apply/save'),
          ),
        };
      }
      throw new Error(`unexpected request: ${path}`);
    });

    const result = await loadApplicationSwaggerGroups(
      { request: request as ApplicationSwaggerClient['request'] },
      'app-1',
    );

    expect(result.swaggerApiCount).toBe(1);
    expect(result.failedApiCount).toBe(0);
    expect(request).toHaveBeenCalledWith('/dde/info/draft/api-1');
  });

  it('paginates the application API draft list with 500 rows per page', async () => {
    const firstPage = Array.from({ length: 500 }, (_, index) => ({
      optApiId: `api-${index}`,
      optName: `接口${index}`,
      extProps: {},
    }));
    const request = vi.fn(
      async (path: string, options?: { query?: { pageNo?: number } }): Promise<unknown> => {
        if (path === '/app/module/tableDesign/app-1_files') {
          return { locodeIde: { fileTree: createFileTree([]) } };
        }
        if (path === '/dde/info/draft/module/app-1_files') {
          return options?.query?.pageNo === 1
            ? { list: firstPage, totalRows: 501 }
            : { list: [{ optApiId: 'api-500', optName: '接口500', extProps: {} }], totalRows: 501 };
        }
        throw new Error(`unexpected request: ${path}`);
      },
    );

    const result = await loadApplicationSwaggerGroups(
      { request: request as ApplicationSwaggerClient['request'] },
      'app-1',
    );

    expect(result.totalApiCount).toBe(501);
    expect(request).toHaveBeenCalledWith('/dde/info/draft/module/app-1_files', {
      query: { pageNo: 2, pageSize: 500 },
    });
  });

  it('keeps swagger documents under uncategorized when both file tree sources fail', async () => {
    const request = vi.fn(async (path: string): Promise<unknown> => {
      if (path.startsWith('/app/module/')) {
        throw new Error('file tree unavailable');
      }
      if (path === '/dde/info/draft/module/app-1_files') {
        return {
          list: [
            {
              optApiId: 'api-1',
              optName: '空白证使用查询',
              extProps: createSwaggerExtProps('空白证使用查询', '/blank-cert/use/query'),
            },
          ],
          totalRows: 1,
        };
      }
      throw new Error(`unexpected request: ${path}`);
    });

    const result = await loadApplicationSwaggerGroups(
      { request: request as ApplicationSwaggerClient['request'] },
      'app-1',
    );

    expect(result.groups[0]?.folderPath).toBe('未分类');
    expect(result.warnings).toContain('文件树读取失败，接口将归入“未分类”');
  });

  it('returns remaining documents and warnings when an API detail request fails', async () => {
    const request = vi.fn(async (path: string): Promise<unknown> => {
      if (path === '/app/module/tableDesign/app-1_files') {
        return { locodeIde: { fileTree: createFileTree(['api-1', 'api-2']) } };
      }
      if (path === '/dde/info/draft/module/app-1_files') {
        return {
          list: [
            { optApiId: 'api-1', optName: '接口一' },
            { optApiId: 'api-2', optName: '接口二' },
          ],
          totalRows: 2,
        };
      }
      if (path === '/dde/info/draft/api-1') {
        return {
          optApiId: 'api-1',
          optName: '接口一',
          extProps: createSwaggerExtProps('接口一', '/api/one'),
        };
      }
      if (path === '/dde/info/draft/api-2') {
        throw new Error('detail unavailable');
      }
      throw new Error(`unexpected request: ${path}`);
    });

    const result = await loadApplicationSwaggerGroups(
      { request: request as ApplicationSwaggerClient['request'] },
      'app-1',
    );

    expect(result.swaggerApiCount).toBe(1);
    expect(result.failedApiCount).toBe(1);
    expect(result.warnings).toContain('接口“接口二”（api-2）详情读取失败：detail unavailable');
  });

  it('reports an invalid API detail response instead of treating it as missing swagger', async () => {
    const request = vi.fn(async (path: string): Promise<unknown> => {
      if (path === '/app/module/tableDesign/app-1_files') {
        return { locodeIde: { fileTree: createFileTree(['api-1']) } };
      }
      if (path === '/dde/info/draft/module/app-1_files') {
        return { list: [{ optApiId: 'api-1', optName: '接口一' }], totalRows: 1 };
      }
      if (path === '/dde/info/draft/api-1') {
        return null;
      }
      throw new Error(`unexpected request: ${path}`);
    });

    const result = await loadApplicationSwaggerGroups(
      { request: request as ApplicationSwaggerClient['request'] },
      'app-1',
    );

    expect(result.swaggerApiCount).toBe(0);
    expect(result.failedApiCount).toBe(1);
    expect(result.warnings).toContain('接口“接口一”（api-1）详情读取失败：返回格式无效');
  });

  it('rejects when the application API draft list cannot be enumerated', async () => {
    const draftListError = new Error('draft list unavailable');
    const request = vi.fn(async (path: string): Promise<unknown> => {
      if (path === '/app/module/tableDesign/app-1_files') {
        return { locodeIde: { fileTree: createFileTree(['api-1']) } };
      }
      if (path === '/dde/info/draft/module/app-1_files') {
        throw draftListError;
      }
      throw new Error(`unexpected request: ${path}`);
    });

    const loading = loadApplicationSwaggerGroups(
      { request: request as ApplicationSwaggerClient['request'] },
      'app-1',
    );

    await expect(loading).rejects.toThrow('API 草稿列表读取失败：draft list unavailable');
    await expect(loading).rejects.toMatchObject({ cause: draftListError });
  });

  it('reports and skips an invalid swagger document', async () => {
    const request = vi.fn(async (path: string): Promise<unknown> => {
      if (path === '/app/module/tableDesign/app-1_files') {
        return { locodeIde: { fileTree: createFileTree(['api-1']) } };
      }
      if (path === '/dde/info/draft/module/app-1_files') {
        return {
          list: [
            {
              optApiId: 'api-1',
              optName: '损坏接口',
              extProps: { swagger: { spec: { openapi: '3.0.3', info: {}, paths: null } } },
            },
          ],
          totalRows: 1,
        };
      }
      throw new Error(`unexpected request: ${path}`);
    });

    const result = await loadApplicationSwaggerGroups(
      { request: request as ApplicationSwaggerClient['request'] },
      'app-1',
    );

    expect(result.swaggerApiCount).toBe(0);
    expect(result.failedApiCount).toBe(1);
    expect(result.warnings).toContain('接口“损坏接口”（api-1）的 Swagger 文档结构无效');
  });

  it('builds one OpenAPI document tagged by folder path', () => {
    const spec = buildApplicationSwaggerSpec('商务厅行政审批系统', [
      {
        folderPath: '空白证管理',
        apis: [
          {
            id: 'api-1',
            name: '空白证入库查询',
            folderPath: '空白证管理',
            warnings: [],
            spec: {
              openapi: '3.0.3',
              info: { title: '空白证入库查询', version: '1.0.0' },
              paths: {
                '/blank-cert/in/query': {
                  post: {
                    summary: '空白证入库查询',
                    responses: { '200': { description: 'OK' } },
                  },
                },
              },
            },
          },
        ],
      },
    ]);

    expect(spec.openapi).toBe('3.0.3');
    expect(spec.info.title).toBe('商务厅行政审批系统 Swagger');
    expect(spec.tags).toEqual([{ name: '空白证管理' }]);
    expect(spec.paths['/blank-cert/in/query']?.post?.tags).toEqual(['空白证管理']);
  });
});
