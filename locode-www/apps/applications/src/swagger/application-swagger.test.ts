import { describe, expect, it, vi } from 'vitest';
import {
  type ApplicationSwaggerClient,
  buildApplicationSwaggerSpec,
  loadApplicationSwaggerGroups,
} from './application-swagger';

describe('application swagger loader', () => {
  it('loads swagger documents from api drafts and groups them by file tree directory', async () => {
    const fileTree = {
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
        {
          id: 'api-file-1',
          type: 'file',
          fileType: 'api',
          name: '空白证入库查询',
          parentId: 'dir-blank',
          remoteId: 'api-1',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
        },
        {
          id: 'api-file-2',
          type: 'file',
          fileType: 'api',
          name: '未生成 Swagger',
          parentId: 'dir-blank',
          remoteId: 'api-2',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
    };
    const request = vi.fn(async (path: string): Promise<unknown> => {
      if (path === '/app/module/tableDesign/app-1_files') {
        return { locodeIde: { fileTree } };
      }
      if (path === '/dde/info/draft/api-1') {
        return {
          optApiId: 'api-1',
          optName: '空白证入库查询',
          extProps: {
            swagger: {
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
          },
        };
      }
      if (path === '/dde/info/draft/api-2') {
        return { optApiId: 'api-2', optName: '未生成 Swagger', extProps: {} };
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
    expect(result.totalApiCount).toBe(2);
    expect(result.swaggerApiCount).toBe(1);
    expect(request).toHaveBeenCalledWith('/app/module/tableDesign/app-1_files');
    expect(request).toHaveBeenCalledWith('/dde/info/draft/api-1');
    expect(request).toHaveBeenCalledWith('/dde/info/draft/api-2');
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
