import { describe, expect, it, vi } from 'vitest';
import type { PluginFileSystemService } from '@shenbi/editor-plugin-api';
import { loadApiResourcesFromFilesystem } from './api-resource-files';

describe('loadApiResourcesFromFilesystem', () => {
  it('loads api resources from api files only', async () => {
    const filesystem: PluginFileSystemService = {
      createFile: vi.fn(async () => 'new-file'),
      readFile: vi.fn(async (fileId: string) => {
        if (fileId === 'api-orders') {
          return {
            id: 'api-orders',
            name: '订单查询',
            type: 'api-gateway',
            meta: { taskType: 'G', routeUrl: '/orders/list', optDesc: '订单列表接口' },
            nodes: [],
            edges: [],
          };
        }
        return { type: 'page' };
      }),
      writeFile: vi.fn(async () => undefined),
      deleteFile: vi.fn(async () => undefined),
      queryFileOptions: vi.fn(() => [
        {
          label: 'orders.api.json',
          rawValue: 'api-orders',
          fileName: 'orders.api.json',
          filePath: '/interfaces/orders.api.json',
        },
      ]),
    };

    const resources = await loadApiResourcesFromFilesystem(filesystem);

    expect(resources).toEqual([
      {
        id: 'api-orders',
        group: 'interfaces',
        name: '订单查询',
        method: 'GET',
        path: '/orders/list',
        permission: 'orders:list:get',
        description: '订单列表接口',
      },
    ]);
  });
});
