import React, { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from 'antd';
import type { InstanceListViewProps } from '../types';
import { FLOW_HOST_COMMAND_IDS as commands } from '../flow-host-adapter';
import { InstanceListView } from './InstanceListView';
import { clearFlowInspectorState } from '../flow-store';

afterEach(cleanup);

describe('InstanceListView initialization', () => {
  it('loads creation parameters from the tab module after the flow inspector is unmounted', async () => {
    clearFlowInspectorState();
    const parameterCommands = [
      commands.listVariables,
      commands.listStages,
      commands.listRoles,
      commands.listOrganizes,
    ];
    const execute = vi.fn(async (command: string, payload: { moduleId?: string }) => {
      if (command === commands.getModuleContext) return { applicationId: 'app1' };
      if (command === commands.listInstances) return { rows: [], total: 0 };
      if (parameterCommands.includes(command as (typeof parameterCommands)[number])) {
        if (payload.moduleId !== 'module-approval') throw new Error('Missing workflow module');
        if (command === commands.listRoles)
          return [{ roleCode: 'reviewers', roleName: '审批人员' }];
      }
      return [];
    });
    render(
      <App>
        <InstanceListView
          {...({
            pluginContext: { commands: { execute } },
            tab: {
              params: {
                flowCode: 'flow1',
                flowName: '审批流程',
                moduleId: 'module-approval',
              },
            },
          } as unknown as InstanceListViewProps)}
        />
      </App>,
    );

    fireEvent.click(screen.getByRole('button', { name: /新\s*建/ }));
    expect(await screen.findByText('审批人员')).toBeTruthy();
    for (const command of [commands.getModuleContext, ...parameterCommands]) {
      expect(execute).toHaveBeenCalledWith(command, { moduleId: 'module-approval' });
    }
  });

  it('shows directory names and the bound workflow version after the business ID', async () => {
    const execute = vi.fn(async (command: string) => {
      if (command === commands.getModuleContext) return { applicationId: 'app1' };
      if (command === commands.listUsers) return [{ userCode: 'u1', userName: '张三' }];
      if (command === commands.listUnits) return [{ unitCode: 'unit1', unitName: '江苏省商务厅' }];
      if (command === commands.listInstances)
        return {
          rows: [
            {
              flowInstId: 'inst1',
              flowOptName: '测试实例',
              flowOptTag: 'CASE1',
              userCode: 'u1',
              unitCode: 'unit1',
              flowVersion: 2,
              flowPublishTime: '2026-10-01 09:00:00',
              instState: 'C',
            },
          ],
          total: 1,
        };
      return [];
    });
    render(
      <App>
        <InstanceListView
          {...({
            pluginContext: { commands: { execute } },
            tab: { params: { flowCode: 'flow1', flowName: '测试流程' } },
          } as unknown as InstanceListViewProps)}
        />
      </App>,
    );
    expect(await screen.findByText('v2_2026-10-01 09:00:00')).toBeTruthy();
    const row = screen.getByText('CASE1').closest('tr')!;
    expect(row.textContent).toContain('张三');
    expect(row.textContent).toContain('江苏省商务厅');
    expect(row.textContent).not.toContain('unit1');
    const headers = screen.getAllByRole('columnheader').map((cell) => cell.textContent);
    expect(headers.indexOf('流程版本')).toBe(headers.indexOf('业务号') + 1);
  });

  it.each([false, true])(
    'loads application context before querying (StrictMode=%s)',
    async (strict) => {
      let resolveContext!: (value: { applicationId: string }) => void;
      const context = new Promise<{ applicationId: string }>((resolve) => {
        resolveContext = resolve;
      });
      const execute = vi.fn(async (command: string) => {
        if (command === commands.getModuleContext) return context;
        if (command === commands.listInstances) return { rows: [], total: 0 };
        return [];
      });
      const props = {
        pluginContext: { commands: { execute } },
        tab: { params: { flowCode: '27c775ee132c', flowName: '请假流程' } },
      } as unknown as InstanceListViewProps;
      const view = (
        <App>
          <InstanceListView {...props} />
        </App>
      );
      render(strict ? <StrictMode>{view}</StrictMode> : view);

      await waitFor(() =>
        expect(execute).toHaveBeenCalledWith(commands.getModuleContext, { moduleId: undefined }),
      );
      fireEvent.click(screen.getByRole('button', { name: /刷\s*新/ }));
      expect(execute.mock.calls.some(([id]) => id === commands.listInstances)).toBe(false);

      await act(async () => resolveContext({ applicationId: 'P7oze9yj' }));
      await waitFor(() =>
        expect(execute).toHaveBeenCalledWith(commands.listInstances, {
          moduleId: undefined,
          applicationId: 'P7oze9yj',
          flowCode: '27c775ee132c',
          pageNo: 1,
          pageSize: 20,
        }),
      );
      const before = execute.mock.calls.filter(([id]) => id === commands.listInstances).length;
      fireEvent.click(screen.getByRole('button', { name: /刷\s*新/ }));
      await waitFor(() =>
        expect(execute.mock.calls.filter(([id]) => id === commands.listInstances)).toHaveLength(
          before + 1,
        ),
      );
    },
  );
});
