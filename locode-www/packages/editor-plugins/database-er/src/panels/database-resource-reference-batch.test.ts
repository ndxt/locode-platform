import { describe, expect, it, vi } from 'vitest';
import { bindDatabaseResourcesSequentially } from './database-resource-reference-batch';

describe('database resource batch bind helpers', () => {
  it('binds selected resources sequentially with openTab disabled', async () => {
    const execute = vi
      .fn()
      .mockResolvedValueOnce({
        resource: {
          serviceId: 'svc-1',
          serviceName: 'AI日志',
          dbtype: 'mysql',
        },
        fileId: 'file-1',
        document: {
          id: 'db-1',
          name: 'AI日志',
          nodes: [],
          edges: [],
          groups: [],
        },
      })
      .mockResolvedValueOnce({
        resource: {
          serviceId: 'svc-2',
          serviceName: '测试数据库',
          dbtype: 'postgresql',
        },
        fileId: 'file-2',
        document: {
          id: 'db-2',
          name: '测试数据库',
          nodes: [],
          edges: [],
          groups: [],
        },
      });

    const result = await bindDatabaseResourcesSequentially(
      { execute },
      [
        {
          serviceId: 'svc-1',
          serviceName: 'AI日志',
          dbtype: 'mysql',
        },
        {
          serviceId: 'svc-2',
          serviceName: '测试数据库',
          dbtype: 'postgresql',
        },
      ],
    );

    expect(execute.mock.calls).toEqual([
      [
        'locode.database.bindResource',
        {
          resource: {
            serviceId: 'svc-1',
            serviceName: 'AI日志',
            dbtype: 'mysql',
          },
          openTab: false,
        },
      ],
      [
        'locode.database.bindResource',
        {
          resource: {
            serviceId: 'svc-2',
            serviceName: '测试数据库',
            dbtype: 'postgresql',
          },
          openTab: false,
        },
      ],
    ]);
    expect(result.successes).toHaveLength(2);
    expect(result.failures).toEqual([]);
  });

  it('collects failures and continues with the remaining resources', async () => {
    const execute = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('连接不可用'))
      .mockResolvedValueOnce({
        resource: {
          serviceId: 'svc-3',
          serviceName: '报表数据库',
          dbtype: 'oracle',
        },
        fileId: 'file-3',
        document: {
          id: 'db-3',
          name: '报表数据库',
          nodes: [],
          edges: [],
          groups: [],
        },
      });

    const result = await bindDatabaseResourcesSequentially(
      { execute },
      [
        { serviceId: 'svc-1', serviceName: 'AI日志', dbtype: 'mysql' },
        { serviceId: 'svc-2', serviceName: '测试数据库', dbtype: 'postgresql' },
        { serviceId: 'svc-3', serviceName: '报表数据库', dbtype: 'oracle' },
      ],
    );

    expect(result.successes).toHaveLength(1);
    expect(result.successes[0]?.resource.serviceId).toBe('svc-3');
    expect(result.failures).toEqual([
      {
        resource: { serviceId: 'svc-1', serviceName: 'AI日志', dbtype: 'mysql' },
        message: '数据库资源引用失败。',
      },
      {
        resource: { serviceId: 'svc-2', serviceName: '测试数据库', dbtype: 'postgresql' },
        message: '连接不可用',
      },
    ]);
  });
});
