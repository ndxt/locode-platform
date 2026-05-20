import { describe, expect, it, vi } from 'vitest';
import { getLocodeApplicationDetail, listLocodeApplications } from './application';
import type { LocodeApiClient } from './client';

function createClient(handler: LocodeApiClient['request']): LocodeApiClient {
  return {
    request: handler,
  } as LocodeApiClient;
}

describe('locode application tenant metadata', () => {
  it('hydrates application detail tenantName from the application topUnit', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/app/info/app-1') {
        return {
          applicationId: 'app-1',
          appName: '考勤管理系统',
          topUnit: 'tenant-1',
        };
      }
      if (path === '/sys/person/userDetails') {
        return {
          tenant: {
            topUnit: 'tenant-1',
            tenantName: '乐扣平台',
          },
        };
      }
      throw new Error(`Unexpected request: ${path}`);
    });

    await expect(
      getLocodeApplicationDetail(createClient(request as LocodeApiClient['request']), 'app-1'),
    ).resolves.toMatchObject({
      applicationId: 'app-1',
      appName: '考勤管理系统',
      topUnit: 'tenant-1',
      tenantName: '乐扣平台',
    });
    expect(request).toHaveBeenCalledWith('/sys/person/userDetails', {
      query: { details: ['tenant'], topUnit: 'tenant-1' },
    });
  });

  it('hydrates application list tenantName once per missing topUnit', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/app/info') {
        return {
          objList: [
            {
              applicationId: 'app-1',
              appName: '考勤管理系统',
              topUnit: 'tenant-1',
            },
            {
              applicationId: 'app-2',
              appName: '乐扣平台应用',
              topUnit: 'tenant-1',
            },
            {
              applicationId: 'app-3',
              appName: '已有租户名应用',
              topUnit: 'tenant-2',
              tenantName: '已有租户',
            },
          ],
        };
      }
      if (path === '/sys/person/userDetails') {
        return {
          tenant: {
            topUnit: 'tenant-1',
            tenantName: '乐扣平台',
          },
        };
      }
      throw new Error(`Unexpected request: ${path}`);
    });

    const applications = await listLocodeApplications(
      createClient(request as LocodeApiClient['request']),
      { topUnit: 'tenant-1' },
    );

    expect(applications).toEqual([
      expect.objectContaining({ applicationId: 'app-1', tenantName: '乐扣平台' }),
      expect.objectContaining({ applicationId: 'app-2', tenantName: '乐扣平台' }),
      expect.objectContaining({ applicationId: 'app-3', tenantName: '已有租户' }),
    ]);
    expect(request).toHaveBeenCalledTimes(2);
  });
});
