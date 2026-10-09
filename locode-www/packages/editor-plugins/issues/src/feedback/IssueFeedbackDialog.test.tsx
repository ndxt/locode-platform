// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import type { IssueRecord } from '../types';
import { IssueFeedbackDialog } from './IssueFeedbackDialog';

const editor = vi.hoisted(() => ({ theme: undefined as string | undefined }));
vi.mock('@shenbi/vditor-tools', () => ({
  getVditorPreviewUrl: (file: { fileId?: string }) =>
    `/apis/locode/file/download/preview/${file.fileId}`,
  VditorContent: (props: {
    value: string;
    onChange: (value: string) => void;
    theme?: string;
    readOnly?: boolean;
  }) => {
    editor.theme = props.theme;
    return (
      <textarea
        aria-label="Feedback markdown"
        value={props.value}
        readOnly={props.readOnly}
        onChange={(event) => props.onChange(event.target.value)}
      />
    );
  },
  VditorPreview: (props: { value: string; theme?: string }) => (
    <div data-testid="Feedback preview" data-theme={props.theme}>
      {props.value}
    </div>
  ),
}));

const ownIssue: IssueRecord = {
  taskId: 'own-task',
  issueNo: 10,
  taskTitle: '本人问题',
  taskContent: '## 问题描述\n初始问题\n\n![截图](#locode-file/screenshot-1)',
  taskState: 'O',
  taskClass: 'B',
  taskPriority: 'C',
  taskReporter: 'u1',
  createTime: '2026-10-09T12:00:00',
};

function createContext(
  request: ReturnType<typeof vi.fn>,
  applicationId = 'app-a',
  userCode = 'u1',
): PluginContext {
  const key = (namespace: string, item: string) =>
    `${applicationId}:${userCode}:${namespace}:${item}`;
  return {
    backend: { applicationId, topUnit: 'tenant-a', userCode, request: request as never },
    persistence: {
      async getJSON<T>(namespace: string, item: string) {
        const stored = localStorage.getItem(key(namespace, item));
        return stored === null ? undefined : (JSON.parse(stored) as T);
      },
      async setJSON(namespace, item, value) {
        localStorage.setItem(key(namespace, item), JSON.stringify(value));
      },
      async remove(namespace, item) {
        localStorage.removeItem(key(namespace, item));
      },
    },
  };
}

function baseRequest(issue = ownIssue) {
  return vi.fn(
    async (
      path: string,
      options?: { method?: string; body?: unknown; query?: Record<string, unknown> },
    ) => {
      if (path === '/pm/issues/feedback') return { objList: [issue], pageDesc: { totalRows: 1 } };
      if (path.endsWith('/comments')) return { objList: [], pageDesc: { totalRows: 0 } };
      if (path === '/pm/issues') return { ...issue, taskId: 'created-task', issueNo: 23 };
      if (path === '/pm/issues/feedback/own-task')
        return { ...issue, ...(options?.method === 'PUT' ? (options.body as object) : {}) };
      throw new Error(`Unexpected feedback request: ${path}`);
    },
  );
}

function mount(request: ReturnType<typeof vi.fn>, context = createContext(request)) {
  const onClose = vi.fn();
  const view = render(
    <IssueFeedbackDialog
      context={context}
      userCode={context.backend!.userCode!}
      theme="classic"
      onClose={onClose}
    />,
  );
  return { ...view, onClose, context };
}

async function createFeedback() {
  fireEvent.click(await screen.findByRole('button', { name: '反馈问题' }));
  await screen.findByPlaceholderText('任务标题');
}

