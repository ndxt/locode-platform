// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { IssuesStatsView } from './views';
import { IssueStore } from './store';
import type { IssueStats } from './types';

vi.mock('@ant-design/charts', () => ({
  Line: ({ data }: { data: unknown }) => (
    <output data-testid="trend">{JSON.stringify(data)}</output>
  ),
  Column: ({ data }: { data: unknown }) => (
    <output data-testid="distribution">{JSON.stringify(data)}</output>
  ),
}));

Object.defineProperty(window, 'matchMedia', {
  configurable: true,
  value: vi.fn(() => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn() })),
});

afterEach(async () => {
  cleanup();
  await changeLanguage('zh-CN');
});

describe('Issue statistics locale', () => {
  it('relabels platform categories and series while retaining numeric and user-defined data', async () => {
    const stats: IssueStats = {
      totals: { openCount: 2, closedCount: 1, totalCount: 3, unassignedCount: 1, mineCount: 1 },
      trend: [{ date: '2026-10-06', created: 2, closed: 1 }],
      byType: [{ key: 'B', value: 2 }],
      byPriority: [{ key: 'A', value: 2, name: '后台优先级原名' }],
      byAssignee: [
        { key: 'u1', value: 2 },
        { key: '__unassigned__', value: 1 },
      ],
      byLabel: [{ key: 'Open 用户标签', value: 2 }],
      taskState: 'O',
      days: 30,
    };
    const original = JSON.stringify(stats);
    const request = vi.fn(async (path: string) => {
      if (path.endsWith('/stats')) return stats;
      if (path.endsWith('/counts')) return stats.totals;
      if (path.endsWith('/capabilities')) return { userCode: 'u1', canCreate: true };
      if (path.includes('/sys/group/')) return [{ userCode: 'u1', userName: '创建 中文姓名' }];
      return [];
    });
    const context: PluginContext = {
      commands: { execute: vi.fn(async () => undefined) },
      backend: { applicationId: 'app-a', userCode: 'u1', request },
    };
    const store = new IssueStore();
    const view = render(<IssuesStatsView context={context} store={store} />);
    await view.findByTestId('trend');
    await waitFor(() => expect(view.getAllByTestId('distribution')).toHaveLength(4));
    expect(view.getByTestId('trend').textContent).toContain('创建');
    const snapshot = store.getSnapshot();
    const requests = request.mock.calls.length;
    await act(async () => changeLanguage('en-US'));
    expect(view.getByRole('heading', { name: 'Issue statistics' })).toBeTruthy();
    expect(view.getByTestId('trend').textContent).toBe(
      JSON.stringify([
        { date: '10-06', type: 'Created', value: 2 },
        { date: '10-06', type: 'Closed', value: 1 },
      ]),
    );
    const distributions = view
      .getAllByTestId('distribution')
      .map((node) => JSON.parse(node.textContent!));
    expect(distributions[0][0]).toMatchObject({ key: 'B', value: 2, label: 'Bug' });
    expect(distributions[1][0]).toMatchObject({ key: 'A', value: 2, label: 'A · Critical' });
    expect(distributions[2]).toMatchObject([
      { key: 'u1', value: 2, label: '创建 中文姓名' },
      { key: '__unassigned__', value: 1, label: 'Unassigned' },
    ]);
    expect(distributions[3][0]).toMatchObject({
      key: 'Open 用户标签',
      value: 2,
      label: 'Open 用户标签',
    });
    expect(JSON.stringify(stats)).toBe(original);
    expect(store.getSnapshot()).toBe(snapshot);
    expect(request).toHaveBeenCalledTimes(requests);
    await act(async () => changeLanguage('zh-CN'));
    expect(view.getByRole('heading', { name: '任务统计' })).toBeTruthy();
    expect(view.getByTestId('trend').textContent).toContain('关闭');
  });
});
