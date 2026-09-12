import { describe, expect, it, vi } from 'vitest';
import {
  listLocodeFlowRolesByType,
  listLocodeInternalFlowModuleOptions,
} from './flow-resource-host';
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

  it('lists selected business module flow options with flow code values and name labels', async () => {
    const api = {
      listModuleFlows: vi.fn(async () => [
        { flowCode: '27c775ee132c', flowName: '请假审批流程' },
        { flowCode: 'abcdef123456', flowName: '' },
      ]),
    } as unknown as LocodeFlowModuleApi;

    const result = await listLocodeInternalFlowModuleOptions(
      { applicationId: 'app-flow', moduleId: 'business-module' },
      api,
    );

    expect(result).toEqual({
      options: [
        { value: '27c775ee132c', label: '请假审批流程' },
        { value: 'abcdef123456', label: 'abcdef123456' },
      ],
    });
    expect(api.listModuleFlows).toHaveBeenCalledWith('business-module');
  });
});