beforeEach(async () => {
  vi.stubEnv('NODE_ENV', 'development');
  await changeLanguage('zh-CN');
  localStorage.clear();
  const getComputedStyle = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => getComputedStyle(element));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn(() => ({
      matches: false,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('Feedback dialog owned by the issues module', () => {
  it('loads only scoped own issues by default, offers edit/delete, and ignores an older status response', async () => {
    let resolveOpen!: (value: unknown) => void;
    const request = vi.fn((_path, options) =>
      options.query.includeClosed
        ? Promise.resolve({
            objList: [
              ownIssue,
              { ...ownIssue, taskId: 'closed', taskTitle: '已关闭问题', taskState: 'C' },
              { ...ownIssue, taskId: 'foreign', taskTitle: '他人问题', taskReporter: 'u2' },
            ],
            pageDesc: { totalRows: 2 },
          })
        : new Promise((resolve) => {
            resolveOpen = resolve;
          }),
    );
    mount(request);
    await screen.findByRole('button', { name: '反馈问题' });
    expect(request).toHaveBeenCalledWith('/pm/issues/feedback', {
      query: {
        applicationId: 'app-a',
        topUnit: 'tenant-a',
        includeClosed: false,
        pageNo: 1,
        pageSize: 20,
      },
    });
    fireEvent.click(screen.getByRole('switch', { name: '显示全部状态' }));
    const ownRow = (await screen.findByText('本人问题')).closest('[role="listitem"]')!;
    expect(within(ownRow as HTMLElement).getByRole('button', { name: /修\s*改/ })).toBeTruthy();
    expect(
      (within(ownRow as HTMLElement).getByRole('button', { name: /删\s*除/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
    expect(
      within(screen.getByText('已关闭问题').closest('[role="listitem"]') as HTMLElement).getByRole(
        'button',
        { name: /查\s*看/ },
      ),
    ).toBeTruthy();
    expect(screen.queryByText('他人问题')).toBeNull();
    await act(async () =>
      resolveOpen({
        objList: [{ ...ownIssue, taskTitle: '过期结果' }],
        pageDesc: { totalRows: 1 },
      }),
    );
    expect(screen.queryByText('过期结果')).toBeNull();
    expect(screen.getByText('已关闭问题')).toBeTruthy();
  });

  it('creates a Bug with nonblocking template recommendations and locks navigation until saved', async () => {
    let finish!: (value: unknown) => void;
    const request = baseRequest();
    const original = request.getMockImplementation()!;
    request.mockImplementation((path, options) =>
      path === '/pm/issues'
        ? new Promise((resolve) => {
            finish = resolve;
          })
        : original(path, options),
    );
    mount(request);
    await createFeedback();
    fireEvent.change(screen.getByPlaceholderText('任务标题'), {
      target: { value: '不完整也能反馈' },
    });
    fireEvent.change(screen.getByLabelText('Feedback markdown'), {
      target: { value: '## 问题描述\n按钮失败' },
    });
    const save = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, cancelable: true });
    window.dispatchEvent(save);
    await waitFor(() => expect(finish).toBeDefined());
    expect(save.defaultPrevented).toBe(true);
    expect(screen.getByText(/建议补充章节/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Close' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect((screen.getByRole('button', { name: '返回列表' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(request).toHaveBeenCalledWith('/pm/issues', {
      method: 'POST',
      body: expect.objectContaining({
        taskTitle: '不完整也能反馈',
        taskClass: 'B',
        issueTemplateId: 'bug',
        issueLabels: 'bug',
        taskOfficer: undefined,
        applicationId: 'app-a',
        topUnit: 'tenant-a',
      }),
    });
    await act(async () => finish({ ...ownIssue, taskId: 'created-task' }));
    await screen.findByRole('button', { name: '反馈问题' });
    expect(request.mock.calls.filter(([path]) => path === '/pm/issues/feedback')).toHaveLength(2);
    expect(
      request.mock.calls.every(([path]) => path === '/pm/issues' || path === '/pm/issues/feedback'),
    ).toBe(true);
  });

  it.each(['F', 'T'])(
    'edits an unassigned %s issue with the owner PUT and returns to a refreshed list',
    async (taskClass) => {
      const issue = {
        ...ownIssue,
        taskClass: taskClass as 'F' | 'T',
        issueLabels: taskClass === 'F' ? 'feature,用户标签' : 'task,用户标签',
      };
      const request = baseRequest(issue);
      mount(request);
      fireEvent.click(await screen.findByRole('button', { name: /修\s*改/ }));
      const input = await screen.findByPlaceholderText('任务标题');
      expect((input as HTMLInputElement).value).toBe('本人问题');
      expect(screen.queryByRole('button', { name: '更换模板' })).toBeNull();
      expect((screen.getByRole('combobox', { name: '负责人' }) as HTMLInputElement).disabled).toBe(
        true,
      );
      fireEvent.change(input, { target: { value: '修改已有问题' } });
      fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
      await screen.findByRole('button', { name: '反馈问题' });
      expect(request).toHaveBeenCalledWith('/pm/issues/feedback/own-task', {
        method: 'PUT',
        query: { applicationId: 'app-a', topUnit: 'tenant-a' },
        body: {
          taskTitle: '修改已有问题',
          taskContent: issue.taskContent,
          taskPriority: 'C',
          deadlineTime: undefined,
        },
      });
      expect(
        request.mock.calls.some(
          ([path, options]) => path === '/pm/issues' && options?.method === 'POST',
        ),
      ).toBe(false);
      expect(request.mock.calls.filter(([path]) => path === '/pm/issues/feedback')).toHaveLength(2);
    },
  );

  it('rechecks eligibility before opening edit when another member has assigned the issue', async () => {
    const request = baseRequest();
    const original = request.getMockImplementation()!;
    request.mockImplementation((path, options) =>
      path === '/pm/issues/feedback/own-task'
        ? Promise.resolve({ ...ownIssue, taskOfficer: 'developer' })
        : original(path, options),
    );
    mount(request);
    fireEvent.click(await screen.findByRole('button', { name: /修\s*改/ }));
    expect(await screen.findByText(/问题已分配或关闭/)).toBeTruthy();
    expect(screen.queryByPlaceholderText('任务标题')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /查\s*看/ }));
    await screen.findByRole('button', { name: '发送评论' });
  });

  it.each(['O', 'C'])(
    'shows and adds comments on an assigned/closed %s issue from its title',
    async (state) => {
      const issue = {
        ...ownIssue,
        taskState: state as 'O' | 'C',
        taskOfficer: state === 'O' ? 'developer' : undefined,
      };
      let posted = false;
      const request = baseRequest(issue);
      const original = request.getMockImplementation()!;
      request.mockImplementation(async (path, options) => {
        if (path.endsWith('/comments')) {
          if (options?.method === 'POST') {
            posted = true;
            return { logId: 'new-comment', logContent: '补充说明', userCode: 'u1' };
          }
          return {
            objList: [
              {
                logId: 'comment-1',
                logContent: '开发回复\n![回复截图](#locode-file/reply-1)',
                userCode: 'dev',
                userName: '开发人员',
              },
              ...(posted ? [{ logId: 'new-comment', logContent: '补充说明', userCode: 'u1' }] : []),
            ],
            pageDesc: { totalRows: posted ? 2 : 1 },
          };
        }
        return original(path, options);
      });
      mount(request);
      fireEvent.click(await screen.findByRole('button', { name: '本人问题' }));
      expect(await screen.findByText('开发人员')).toBeTruthy();
      expect(
        screen
          .getAllByTestId('Feedback preview')
          .some((item) => item.textContent?.includes('/apis/locode/file/download/preview/reply-1')),
      ).toBe(true);
      expect(screen.getAllByTestId('Feedback preview')[0]?.getAttribute('data-theme')).toBe(
        'classic',
      );
      fireEvent.change(screen.getByLabelText('Feedback markdown'), {
        target: { value: '补充说明' },
      });
      fireEvent.click(screen.getByRole('button', { name: '发送评论' }));
      await waitFor(() =>
        expect(
          screen.getAllByTestId('Feedback preview').some((item) => item.textContent === '补充说明'),
        ).toBe(true),
      );
      expect(request).toHaveBeenCalledWith('/pm/issues/feedback/own-task/comments', {
        method: 'POST',
        query: { applicationId: 'app-a', topUnit: 'tenant-a' },
        body: { content: '补充说明' },
      });
      expect((screen.getByLabelText('Feedback markdown') as HTMLTextAreaElement).value).toBe('');
    },
  );

  it('keeps comment input after failure and retries failed comment loading without hiding issue details', async () => {
    let failComments = true;
    const request = baseRequest();
    const original = request.getMockImplementation()!;
    request.mockImplementation(async (path, options) => {
      if (path.endsWith('/comments')) {
        if (options?.method === 'POST') throw new Error('评论提交失败');
        if (failComments) throw new Error('评论暂不可用');
      }
      return original(path, options);
    });
    mount(request);
    fireEvent.click(await screen.findByRole('button', { name: '本人问题' }));
    expect(await screen.findByText('评论暂不可用')).toBeTruthy();
    expect(screen.getByTestId('Feedback preview').textContent).toContain('初始问题');
    failComments = false;
    fireEvent.click(screen.getByRole('button', { name: /重\s*试/ }));
    await screen.findByText('暂无评论');
    fireEvent.change(screen.getByLabelText('Feedback markdown'), {
      target: { value: '保留失败评论' },
    });
    fireEvent.click(screen.getByRole('button', { name: '发送评论' }));
    await screen.findByText('评论提交失败');
    expect((screen.getByLabelText('Feedback markdown') as HTMLTextAreaElement).value).toBe(
      '保留失败评论',
    );
  });

  it('never refreshes the previous session when a pending comment completes after a scope switch', async () => {
    let finish!: (value: unknown) => void;
    const request = baseRequest();
    const original = request.getMockImplementation()!;
    request.mockImplementation((path, options) =>
      path.endsWith('/comments') && options?.method === 'POST'
        ? new Promise((resolve) => {
            finish = resolve;
          })
        : original(path, options),
    );
    const view = mount(request);
    fireEvent.click(await screen.findByRole('button', { name: '本人问题' }));
    fireEvent.change(await screen.findByLabelText('Feedback markdown'), {
      target: { value: '旧应用评论' },
    });
    fireEvent.click(screen.getByRole('button', { name: '发送评论' }));
    await waitFor(() => expect(finish).toBeDefined());
    const requestsBeforeSwitch = request.mock.calls.length;
    const nextRequest = vi.fn(async () => ({ objList: [], pageDesc: { totalRows: 0 } }));
    view.rerender(
      <IssueFeedbackDialog
        context={createContext(nextRequest, 'app-b', 'u2')}
        userCode="u2"
        theme="dark"
        onClose={vi.fn()}
      />,
    );
    await screen.findByRole('button', { name: '反馈问题' });
    await act(async () =>
      finish({ logId: 'late-comment', userCode: 'u1', logContent: '旧应用评论' }),
    );
    expect(request).toHaveBeenCalledTimes(requestsBeforeSwitch);
    expect(screen.queryByText('本人问题')).toBeNull();
    expect(nextRequest).toHaveBeenCalledWith('/pm/issues/feedback', {
      query: {
        applicationId: 'app-b',
        topUnit: 'tenant-a',
        includeClosed: false,
        pageNo: 1,
        pageSize: 20,
      },
    });
    expect((screen.getByRole('button', { name: 'Close' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it('keeps a pending comment session active when its host resources rebuild the same scope', async () => {
    let finish!: (value: unknown) => void;
    const request = baseRequest();
    const original = request.getMockImplementation()!;
    request.mockImplementation((path, options) =>
      path.endsWith('/comments') && options?.method === 'POST'
        ? new Promise((resolve) => {
            finish = resolve;
          })
        : original(path, options),
    );
    const view = mount(request);
    fireEvent.click(await screen.findByRole('button', { name: '本人问题' }));
    fireEvent.change(await screen.findByLabelText('Feedback markdown'), {
      target: { value: '资源刷新期间的评论' },
    });
    fireEvent.click(screen.getByRole('button', { name: '发送评论' }));
    await waitFor(() => expect(finish).toBeDefined());
    const latestRequest = vi.fn(async () => ({
      objList: [{ logId: 'posted', logContent: '资源刷新期间的评论', userCode: 'u1' }],
      pageDesc: { totalRows: 1 },
    }));
    view.rerender(
      <IssueFeedbackDialog
        context={createContext(latestRequest)}
        userCode="u1"
        theme="classic"
        onClose={vi.fn()}
      />,
    );
    expect((screen.getByRole('button', { name: 'Close' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(latestRequest).not.toHaveBeenCalled();
    await act(async () =>
      finish({ logId: 'posted', logContent: '资源刷新期间的评论', userCode: 'u1' }),
    );
    await waitFor(() =>
      expect(
        screen
          .getAllByTestId('Feedback preview')
          .some((item) => item.textContent === '资源刷新期间的评论'),
      ).toBe(true),
    );
    expect(latestRequest).toHaveBeenCalledWith('/pm/issues/feedback/own-task/comments', {
      query: { applicationId: 'app-a', topUnit: 'tenant-a', pageNo: 1, pageSize: 200 },
    });
    expect((screen.getByRole('button', { name: 'Close' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
    expect((screen.getByLabelText('Feedback markdown') as HTMLTextAreaElement).value).toBe('');
  });

  it('keeps the existing edit and save lock when its host resources rebuild the same scope', async () => {
    let finish!: (value: unknown) => void;
    const request = baseRequest();
    const original = request.getMockImplementation()!;
    request.mockImplementation((path, options) =>
      options?.method === 'PUT'
        ? new Promise((resolve) => {
            finish = resolve;
          })
        : original(path, options),
    );
    const view = mount(request);
    fireEvent.click(await screen.findByRole('button', { name: /修\s*改/ }));
    const title = await screen.findByPlaceholderText('任务标题');
    fireEvent.change(title, { target: { value: '保存期间的修改' } });
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() => expect(finish).toBeDefined());
    const latestRequest = vi.fn(async () => ({ objList: [], pageDesc: { totalRows: 0 } }));
    view.rerender(
      <IssueFeedbackDialog
        context={createContext(latestRequest)}
        userCode="u1"
        theme="classic"
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByPlaceholderText('任务标题')).toBe(title);
    expect((title as HTMLInputElement).value).toBe('保存期间的修改');
    expect((screen.getByRole('button', { name: 'Close' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    const shortcut = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, cancelable: true });
    window.dispatchEvent(shortcut);
    expect(latestRequest).not.toHaveBeenCalled();
    expect(request.mock.calls.filter(([, options]) => options?.method === 'PUT')).toHaveLength(1);
    await act(async () => finish({ ...ownIssue, taskTitle: '保存期间的修改' }));
    await screen.findByRole('button', { name: '反馈问题' });
    expect(latestRequest).toHaveBeenCalledWith('/pm/issues/feedback', {
      query: {
        applicationId: 'app-a',
        topUnit: 'tenant-a',
        includeClosed: false,
        pageNo: 1,
        pageSize: 20,
      },
    });
    expect((screen.getByRole('button', { name: 'Close' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it('confirms deletion only for own open unassigned issues then refreshes the list', async () => {
    let deleted = false;
    const request = baseRequest();
    request.mockImplementation(async (path, options) => {
      if (options?.method === 'DELETE') {
        deleted = true;
        return undefined;
      }
      return {
        objList: deleted
          ? []
          : [
              ownIssue,
              { ...ownIssue, taskId: 'assigned', taskTitle: '已分配问题', taskOfficer: 'dev' },
            ],
        pageDesc: { totalRows: deleted ? 0 : 2 },
      };
    });
    mount(request);
    const row = (await screen.findByText('本人问题')).closest('[role="listitem"]') as HTMLElement;
    expect(
      (
        within(
          screen.getByText('已分配问题').closest('[role="listitem"]') as HTMLElement,
        ).getByRole('button', { name: /删\s*除/ }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    fireEvent.click(within(row).getByRole('button', { name: /删\s*除/ }));
    await screen.findByText('确认删除问题“本人问题”吗？');
    expect(request.mock.calls.some(([, options]) => options?.method === 'DELETE')).toBe(false);
    fireEvent.click(await screen.findByRole('button', { name: 'OK' }));
    await waitFor(() => expect(screen.queryByText('本人问题')).toBeNull());
    expect(request).toHaveBeenCalledWith('/pm/issues/feedback/own-task', {
      method: 'DELETE',
      query: { applicationId: 'app-a', topUnit: 'tenant-a' },
    });
  });

  it('preserves the active create draft when returning to list and retains the existing draft identity', async () => {
    const request = baseRequest();
    mount(request);
    await createFeedback();
    fireEvent.change(screen.getByPlaceholderText('任务标题'), {
      target: { value: '未提交新问题' },
    });
    await waitFor(() => expect(localStorage.length).toBeGreaterThan(0));
    expect(Object.keys(localStorage)[0]).toContain('feedback:runtime-feedback');
    fireEvent.click(screen.getByRole('button', { name: '返回列表' }));
    await createFeedback();
    expect((screen.getByPlaceholderText('任务标题') as HTMLInputElement).value).toBe(
      '未提交新问题',
    );
  });
});
