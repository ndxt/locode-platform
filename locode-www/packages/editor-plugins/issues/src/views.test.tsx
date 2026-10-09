// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import type {
  PluginContext,
  SidebarTabRenderContext,
  WorkbenchViewRenderContext,
} from '@shenbi/editor-plugin-api';
import { ISSUES_LIST_VIEW_ID } from './constants';
import { IssueStore } from './store';
import { IssuesListView, IssuesSidebar } from './views';

Object.defineProperty(globalThis, 'ResizeObserver', {
  configurable: true,
  value: class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
});

afterEach(async () => {
  cleanup();
  await changeLanguage('zh-CN');
});

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

describe('Issues sidebar', () => {
  it('keeps ordinary project members in both assignee and reporter list filters', async () => {
    const members = [
      { userCode: 'dev', userName: '开发成员', roleCode: 'developer' },
      { userCode: 'reader', userName: '普通成员', roleCode: 'member' },
    ];
    const request = vi.fn(async (path: string) => {
      if (path.includes('/sys/group/')) return members;
      if (path.endsWith('/counts')) return { openCount: 0, closedCount: 0, totalCount: 0 };
      if (path.endsWith('/capabilities')) return { userCode: 'dev', canCreate: true };
      return [];
    });
    const store = new IssueStore();
    const view = render(
      <IssuesListView
        context={{
          backend: { applicationId: 'app-a', userCode: 'dev', request: request as never },
        }}
        tab={{ fileId: 'all-members', fileName: '任务列表', viewId: ISSUES_LIST_VIEW_ID }}
        store={store}
      />,
    );
    await waitFor(() => expect(store.getSnapshot().members).toEqual(members));
    const controls = view.getAllByRole('combobox');
    for (const index of [2, 3]) {
      fireEvent.mouseDown(controls[index]!);
      await waitFor(() => {
        const dropdown = document.querySelector(
          '.ant-select-dropdown:not(.ant-select-dropdown-hidden)',
        );
        expect(dropdown?.textContent).toContain('普通成员');
        expect(dropdown?.textContent).toContain('开发成员');
      });
      fireEvent.keyDown(controls[index]!, { key: 'Escape', keyCode: 27 });
    }
  });

  it('relabels list controls without resetting unsent filters, loaded rows or backend data', async () => {
    const request = vi.fn(async (path: string) => {
      if (path.endsWith('/counts')) return { openCount: 1, closedCount: 0, totalCount: 1 };
      if (path.endsWith('/capabilities')) return { userCode: 'u1', canCreate: true };
      if (path.endsWith('/issues'))
        return {
          objList: [
            {
              taskId: 't1',
              issueNo: 1,
              taskTitle: 'Open 业务原题',
              taskState: 'O',
              taskClass: 'B',
              taskPriority: 'C',
              taskReporter: 'u1',
              taskReporterName: '创建人原名',
              issueLabels: 'Closed 用户标签',
            },
          ],
          pageDesc: { totalRows: 1 },
        };
      return [];
    });
    const context: PluginContext = {
      commands: { execute: vi.fn(async () => undefined) },
      backend: { applicationId: 'app-a', userCode: 'u1', request },
    };
    const store = new IssueStore();
    const view = render(
      <IssuesListView
        context={context}
        tab={{ fileId: 'workbench:issues.list', fileName: '任务列表', viewId: ISSUES_LIST_VIEW_ID }}
        store={store}
      />,
    );
    await view.findByText('Open 业务原题');
    const search = view.getByPlaceholderText(/搜索或输入/);
    fireEvent.change(search, { target: { value: 'label:"Closed 用户标签"' } });
    const snapshot = store.getSnapshot();
    const requests = request.mock.calls.length;
    await act(async () => changeLanguage('en-US'));
    expect(view.getByRole('button', { name: /^Open\s*1$/ })).toBeTruthy();
    expect(view.getByRole('button', { name: /^Closed\s*0$/ })).toBeTruthy();
    expect(view.getByRole('button', { name: 'Refresh' })).toBeTruthy();
    expect(view.getByText('Bug')).toBeTruthy();
    expect(view.getByText('Open 业务原题')).toBeTruthy();
    expect(view.getByText('Closed 用户标签')).toBeTruthy();
    expect((view.getByPlaceholderText(/Search or enter/) as HTMLInputElement).value).toBe(
      'label:"Closed 用户标签"',
    );
    expect(store.getSnapshot()).toBe(snapshot);
    expect(request).toHaveBeenCalledTimes(requests);
    await act(async () => changeLanguage('zh-CN'));
    expect(view.getByRole('button', { name: /^未关闭\s*1$/ })).toBeTruthy();
    expect(view.getByText('缺陷')).toBeTruthy();
    expect((search as HTMLInputElement).value).toBe('label:"Closed 用户标签"');
  });
  it('keeps the current test tab on mount and opens the list only on a user click', async () => {
    const execute = vi.fn(async () => undefined);
    const request = vi.fn(async (path: string) => {
      if (path.endsWith('/counts')) return { openCount: 1, closedCount: 0, totalCount: 1 };
      if (path.endsWith('/capabilities'))
        return {
          userCode: 'u1',
          canCreate: true,
          canComment: true,
          canEditAny: false,
          canAssign: false,
          canManageLabels: false,
          canChangeState: false,
        };
      return [];
    });
    const pluginContext: PluginContext = {
      commands: { execute },
      backend: { applicationId: 'app-a', userCode: 'u1', request },
    };
    const context = {
      selection: {},
      commands: {},
      environment: { pluginContext },
    } as SidebarTabRenderContext;

    const view = render(<IssuesSidebar context={context} store={new IssueStore()} />);
    await waitFor(() => expect(request).toHaveBeenCalled());
    expect(execute).not.toHaveBeenCalled();
    fireEvent.click(view.getByRole('button', { name: '任务列表' }));

    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith('workbench.openView', {
        viewId: ISSUES_LIST_VIEW_ID,
        label: '任务列表',
        preview: false,
      }),
    );
  });

  it('does not reopen the Issues panel when a workbench view renders', async () => {
    const execute = vi.fn(async () => undefined);
    const request = vi.fn(async (path: string) => {
      if (path.endsWith('/counts')) return { openCount: 0, closedCount: 0, totalCount: 0 };
      if (path.endsWith('/capabilities'))
        return {
          userCode: 'u1',
          canCreate: true,
          canComment: true,
          canEditAny: false,
          canAssign: false,
          canManageLabels: false,
          canChangeState: false,
        };
      if (path.endsWith('/issues')) return { objList: [], pageDesc: { totalRows: 0 } };
      return [];
    });
    const context: PluginContext = {
      commands: { execute },
      backend: { applicationId: 'app-a', userCode: 'u1', request },
    };
    const tab: WorkbenchViewRenderContext = {
      fileId: 'workbench:issues.list',
      fileName: '任务列表',
      viewId: ISSUES_LIST_VIEW_ID,
    };

    render(<IssuesListView context={context} tab={tab} store={new IssueStore()} />);

    await waitFor(() => expect(request).toHaveBeenCalledWith('/pm/issues', expect.anything()));
    expect(execute).not.toHaveBeenCalledWith('workbench.openPrimaryPanel', expect.anything());
  });
});
