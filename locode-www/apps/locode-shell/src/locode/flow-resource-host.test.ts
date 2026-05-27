import { describe, expect, it, vi } from 'vitest';
import { listLocodeFlowRolesByType } from './flow-resource-host';
import type { LocodeFlowModuleApi } from './flow-module-resources';

describe('flow-resource-host', () => {
  it('dedupes and caches role options by application and role type', async () => {
    const api = {
      listRolesByType: vi.fn(async () => ({ GW: '岗位职责' })),
    } as unknown as LocodeFlowModuleApi;
    const context = { applicationId: 'app-role-cache' };

    const [first, second] = await Promise.all([
      listLocodeFlowRolesByType(context, api, 'GW'),
      listLocodeFlowRolesByType(context, api, 'GW'),
    ]);
    first.GW = 'changed';
    const third = await listLocodeFlowRolesByType(context, api, 'GW');

    expect(second).toEqual({ GW: '岗位职责' });
    expect(third).toEqual({ GW: '岗位职责' });
    expect(api.listRolesByType).toHaveBeenCalledTimes(1);
    expect(api.listRolesByType).toHaveBeenCalledWith('app-role-cache', 'GW');
  });
});
