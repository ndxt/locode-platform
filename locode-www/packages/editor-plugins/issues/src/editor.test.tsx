// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import type { PluginContext, WorkbenchViewRenderContext } from '@shenbi/editor-plugin-api';
import { IssueSaveRegistry } from './save-registry';
import { IssueStore } from './store';
import { serializeIssueTemplate } from './templates';
import type { IssueDraft, IssueRecord } from './types';
import { IssueComposeView, IssueDetailView } from './views';
import { IssueEditor } from './IssueEditor';

Object.defineProperty(globalThis, 'ResizeObserver', {
  configurable: true,
  value: class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
});

Object.defineProperty(window, 'matchMedia', {
  configurable: true,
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

afterEach(async () => {
  cleanup();
  vditorCapture.value = '';
  vditorCapture.onChange = undefined;
  vditorCapture.upload = undefined;
  await changeLanguage('zh-CN');
});

const vditorCapture = vi.hoisted(() => ({
  value: '',
  onChange: undefined as ((value: string) => void) | undefined,
  upload: undefined as
    | {
        folderPath?: string;
        maxFileSize?: number;
        allowedMimeTypes?: string[];
        resolveUrl?: (file: { fileId?: string }) => string;
      }
    | undefined,
}));

vi.mock('@shenbi/vditor-tools', () => ({
  VditorContent: (props: {
    value?: string;
    onChange?: (value: string) => void;
    upload?: typeof vditorCapture.upload;
  }) => {
    vditorCapture.value = props.value ?? '';
    vditorCapture.onChange = props.onChange;
    vditorCapture.upload = props.upload;
    return null;
  },
  VditorPreview: () => null,
  getVditorPreviewUrl: (file: { fileId?: string }) =>
    file.fileId ? `/apis/locode/file/download/preview/${file.fileId}` : '',
}));

function bootstrapResponse(path: string) {
  if (path.endsWith('/counts')) return { openCount: 1, closedCount: 0, totalCount: 1 };
  if (path.endsWith('/capabilities')) {
    return {
      userCode: 'u1',
      canCreate: true,
      canComment: true,
      canEditAny: false,
      canAssign: false,
      canManageLabels: false,
      canChangeState: false,
    };
  }
  if (path.includes('/sys/group/')) return [];
  if (path.endsWith('/label-suggestions')) return [];
  return undefined;
}

describe('Issue editor integration', () => {
  const assignmentIssue: IssueRecord = {
    taskId: 'assigned-task',
    issueNo: 23,
    taskTitle: '待处理问题',
    taskContent: '问题正文',
    taskState: 'O',
    taskClass: 'B',
    taskPriority: 'C',
    taskReporter: 'reporter',
    taskOfficer: 'reader',
    taskOfficerName: '原负责人',
  };
  const assignmentMembers = [
    { userCode: 'dev', userName: '开发成员', roleCode: 'developer' },
    { userCode: 'pm', userName: '项目经理', roleCode: 'manager' },
    { userCode: 'reader', userName: '普通成员', roleCode: 'projectMember' },
    { userCode: 'collaborator', userName: '另一参与成员', roleCode: 'projectMember' },
    { userCode: 'tenant-admin', userName: '租户管理', roleCode: 'admin' },
    { userCode: 'unknown', userName: '未设角色' },
  ];
  const assignmentCapabilities = {
    userCode: 'reader',
    projectRole: 'projectMember',
    canCreate: true,
    canComment: false,
    canEditAny: false,
    canAssign: true,
    canManageLabels: false,
    canChangeState: false,
    canCreateBlank: false,
  };

  it.each(['create', 'edit'])(
    'offers every project participant as an assignee in %s',
    async (mode) => {
      const request = vi.fn(async (path: string) => {
        if (path.endsWith('/assigned-task')) return assignmentIssue;
        return { ...assignmentIssue, taskOfficer: 'collaborator', taskOfficerName: '另一参与成员' };
      });
      const context: PluginContext = {
        commands: { execute: vi.fn(async () => undefined) },
        backend: { applicationId: 'app-a', userCode: 'reader', request: request as never },
      };
      render(
        <IssueEditor
          context={context}
          {...(mode === 'edit' ? { issue: assignmentIssue } : {})}
          tab={{
            fileId: `workbench:issues.compose:assignee-${mode}`,
            fileName: '任务',
            viewId: 'issues.compose',
            params: { issueTemplateId: 'bug' },
          }}
          metadata={{
            capabilities: assignmentCapabilities,
            members: assignmentMembers,
            labelSuggestions: [],
          }}
        />,
      );
      const control = await screen.findByRole('combobox', { name: '负责人' });
      if (mode === 'edit') expect(screen.getByText('原负责人')).toBeTruthy();
      fireEvent.mouseDown(control);
      await waitFor(() => {
        expect(
          [...document.querySelectorAll('.ant-select-item-option-content')].map(
            (node) => node.textContent,
          ),
        ).toEqual(['开发成员', '项目经理', '普通成员', '另一参与成员', '租户管理', '未设角色']);
      });
      fireEvent.click(
        screen.getByText('另一参与成员', { selector: '.ant-select-item-option-content' }),
      );
      fireEvent.change(screen.getByPlaceholderText('任务标题'), {
        target: { value: '变更负责人' },
      });
      fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
      await waitFor(() =>
        expect(request).toHaveBeenCalledWith(
          mode === 'edit' ? '/pm/issues/assigned-task/assignee' : '/pm/issues',
          expect.objectContaining({
            method: mode === 'edit' ? 'PUT' : 'POST',
            body: expect.objectContaining(
              mode === 'edit' ? { userCode: 'collaborator' } : { taskOfficer: 'collaborator' },
            ),
          }),
        ),
      );
    },
  );

  it('saves unrelated edits without rewriting an unchanged assignee', async () => {
    const request = vi.fn(async (_path: string) => assignmentIssue);
    const onSaved = vi.fn();
    render(
      <IssueEditor
        context={{
          backend: { applicationId: 'app-a', userCode: 'reader', request: request as never },
        }}
        issue={assignmentIssue}
        metadata={{
          capabilities: assignmentCapabilities,
          members: assignmentMembers,
          labelSuggestions: [],
        }}
        onSaved={onSaved}
      />,
    );
    expect(await screen.findByText('原负责人')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('任务标题'), { target: { value: '只修改标题' } });
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(request).toHaveBeenCalledWith(
      '/pm/issues/assigned-task',
      expect.objectContaining({ method: 'PUT' }),
    );
    expect(request.mock.calls.some(([path]) => path.endsWith('/assignee'))).toBe(false);
  });

  it('lets an ordinary project participant assign and clear from detail without full-edit permission', async () => {
    let issue = assignmentIssue;
    const request = vi.fn(async (path: string, options?: { method?: string; body?: unknown }) => {
      if (path.endsWith('/assignee')) {
        const userCode = (options?.body as { userCode: string | null }).userCode;
        issue = {
          ...issue,
          taskOfficer: userCode ?? undefined,
          taskOfficerName: userCode ? '另一参与成员' : undefined,
        };
        return issue;
      }
      if (path.endsWith('/capabilities')) return assignmentCapabilities;
      if (path.includes('/sys/group/')) return assignmentMembers;
      if (path.endsWith('/assigned-task')) return issue;
      return bootstrapResponse(path) ?? { objList: [], pageDesc: { totalRows: 0 } };
    });
    const context: PluginContext = {
      commands: { execute: vi.fn(async () => undefined) },
      backend: { applicationId: 'app-a', userCode: 'reader', request: request as never },
    };
    render(
      <IssueDetailView
        context={context}
        tab={{
          fileId: 'detail-assignment',
          fileName: '任务',
          viewId: 'issues.detail',
          params: { taskId: issue.taskId },
        }}
        store={new IssueStore()}
        saveRegistry={new IssueSaveRegistry()}
      />,
    );
    const control = await screen.findByRole('combobox', { name: '负责人' });
    expect(screen.getByText('原负责人')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /编\s*辑/ })).toBeNull();
    fireEvent.mouseDown(control);
    await waitFor(() =>
      expect(
        [...document.querySelectorAll('.ant-select-item-option-content')].map(
          (node) => node.textContent,
        ),
      ).toEqual(['开发成员', '项目经理', '普通成员', '另一参与成员', '租户管理', '未设角色']),
    );
    fireEvent.click(
      screen.getByText('另一参与成员', { selector: '.ant-select-item-option-content' }),
    );
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/pm/issues/assigned-task/assignee', {
        method: 'PUT',
        body: { userCode: 'collaborator' },
      }),
    );
    await waitFor(() =>
      expect(control.closest('.ant-select')?.textContent).toContain('另一参与成员'),
    );
    await waitFor(() => expect((control as HTMLInputElement).disabled).toBe(false));
    fireEvent.mouseDown(document.querySelector('.ant-select-clear')!);
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/pm/issues/assigned-task/assignee', {
        method: 'PUT',
        body: { userCode: null },
      }),
    );
    await waitFor(() => expect(screen.getByText('未分配')).toBeTruthy());
    expect(
      request.mock.calls.some(
        ([path, options]) => path === '/pm/issues/assigned-task' && options?.method === 'PUT',
      ),
    ).toBe(false);
  });
  it('does not refresh the previous application after a pending assignment leaves the detail view', async () => {
    let resolveAssignment: ((issue: IssueRecord) => void) | undefined;
    const request = vi.fn(async (path: string) => {
      if (path.endsWith('/assignee')) {
        return new Promise<IssueRecord>((resolve) => {
          resolveAssignment = resolve;
        });
      }
      if (path.endsWith('/capabilities')) return assignmentCapabilities;
      if (path.includes('/sys/group/')) return assignmentMembers;
      if (path.endsWith('/assigned-task')) return assignmentIssue;
      return bootstrapResponse(path) ?? { objList: [], pageDesc: { totalRows: 0 } };
    });
    const context: PluginContext = {
      backend: { applicationId: 'app-a', userCode: 'dev', request: request as never },
    };
    const store = new IssueStore();
    const view = render(
      <IssueDetailView
        context={context}
        tab={{
          fileId: 'pending-assignment',
          fileName: '任务',
          viewId: 'issues.detail',
          params: { taskId: assignmentIssue.taskId },
        }}
        store={store}
        saveRegistry={new IssueSaveRegistry()}
      />,
    );
    const control = await screen.findByRole('combobox', { name: '负责人' });
    fireEvent.mouseDown(control);
    fireEvent.click(
      await screen.findByText('开发成员', { selector: '.ant-select-item-option-content' }),
    );
    await waitFor(() => expect(resolveAssignment).toBeDefined());
    expect((control as HTMLInputElement).disabled).toBe(true);
    const requestsBeforeLeaving = request.mock.calls.length;
    view.unmount();
    store.ensureApplication({ backend: { applicationId: 'app-b', request: async () => [] } });
    await act(async () => {
      resolveAssignment?.({ ...assignmentIssue, taskOfficer: 'dev' });
    });
    expect(store.getSnapshot()).toMatchObject({ applicationId: 'app-b', rows: [], details: {} });
    expect(request).toHaveBeenCalledTimes(requestsBeforeLeaving);
  });

  it('switches template chrome without rewriting an edited draft or its resource markers', async () => {
    const setJSON = vi.fn(async () => undefined);
    const execute = vi.fn(async () => undefined);
    const context: PluginContext = {
      commands: { execute },
      persistence: {
        getJSON: vi.fn(async () => undefined),
        setJSON,
        remove: vi.fn(async () => undefined),
      },
      backend: {
        applicationId: 'app-a',
        userCode: 'member01',
        request: async (path) => bootstrapResponse(path) as never,
      },
    };
    render(
      <IssueComposeView
        context={context}
        tab={{
          fileId: 'workbench:issues.compose:bilingual',
          fileName: '新建任务',
          viewId: 'issues.compose',
          params: { issueTemplateId: 'bug' },
        }}
        store={new IssueStore()}
        saveRegistry={new IssueSaveRegistry()}
      />,
    );
    await screen.findByRole('heading', { name: '新建缺陷' });
    fireEvent.change(screen.getByPlaceholderText('任务标题'), {
      target: { value: 'Open 标题保持原样' },
    });
    const body =
      serializeIssueTemplate('bug', {
        problem: '业务正文 Bold 标题',
        steps: '1. 执行用户操作',
        expected: '保留正文',
        actual: '保留状态',
      }) + '\n[@页面 订单列表](#locode-resource/page/page-1)';
    act(() => vditorCapture.onChange?.(body));
    await waitFor(() => expect(setJSON).toHaveBeenCalled());
    const persisted = JSON.stringify(setJSON.mock.calls.at(-1));
    const writeCount = setJSON.mock.calls.length;
    const syncCount = execute.mock.calls.length;
    const displayedBody = vditorCapture.value;
    await act(async () => changeLanguage('en-US'));
    expect(screen.getByRole('heading', { name: 'New bug' })).toBeTruthy();
    expect(screen.getByPlaceholderText('Issue title').getAttribute('value')).toBe(
      'Open 标题保持原样',
    );
    expect(screen.getByRole('button', { name: /Save/ })).toBeTruthy();
    expect(vditorCapture.value).toBe(displayedBody);
    expect(setJSON).toHaveBeenCalledTimes(writeCount);
    expect(JSON.stringify(setJSON.mock.calls.at(-1))).toBe(persisted);
    expect(execute).toHaveBeenCalledTimes(syncCount);
    await act(async () => changeLanguage('zh-CN'));
    expect(screen.getByRole('heading', { name: '新建缺陷' })).toBeTruthy();
    expect(vditorCapture.value).toBe(displayedBody);
    expect(setJSON).toHaveBeenCalledTimes(writeCount);
  });
  it('hides the blank template from ordinary members', async () => {
    const context: PluginContext = {
      commands: { execute: vi.fn(async () => undefined) },
      backend: {
        applicationId: 'app-a',
        userCode: 'member01',
        request: async (path) => bootstrapResponse(path) as never,
      },
    };

    render(
      <IssueComposeView
        context={context}
        tab={{
          fileId: 'workbench:issues.compose:ordinary',
          fileName: '新建 Issue',
          viewId: 'issues.compose',
          instanceId: 'ordinary',
        }}
        store={new IssueStore()}
        saveRegistry={new IssueSaveRegistry()}
      />,
    );

    expect(await screen.findByRole('button', { name: /缺陷报告/ })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('button', { name: /空白任务/ })).toBeNull());
  });

  it('uses a structured Bug template and submits normalized Markdown', async () => {
    const requests: Array<{ path: string; options?: Record<string, unknown> }> = [];
    const execute = vi.fn(async () => undefined);
    const context: PluginContext = {
      commands: { execute },
      backend: {
        applicationId: 'app-a',
        userCode: 'manager01',
        request: async (path, options) => {
          requests.push({ path, options: options as Record<string, unknown> });
          const bootstrap = bootstrapResponse(path);
          if (path.endsWith('/capabilities')) {
            return {
              ...(bootstrap as object),
              canCreateBlank: true,
            } as never;
          }
          if (bootstrap !== undefined) return bootstrap as never;
          if (path === '/pm/issues' && options?.method === 'POST') {
            return {
              taskId: 'task-created',
              issueNo: 18,
              taskTitle: '保存后列表为空',
              taskState: 'O',
              taskClass: 'B',
              taskPriority: 'C',
              taskReporter: 'manager01',
            } as never;
          }
          if (path === '/pm/issues') return { objList: [], pageDesc: { totalRows: 0 } } as never;
          return [] as never;
        },
      },
    };

    render(
      <IssueComposeView
        context={context}
        tab={{
          fileId: 'workbench:issues.compose:new',
          fileName: '新建 Issue',
          viewId: 'issues.compose',
          instanceId: 'new',
        }}
        store={new IssueStore()}
        saveRegistry={new IssueSaveRegistry()}
      />,
    );

    expect(await screen.findByRole('button', { name: /空白任务/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /缺陷报告/ }));
    fireEvent.change(screen.getByPlaceholderText('任务标题'), {
      target: { value: '保存后列表为空' },
    });
    act(() => {
      vditorCapture.onChange?.(
        serializeIssueTemplate('bug', {
          problem: '保存后没有数据',
          steps: '1. 点击保存',
          expected: '显示数据',
          actual: '列表为空',
        }),
      );
    });
    fireEvent.click(screen.getByRole('button', { name: /保存/ }));

    await waitFor(() =>
      expect(requests).toContainEqual(
        expect.objectContaining({
          path: '/pm/issues',
          options: expect.objectContaining({
            method: 'POST',
            body: expect.objectContaining({
              issueTemplateId: 'bug',
              taskClass: 'B',
              issueLabels: 'bug',
              taskContent: expect.stringContaining('<!-- locode-issue-template:bug@2 -->'),
            }),
          }),
        }),
      ),
    );
  });

  it('opens application feedback as a Bug and saves incomplete sections with a warning', async () => {
    const requests: Array<{ path: string; options?: Record<string, unknown> }> = [];
    const context: PluginContext = {
      commands: { execute: vi.fn(async () => undefined) },
      backend: {
        applicationId: 'app-a',
        userCode: 'member01',
        request: async (path, options) => {
          requests.push({ path, options: options as Record<string, unknown> });
          if (path === '/pm/issues' && options?.method === 'POST') {
            return {
              taskId: 'task-created',
              issueNo: 18,
              taskTitle: '列表展示异常',
              taskState: 'O',
              taskClass: 'B',
              taskPriority: 'C',
              taskReporter: 'member01',
            } as never;
          }
          return bootstrapResponse(path) as never;
        },
      },
    };

    render(
      <IssueComposeView
        context={context}
        tab={{
          fileId: 'workbench:issues.compose:feedback',
          fileName: '新建 Issue',
          viewId: 'issues.compose',
          instanceId: 'feedback',
          params: {
            issueTemplateId: 'bug',
            issueResourceType: 'page',
            issueResourceId: 'page-1',
            issueResourceName: '订单列表',
          },
        }}
        store={new IssueStore()}
        saveRegistry={new IssueSaveRegistry()}
      />,
    );

    expect(await screen.findByRole('heading', { name: '新建缺陷' })).toBeTruthy();
    expect(vditorCapture.value).toContain('<!-- locode-issue-template:bug@2 -->');
    expect(vditorCapture.value).toContain('## 复现步骤');
    expect(vditorCapture.value).toContain('#locode-resource/page/page-1');
    fireEvent.change(screen.getByPlaceholderText('任务标题'), {
      target: { value: '列表展示异常' },
    });
    fireEvent.click(screen.getByRole('button', { name: /保存/ }));

    expect(await screen.findByText(/建议补充章节/)).toBeTruthy();
    expect(screen.getByRole('alert').className).toContain('ant-alert-warning');
    await waitFor(() =>
      expect(requests).toContainEqual(
        expect.objectContaining({
          path: '/pm/issues',
          options: expect.objectContaining({
            method: 'POST',
            body: expect.objectContaining({
              taskTitle: '列表展示异常',
              issueTemplateId: 'bug',
              taskContent: expect.stringContaining('#locode-resource/page/page-1'),
            }),
          }),
        }),
      ),
    );
  });

  it('restores a draft, marks the workbench tab dirty and explicitly discards it', async () => {
    const savedDraft: IssueDraft = {
      taskTitle: '恢复的草稿',
      taskContent: '草稿正文',
      taskClass: 'B',
      taskPriority: 'A',
      labels: [],
    };
    const execute = vi.fn(async () => undefined);
    const remove = vi.fn(async () => undefined);
    const setJSON = vi.fn(async () => undefined);
    const confirm = vi.fn(async () => true);
    const context: PluginContext = {
      commands: { execute },
      dialogs: { confirm },
      persistence: {
        getJSON: vi.fn(async () => savedDraft),
        setJSON,
        remove,
      },
      backend: {
        applicationId: 'app-a',
        userCode: 'u1',
        request: async (path) => bootstrapResponse(path) as never,
      },
    };
    const tab: WorkbenchViewRenderContext = {
      fileId: 'workbench:issues.compose:new',
      fileName: '新建 Issue',
      viewId: 'issues.compose',
      instanceId: 'new',
    };

    render(
      <IssueComposeView
        context={context}
        tab={tab}
        store={new IssueStore()}
        saveRegistry={new IssueSaveRegistry()}
      />,
    );

    await screen.findByDisplayValue('恢复的草稿');
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith('tab.syncState', {
        fileId: tab.fileId,
        isDirty: true,
      }),
    );
    expect(vditorCapture.upload).toMatchObject({
      folderPath: 'static/issues',
      maxFileSize: 10 * 1024 * 1024,
      allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
    });
    expect(vditorCapture.upload?.resolveUrl?.({ fileId: 'file-a' })).toBe(
      '/apis/locode/file/download/preview/file-a',
    );

    fireEvent.click(screen.getByRole('button', { name: /放\s*弃/ }));

    await waitFor(() => expect(remove).toHaveBeenCalledWith('issues.drafts', expect.any(String)));
    expect(confirm).toHaveBeenCalled();
    expect(execute).toHaveBeenCalledWith('tab.close', { fileId: tab.fileId });
  });

  it('shows a deleted resource and disables navigation actions', async () => {
    const issue: IssueRecord = {
      taskId: 'task-1',
      issueNo: 12,
      taskTitle: '资源引用',
      taskContent: '[@页面 已删除](#locode-resource/page/missing-page)',
      taskState: 'O',
      taskClass: 'T',
      taskPriority: 'C',
      taskReporter: 'u1',
    };
    const context: PluginContext = {
      commands: { execute: vi.fn(async () => undefined) },
      filesystem: {
        createFile: async () => '',
        readFile: async () => '',
        writeFile: async () => undefined,
        deleteFile: async () => undefined,
        queryFileOptions: () => [],
      },
      backend: {
        applicationId: 'app-a',
        userCode: 'u1',
        request: async (path) => {
          const bootstrap = bootstrapResponse(path);
          if (bootstrap !== undefined) return bootstrap as never;
          if (path.endsWith('/comments'))
            return { objList: [], pageDesc: { totalRows: 0 } } as never;
          if (path.endsWith('/task-1')) return issue as never;
          return [] as never;
        },
      },
    };
    const store = new IssueStore();
    await act(async () => {
      await store.loadDetail(context, issue.taskId);
    });

    render(
      <IssueDetailView
        context={context}
        tab={{
          fileId: 'workbench:issues.detail:task-1',
          fileName: 'Issue 详情',
          viewId: 'issues.detail',
          instanceId: issue.taskId,
          params: { taskId: issue.taskId },
        }}
        store={store}
        saveRegistry={new IssueSaveRegistry()}
      />,
    );

    expect(await screen.findByText(/资源已不存在/)).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: '负责人' })).toBeNull();
    expect(
      (screen.getByRole('button', { name: '在编辑器打开' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect((screen.getByRole('button', { name: '运行页' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });
});
