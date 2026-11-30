import { describe, expect, it, vi } from 'vitest';
import { LocodeFlowInstanceApi } from './flow-instance-resources';
import type { LocodeApiClient } from './client';

function createClient(handler: LocodeApiClient['request']): LocodeApiClient {
  return {
    request: handler,
  } as LocodeApiClient;
}

describe('LocodeFlowInstanceApi', () => {
  it('keeps pinned-version publication time in the instance configuration after runtime refresh', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/flow/manager/instance/inst1')
        return {
          flowInst: {
            flowInstId: 'inst1',
            flowCode: 'flow1',
            flowVersion: 2,
            applicationId: 'app1',
          },
        };
      if (path === '/flow/define/detail/flow1/2')
        return {
          flowCode: 'flow1',
          flowVersion: 2,
          applicationId: 'app1',
          flowPublishTime: '2026-10-01 09:00:00',
        };
      return [];
    });
    const api = new LocodeFlowInstanceApi(
      createClient(request as unknown as LocodeApiClient['request']),
    );
    const first = await api.getInstanceGraph({ flowInstId: 'inst1' });
    const refreshed = await api.getInstanceGraph({ flowInstId: 'inst1', runtimeOnly: true });
    expect(first.flowInst?.flowPublishTime).toBe('2026-10-01 09:00:00');
    expect(refreshed.flowInst?.flowPublishTime).toBe('2026-10-01 09:00:00');
    expect(request.mock.calls.filter(([path]) => path.startsWith('/flow/define/'))).toEqual([
      ['/flow/define/detail/flow1/2'],
    ]);
  });

  it('matches publication times to each instance version rather than the latest version', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/flow/manager')
        return {
          objList: [
            { flowInstId: 'old', flowCode: 'flow1', flowVersion: 2 },
            { flowInstId: 'new', flowCode: 'flow1', flowVersion: 5 },
            { flowInstId: 'missing', flowCode: 'flow1', flowVersion: 3 },
          ],
          pageDesc: { totalRows: 3, pageNo: 1, pageSize: 20 },
        };
      return {
        objList: [
          {
            flowCode: 'flow1',
            applicationId: 'app1',
            flowVersion: 5,
            flowPublishTime: '2026-10-15 09:00:00',
          },
          {
            flowCode: 'flow1',
            applicationId: 'app1',
            flowVersion: 2,
            flowPublishTime: '2026-10-01 09:00:00',
          },
          {
            flowCode: 'flow1',
            applicationId: 'other',
            flowVersion: 3,
            flowPublishTime: '2026-10-02 09:00:00',
          },
        ],
      };
    });
    const api = new LocodeFlowInstanceApi(
      createClient(request as unknown as LocodeApiClient['request']),
    );
    const result = await api.listInstances({ applicationId: 'app1', flowCode: 'flow1' });
    expect(result.rows.map((row) => row.flowPublishTime)).toEqual([
      '2026-10-01 09:00:00',
      '2026-10-15 09:00:00',
      undefined,
    ]);
    expect(result.total).toBe(3);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenLastCalledWith('/flow/define/versions/flow1', {
      query: { pageSize: -1 },
      cache: 'no-store',
    });
  });

  it('dedupes user and unit option requests for the same tenant', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/sys/user') {
        return [{ userCode: 'Uuxbgvbt', userName: '测试开发', loginName: 'UserD' }];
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
    expect(usersA).toMatchObject([
      {
        userCode: 'Uuxbgvbt',
        userName: '测试开发',
        loginName: 'UserD',
        label: '测试开发（UserD）',
      },
    ]);
    expect(unitsA).toEqual(unitsB);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenCalledWith('/sys/user', {
      query: { topUnit: 'tenant-1', pageSize: -1 },
    });
    expect(request).toHaveBeenCalledWith('/sys/org/list/unit', {
      query: { topUnit: 'tenant-1', pageSize: -1 },
    });
  });

  it('dedupes concurrent instance node operator requests', async () => {
    const request = vi.fn(async () => [
      { nodeInstId: 'node-inst-1', userCode: 'u1', userName: 'User One' },
    ]);
    const api = new LocodeFlowInstanceApi(
      createClient(request as unknown as LocodeApiClient['request']),
    );

    const [operatorsA, operatorsB] = await Promise.all([
      api.listInstanceNodeOperators({ nodeInstId: 'node-inst-1', applicationId: 'app-1' }),
      api.listInstanceNodeOperators({ nodeInstId: 'node-inst-1', applicationId: 'app-1' }),
    ]);

    expect(operatorsA).toEqual(operatorsB);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('/flow/task/nodeOperators/node-inst-1', {
      query: { applicationId: 'app-1' },
    });
  });

  it('maps instance timer updates to suspend and activate endpoints', async () => {
    const request = vi.fn(async () => undefined);
    const api = new LocodeFlowInstanceApi(
      createClient(request as unknown as LocodeApiClient['request']),
    );

    await api.updateInstance({ flowInstId: 'inst-1', timerStatus: 'P' });
    await api.updateInstance({ flowInstId: 'inst-1', timerStatus: 'T' });

    expect(request).toHaveBeenNthCalledWith(1, '/flow/manager/instance/inst-1/timer/suspend', {
      method: 'POST',
    });
    expect(request).toHaveBeenNthCalledWith(2, '/flow/manager/instance/inst-1/timer/activate', {
      method: 'POST',
    });
  });

  it('loads runtime-only instance graph without definition endpoints', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/flow/manager/instance/inst-1') {
        return { flowInst: { flowInstId: 'inst-1', flowCode: 'flow-1', instState: 'P' } };
      }
      if (path === '/flow/manager/instance/inst-1/nodeList') {
        return [{ nodeId: 'node-1', nodeInstId: 'node-inst-1', nodeState: 'P' }];
      }
      return undefined;
    });
    const api = new LocodeFlowInstanceApi(
      createClient(request as unknown as LocodeApiClient['request']),
    );

    const result = await api.getInstanceGraph({ flowInstId: 'inst-1', runtimeOnly: true });

    expect(result.flowInst?.instState).toBe('P');
    expect(result.nodeRecords).toEqual([
      { nodeId: 'node-1', nodeInstId: 'node-inst-1', nodeState: 'P' },
    ]);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenCalledWith('/flow/manager/instance/inst-1');
    expect(request).toHaveBeenCalledWith('/flow/manager/instance/inst-1/nodeList');
    expect(request).not.toHaveBeenCalledWith('/flow/view/flowGraph/inst-1');
    expect(request).not.toHaveBeenCalledWith('/flow/view/nodes/inst-1');
  });

  it('dedupes concurrent instance node list requests', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/flow/view/flowGraph/inst-1') {
        return {};
      }
      if (path === '/flow/manager/instance/inst-1') {
        return { flowInst: { flowInstId: 'inst-1', flowCode: 'flow-1' } };
      }
      if (path === '/flow/view/nodes/inst-1') {
        return [];
      }
      if (path === '/flow/manager/instance/inst-1/nodeList') {
        await new Promise((resolve) => setTimeout(resolve, 0));
        return [{ nodeId: 'node-1', nodeInstId: 'node-inst-1', nodeState: 'N' }];
      }
      return undefined;
    });
    const api = new LocodeFlowInstanceApi(
      createClient(request as unknown as LocodeApiClient['request']),
    );

    const [, nodes] = await Promise.all([
      api.getInstanceGraph({ flowInstId: 'inst-1' }),
      api.listInstanceNodes({ flowInstId: 'inst-1' }),
    ]);

    expect(nodes).toEqual([{ nodeId: 'node-1', nodeInstId: 'node-inst-1', nodeState: 'N' }]);
    expect(
      request.mock.calls.filter(([path]) => path === '/flow/manager/instance/inst-1/nodeList'),
    ).toHaveLength(1);
  });

  it('maps instance context role and variable endpoints', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/flow/engine/workTeam/inst-1') {
        return [{ roleCode: 'ysr', userCode: 'u1' }];
      }
      if (path === '/flow/engine/flowVariables/inst-1') {
        return [{ varName: 'v1', varValue: 'x' }];
      }
      return undefined;
    });
    const api = new LocodeFlowInstanceApi(
      createClient(request as unknown as LocodeApiClient['request']),
    );

    await expect(api.listInstanceRoles({ flowInstId: 'inst-1' })).resolves.toEqual([
      { roleCode: 'ysr', userCode: 'u1' },
    ]);
    await api.createInstanceRole({ flowInstId: 'inst-1', roleCode: 'ysr', userCode: 'u2' });
    await api.deleteInstanceRole({ flowInstId: 'inst-1', roleCode: 'ysr', userCode: 'u2' });
    await api.deleteInstanceRole({
      flowInstId: 'inst-1',
      roleCode: 'ysr',
      userCode: 'u2',
      runToken: 'T.1',
    });
    await expect(api.listInstanceVariables({ flowInstId: 'inst-1' })).resolves.toEqual([
      { varName: 'v1', varValue: 'x' },
    ]);
    await api.saveInstanceVariable({ flowInstId: 'inst-1', varName: 'v2', varValue: 'y' });
    await api.deleteInstanceVariable({ flowInstId: 'inst-1', varName: 'v2' });

    expect(request).toHaveBeenCalledWith('/flow/engine/workTeam/inst-1');
    expect(request).toHaveBeenCalledWith('/flow/engine/workTeam/single', {
      method: 'POST',
      body: { flowInstId: 'inst-1', roleCode: 'ysr', userCode: 'u2' },
    });
    expect(request).toHaveBeenCalledWith('/flow/engine/workTeam/inst-1/ysr/u2', {
      method: 'DELETE',
    });
    expect(request).toHaveBeenCalledWith('/flow/engine/workTeam/inst-1/ysr/u2', {
      method: 'DELETE',
      query: { runToken: 'T.1' },
    });
    expect(request).toHaveBeenCalledWith('/flow/engine/flowVariables/inst-1');
    expect(request).toHaveBeenCalledWith('/flow/engine/flowVariable', {
      method: 'POST',
      body: { flowInstId: 'inst-1', varName: 'v2', varValue: 'y' },
    });
    expect(request).toHaveBeenCalledWith('/flow/engine/flowVariable', {
      method: 'DELETE',
      body: { flowInstId: 'inst-1', varName: 'v2' },
    });
  });

  it('maps instance node operation endpoints', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/flow/manager/instance/inst-1/nodeList') {
        return [{ nodeId: 'node-1', nodeInstId: 'node-inst-1', nodeState: 'N' }];
      }
      if (path === '/flow/task/nodeOperators/node-inst-1') {
        return [{ nodeInstId: 'node-inst-1', userCode: 'u1', userName: 'User One' }];
      }
      return undefined;
    });
    const api = new LocodeFlowInstanceApi(
      createClient(request as unknown as LocodeApiClient['request']),
    );

    await expect(api.listInstanceNodes({ flowInstId: 'inst-1' })).resolves.toEqual([
      { nodeId: 'node-1', nodeInstId: 'node-inst-1', nodeState: 'N' },
    ]);
    await expect(
      api.listInstanceNodeOperators({ nodeInstId: 'node-inst-1', applicationId: 'app-1' }),
    ).resolves.toEqual([{ nodeInstId: 'node-inst-1', userCode: 'u1', userName: 'User One' }]);
    await api.updateInstanceNodeState({ nodeInstId: 'node-inst-1', newState: 'C' });
    await api.rollbackInstanceNode({ nodeInstId: 'node-inst-1', managerUserCode: 'u1' });
    await api.resetInstanceNode({ nodeInstId: 'node-inst-1' });
    await api.submitInstanceNode({ nodeInstId: 'node-inst-1', userCode: 'u1' });
    await api.moveInstanceNodeTasks({
      nodeInstId: 'node-inst-1',
      nodeInstIds: [],
      applicationId: 'app-1',
      toUser: 'u2',
    });

    expect(request).toHaveBeenCalledWith('/flow/manager/instance/inst-1/nodeList');
    expect(request).toHaveBeenCalledWith('/flow/task/nodeOperators/node-inst-1', {
      query: { applicationId: 'app-1' },
    });
    expect(request).toHaveBeenCalledWith('/flow/manager/node/node-inst-1/state/C', {
      method: 'PUT',
    });
    expect(request).toHaveBeenCalledWith('/flow/engine/rollBackNode', {
      method: 'POST',
      body: { nodeInstId: 'node-inst-1', managerUserCode: 'u1' },
    });
    expect(request).toHaveBeenCalledWith('/flow/manager/node/node-inst-1/forceCommit', {
      method: 'POST',
    });
    expect(request).toHaveBeenCalledWith('/flow/engine/submitOpt', {
      method: 'POST',
      body: {
        nodeInstId: 'node-inst-1',
        userCode: 'u1',
        variables: {},
        stages: {},
        flowRoleUsers: {},
        flowOrganizes: {},
      },
    });
    expect(request).toHaveBeenCalledWith('/flow/task/moveSelectedUserTaskTo', {
      method: 'POST',
      body: {
        nodeInstId: 'node-inst-1',
        nodeInstIds: ['node-inst-1'],
        applicationId: 'app-1',
        toUser: 'u2',
      },
    });
  });
});
