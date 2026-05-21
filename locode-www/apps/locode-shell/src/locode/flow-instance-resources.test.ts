import { describe, expect, it, vi } from 'vitest';
import { LocodeFlowInstanceApi } from './flow-instance-resources';
import type { LocodeApiClient } from './client';

function createClient(handler: LocodeApiClient['request']): LocodeApiClient {
  return {
    request: handler,
  } as LocodeApiClient;
}

describe('LocodeFlowInstanceApi', () => {
  it('dedupes user and unit option requests for the same tenant', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/sys/user') {
        return [{ userCode: 'u1', userName: '用户一' }];
      }
      if (path === '/sys/org/list/unit') {
        return [{ unitCode: 'd1', unitName: '部门一' }];
      }
      return [];
    });
    const api = new LocodeFlowInstanceApi(
      createClient(request as unknown as LocodeApiClient['request']),
    );

    const [usersA, usersB, unitsA, unitsB] = await Promise.all([
      api.listUsers('tenant-1'),
      api.listUsers('tenant-1'),
      api.listUnits('tenant-1'),
      api.listUnits('tenant-1'),
    ]);

    expect(usersA).toEqual(usersB);
    expect(unitsA).toEqual(unitsB);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenCalledWith('/sys/user', {
      query: { topUnit: 'tenant-1', pageSize: -1 },
    });
    expect(request).toHaveBeenCalledWith('/sys/org/list/unit', {
      query: { topUnit: 'tenant-1', pageSize: -1 },
    });
  });
});
