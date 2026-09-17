import React, { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from 'antd';
import type { InstanceListViewProps } from '../types';
import { FLOW_HOST_COMMAND_IDS as commands } from '../flow-host-adapter';
import { InstanceListView } from './InstanceListView';

afterEach(cleanup);

describe('InstanceListView initialization', () => {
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
