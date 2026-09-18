// @vitest-environment jsdom
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type {
  PluginContext,
  SidebarTabRenderContext,
  WorkbenchViewRenderContext,
} from '@shenbi/editor-plugin-api';
import { ISSUES_LIST_VIEW_ID } from './constants';
import { IssueStore } from './store';
import { IssuesListView, IssuesSidebar } from './views';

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
    fireEvent.click(view.getByRole('button', { name: 'Issue 列表' }));

    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith('workbench.openView', {
        viewId: ISSUES_LIST_VIEW_ID,
        label: 'Issue 列表',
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
      fileName: 'Issue 列表',
      viewId: ISSUES_LIST_VIEW_ID,
    };

    render(<IssuesListView context={context} tab={tab} store={new IssueStore()} />);

    await waitFor(() => expect(request).toHaveBeenCalledWith('/pm/issues', expect.anything()));
    expect(execute).not.toHaveBeenCalledWith('workbench.openPrimaryPanel', expect.anything());
  });
});
