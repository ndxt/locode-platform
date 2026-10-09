import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  listLocodeFlowRolesByType,
  listLocodeGatewayFlowOptions,
  listLocodeFlowVariables,
} from './flow-resource-host';
import type { LocodeFlowModuleApi } from './flow-module-resources';
import type { LocodeApiClient } from './client';
import { clearLocodeModuleListCache } from './application';

afterEach(() => clearLocodeModuleListCache());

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

    const client = { request: vi.fn() } as unknown as LocodeApiClient;
    const result = await listLocodeGatewayFlowOptions(
      { applicationId: 'app-flow', moduleId: 'business-module' },
      api,
      client,
    );

    expect(result).toEqual({
      options: [
        { value: '27c775ee132c', label: '请假审批流程' },
        { value: 'abcdef123456', label: 'abcdef123456' },
      ],
    });
    expect(api.listModuleFlows).toHaveBeenCalledWith('business-module');
    expect(client.request).not.toHaveBeenCalled();
  });

  it('resolves an API without a module to the persisted common module of its application', async () => {
    const api = { listModuleFlows: vi.fn(async () => []) } as unknown as LocodeFlowModuleApi;
    const client = {
      request: vi.fn(async () => [
        {
          moduleId: 'foreign-common',
          applicationId: 'other',
          moduleType: 'C',
          moduleName: '外部通用',
        },
        {
          moduleId: 'persisted-common-id',
          applicationId: 'app-flow',
          moduleType: 'C',
          moduleName: '通用',
        },
        {
          moduleId: 'business-module',
          applicationId: 'app-flow',
          moduleType: 'N',
          moduleName: '业务',
        },
      ]),
    } as unknown as LocodeApiClient;
    await listLocodeGatewayFlowOptions({ applicationId: 'app-flow' }, api, client);
    expect(client.request).toHaveBeenCalledWith('/app/module/list/app-flow');
    expect(api.listModuleFlows).toHaveBeenCalledWith('persisted-common-id');
  });

  it.each([
    { modules: [] },
    {
      modules: [
        { moduleId: 'common-a', applicationId: 'app-flow', moduleType: 'C', moduleName: '通用 A' },
        { moduleId: 'common-b', applicationId: 'app-flow', moduleType: 'C', moduleName: '通用 B' },
      ],
    },
  ])('rejects missing or ambiguous common module identity: %j', async ({ modules }) => {
    const api = { listModuleFlows: vi.fn() } as unknown as LocodeFlowModuleApi;
    const client = { request: vi.fn(async () => modules) } as unknown as LocodeApiClient;
    await expect(
      listLocodeGatewayFlowOptions({ applicationId: 'app-flow' }, api, client),
    ).rejects.toThrow();
    expect(api.listModuleFlows).not.toHaveBeenCalled();
  });

  it('requires application context and retains explicit module guards for workflow resources', async () => {
    const api = {
      listModuleFlows: vi.fn(),
      listVariables: vi.fn(),
    } as unknown as LocodeFlowModuleApi;
    const client = { request: vi.fn() } as unknown as LocodeApiClient;
    await expect(listLocodeGatewayFlowOptions({}, api, client)).rejects.toThrow();
    await expect(listLocodeFlowVariables({ applicationId: 'app-flow' }, api)).rejects.toThrow();
    expect(client.request).not.toHaveBeenCalled();
    expect(api.listModuleFlows).not.toHaveBeenCalled();
    expect(api.listVariables).not.toHaveBeenCalled();
  });
});
