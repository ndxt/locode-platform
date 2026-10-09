// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import type { LocodeVditorUploadOptions } from '@shenbi/vditor-tools';
import { IssueFeedbackCommentEditor, IssueFeedbackEditor, IssueSaveRegistry } from './feedback';
import { serializeIssueTemplate } from './templates';
import type { IssueComposeDraft, IssueRecord } from './types';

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

const editor = vi.hoisted(() => ({
  value: '',
  onChange: undefined as ((value: string) => void) | undefined,
  upload: undefined as LocodeVditorUploadOptions | undefined,
  theme: undefined as 'classic' | 'dark' | undefined,
  hint: undefined as ((keyword: string) => Promise<{ html: string; value: string }[]>) | undefined,
  readOnly: false,
}));
vi.mock('@shenbi/vditor-tools', () => ({
  VditorContent: (props: {
    value?: string;
    onChange?: (value: string) => void;
    upload?: LocodeVditorUploadOptions;
    theme?: 'classic' | 'dark';
    readOnly?: boolean;
    options?: { hint?: { extend?: { hint?: typeof editor.hint }[] } };
  }) => {
    editor.value = props.value ?? '';
    editor.onChange = props.onChange;
    editor.upload = props.upload;
    editor.theme = props.theme;
    editor.readOnly = Boolean(props.readOnly);
    editor.hint = props.options?.hint?.extend?.[0]?.hint;
    return null;
  },
  getVditorPreviewUrl: (file: { fileId?: string }) =>
    file.fileId ? `/apis/locode/file/download/preview/${file.fileId}` : '',
}));

afterEach(async () => {
  cleanup();
  editor.value = '';
  editor.onChange = undefined;
  editor.upload = undefined;
  editor.theme = undefined;
  editor.hint = undefined;
  editor.readOnly = false;
  await changeLanguage('zh-CN');
});

const bugMarkdown = serializeIssueTemplate('bug', {
  problem: '订单列表没有数据',
  steps: '1. 打开订单列表',
  expected: '显示订单',
  actual: '列表为空',
});
const created: IssueRecord = {
  taskId: 'feedback-1',
  issueNo: 21,
  taskTitle: '订单列表异常',
  taskClass: 'B',
  taskPriority: 'C',
  taskState: 'O',
  taskReporter: 'tenant-user',
};

function setup(savedDraft?: IssueComposeDraft) {
  const draftKey = 'app-a:tenant-user:feedback:runtime-feedback';
  const drafts = new Map<string, unknown>();
  if (savedDraft) drafts.set(draftKey, savedDraft);
  const execute = vi.fn(async () => undefined);
  const request = vi.fn(async (path: string, options?: { method?: string }) => {
    if (path === '/pm/issues' && options?.method === 'POST') return created;
    throw new Error(`Unexpected developer API: ${path}`);
  });
  const persistence = {
    getJSON: vi.fn(async (_namespace: string, key: string) => drafts.get(key)),
    setJSON: vi.fn(async (_namespace: string, key: string, value: unknown) => {
      drafts.set(key, value);
    }),
    remove: vi.fn(async (_namespace: string, key: string) => {
      drafts.delete(key);
    }),
  };
  const error = vi.fn();
  const success = vi.fn();
  const confirm = vi.fn(async () => true);
  const context: PluginContext = {
    backend: {
      applicationId: 'app-a',
      topUnit: 'tenant-a',
      userCode: 'tenant-user',
      request: request as NonNullable<PluginContext['backend']>['request'],
    },
    commands: { execute },
    persistence: persistence as NonNullable<PluginContext['persistence']>,
    notifications: { error, success },
    dialogs: { confirm },
  };
  const onCancel = vi.fn();
  const onCreated = vi.fn();
  const uploadHandler = vi.fn(async () => ({ files: [{ fileId: 'image-1' }] }));
  const upload = { uploadHandler, folderPath: 'static', resolveUrl: () => '/preview/image-1' };
  return {
    context,
    request,
    execute,
    persistence,
    drafts,
    draftKey,
    error,
    success,
    confirm,
    onCancel,
    onCreated,
    upload,
  };
}

describe('Runtime issue feedback', () => {
  it('uses the existing Bug form without loading project metadata or exposing template changes', async () => {
    const host = setup();
    render(<IssueFeedbackEditor {...host} theme="classic" />);
    await screen.findByRole('heading', { name: '问题反馈' });
    expect(editor.value).toContain('<!-- locode-issue-template:bug@2 -->');
    expect(screen.queryByRole('button', { name: '更换模板' })).toBeNull();
    const controls = screen.getAllByRole('combobox') as HTMLInputElement[];
    expect(controls[0].disabled).toBe(true);
    expect(controls[1].disabled).toBe(false);
    expect(controls[2].disabled).toBe(true);
    expect(controls[3].disabled).toBe(true);
    expect(screen.getByText('bug')).toBeTruthy();
    expect(host.request).not.toHaveBeenCalled();
    expect(host.execute).not.toHaveBeenCalled();
    expect(editor.upload).toMatchObject({
      folderPath: 'static',
      uploadHandler: host.upload.uploadHandler,
      resolveUrl: host.upload.resolveUrl,
      maxFileSize: 10 * 1024 * 1024,
      allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
    });
    expect(editor.upload?.commandExecutor).toBeUndefined();
    expect(editor.theme).toBe('classic');
    const body = editor.value;
    await act(async () => changeLanguage('en-US'));
    expect(screen.getByRole('heading', { name: 'Problem feedback' })).toBeTruthy();
    expect(editor.value).toBe(body);
    expect(host.request).not.toHaveBeenCalled();
  });

  it.each(['empty', 'removed'])(
    'saves when the expected-result section is %s and shows a recommendation',
    async (section) => {
      const host = setup();
      const onSavingChange = vi.fn();
      render(<IssueFeedbackEditor {...host} onSavingChange={onSavingChange} />);
      await screen.findByRole('heading', { name: '问题反馈' });
      fireEvent.change(screen.getByPlaceholderText('任务标题'), {
        target: { value: '订单列表异常' },
      });
      const markdown = serializeIssueTemplate('bug', {
        problem: '订单列表没有数据',
        steps: '1. 打开订单列表',
        actual: '列表为空',
      });
      const body =
        section === 'removed' ? markdown.replace(/## 预期结果[\s\S]*?(?=\n##\s+|$)/, '') : markdown;
      act(() => editor.onChange?.(body));
      fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
      const recommendation = await screen.findByText(/建议补充章节：预期结果/);
      expect(recommendation.closest('[role="alert"]')?.className).toContain('ant-alert-warning');
      await waitFor(() => expect(host.onCreated).toHaveBeenCalledWith(created));
      expect(host.error).not.toHaveBeenCalled();
      expect(host.confirm).not.toHaveBeenCalled();
      expect(host.request).toHaveBeenCalledWith(
        '/pm/issues',
        expect.objectContaining({
          method: 'POST',
          body: expect.objectContaining({ taskContent: body }),
        }),
      );
      expect(onSavingChange.mock.calls).toEqual([[true], [false]]);
    },
  );

  it('keeps the title required for both the Save button and keyboard submission', async () => {
    const host = setup();
    const saveRegistry = new IssueSaveRegistry();
    render(<IssueFeedbackEditor {...host} saveRegistry={saveRegistry} />);
    await screen.findByRole('heading', { name: '问题反馈' });
    act(() => editor.onChange?.(bugMarkdown));
    fireEvent.change(screen.getByPlaceholderText('任务标题'), {
      target: { value: '   ' },
    });
    expect((screen.getByRole('button', { name: /保\s*存/ }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    await act(async () => saveRegistry.saveActive());
    expect(host.request).not.toHaveBeenCalled();
    expect(host.onCreated).not.toHaveBeenCalled();
  });

  it('restores a scoped draft, removes forbidden attributes and submits through the shared save registry', async () => {
    const host = setup({
      version: 2,
      templateId: 'bug',
      templateVersion: 2,
      issueDraft: {
        taskTitle: '  订单列表异常  ',
        taskContent: `${bugMarkdown}\n![截图](/apis/locode/file/download/preview/image-1)`,
        taskClass: 'F',
        taskPriority: 'A',
        taskOfficer: 'developer',
        labels: ['bug', 'private-label'],
        deadlineTime: '2026-10-08T10:00:00.000Z',
      },
    });
    const saveRegistry = new IssueSaveRegistry();
    render(<IssueFeedbackEditor {...host} saveRegistry={saveRegistry} />);
    await screen.findByDisplayValue(/订单列表异常/);
    await act(async () => saveRegistry.saveActive());
    await waitFor(() => expect(host.onCreated).toHaveBeenCalledWith(created));
    expect(host.request).toHaveBeenCalledTimes(1);
    expect(host.request).toHaveBeenCalledWith(
      '/pm/issues',
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({
          applicationId: 'app-a',
          topUnit: 'tenant-a',
          taskTitle: '订单列表异常',
          taskClass: 'B',
          taskPriority: 'A',
          taskOfficer: undefined,
          issueTemplateId: 'bug',
          issueLabels: 'bug',
          taskContent: expect.stringContaining('#locode-file/image-1'),
          deadlineTime: '2026-10-08T10:00:00.000Z',
        }),
      }),
    );
    expect(host.persistence.remove).toHaveBeenCalledWith('issues.drafts', host.draftKey);
    expect(host.drafts.has(host.draftKey)).toBe(false);
    expect(host.execute).not.toHaveBeenCalled();
    expect(host.success).toHaveBeenCalledWith('任务 #21 已创建');
  });

  it('keeps the submitted draft and modal open when creation fails', async () => {
    const host = setup();
    host.request.mockRejectedValue(new Error('没有反馈权限'));
    render(<IssueFeedbackEditor {...host} />);
    await screen.findByRole('heading', { name: '问题反馈' });
    fireEvent.change(screen.getByPlaceholderText('任务标题'), {
      target: { value: '订单列表异常' },
    });
    act(() => editor.onChange?.(bugMarkdown));
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() => expect(host.error).toHaveBeenCalledWith('没有反馈权限'));
    expect(host.onCreated).not.toHaveBeenCalled();
    expect(host.persistence.remove).not.toHaveBeenCalled();
    expect(host.drafts.get(host.draftKey)).toMatchObject({
      templateId: 'bug',
      issueDraft: { taskTitle: '订单列表异常', taskContent: bugMarkdown },
    });
  });

  it('retains a draft when unmounted and clears it only after confirming discard', async () => {
    const host = setup();
    const first = render(<IssueFeedbackEditor {...host} />);
    await screen.findByRole('heading', { name: '问题反馈' });
    fireEvent.change(screen.getByPlaceholderText('任务标题'), {
      target: { value: '未提交的反馈' },
    });
    await waitFor(() => expect(host.drafts.has(host.draftKey)).toBe(true));
    first.unmount();
    render(<IssueFeedbackEditor {...host} />);
    await screen.findByDisplayValue('未提交的反馈');
    host.confirm.mockResolvedValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: /放\s*弃/ }));
    await waitFor(() => expect(host.confirm).toHaveBeenCalled());
    expect(host.onCancel).not.toHaveBeenCalled();
    expect(host.drafts.has(host.draftKey)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /放\s*弃/ }));
    await waitFor(() => expect(host.onCancel).toHaveBeenCalledTimes(1));
    expect(host.drafts.has(host.draftKey)).toBe(false);
    expect(host.execute).not.toHaveBeenCalled();
  });

  it('still opens the form when draft storage cannot be read', async () => {
    const host = setup();
    host.persistence.getJSON.mockRejectedValue(new Error('storage unavailable'));
    render(<IssueFeedbackEditor {...host} />);
    await screen.findByRole('heading', { name: '问题反馈' });
    expect(host.error).toHaveBeenCalledWith('storage unavailable');
    expect(host.request).not.toHaveBeenCalled();
  });

  it('updates resource hints through the same mounted editor handler when the host context changes', async () => {
    const host = setup();
    const contextWithPage = (id: string, name: string): PluginContext => ({
      ...host.context,
      filesystem: {
        createFile: async () => '',
        readFile: async () => '',
        writeFile: async () => undefined,
        deleteFile: async () => undefined,
        queryFileOptions: (type) =>
          type === 'page' ? [{ rawValue: id, label: name, fileType: 'page' }] : [],
      },
    });
    const view = render(
      <IssueFeedbackEditor {...host} context={contextWithPage('page-1', '已有页面')} />,
    );
    await screen.findByRole('heading', { name: '问题反馈' });
    fireEvent.change(screen.getByPlaceholderText('任务标题'), {
      target: { value: '正在填写的反馈' },
    });
    const mountedHint = editor.hint!;
    expect(await mountedHint('已有')).toEqual([
      expect.objectContaining({ value: '[@页面 已有页面](#locode-resource/page/page-1)' }),
    ]);
    const body = editor.value;
    view.rerender(
      <IssueFeedbackEditor {...host} context={contextWithPage('page-2', '加载完成的新页面')} />,
    );
    expect(editor.hint).toBe(mountedHint);
    expect(await mountedHint('新页面')).toEqual([
      expect.objectContaining({ value: '[@页面 加载完成的新页面](#locode-resource/page/page-2)' }),
    ]);
    expect(await mountedHint('已有')).toEqual([]);
    expect(screen.getByDisplayValue('正在填写的反馈')).toBeTruthy();
    expect(editor.value).toBe(body);
    expect(host.request).not.toHaveBeenCalled();
  });

  it('keeps a newer session draft when an earlier submission completes after unmount', async () => {
    const host = setup();
    let finishSubmission: ((issue: IssueRecord) => void) | undefined;
    host.request.mockImplementation(
      () =>
        new Promise<IssueRecord>((resolve) => {
          finishSubmission = resolve;
        }),
    );
    const saveRegistry = new IssueSaveRegistry();
    const onSavingChange = vi.fn();
    const first = render(
      <IssueFeedbackEditor {...host} saveRegistry={saveRegistry} onSavingChange={onSavingChange} />,
    );
    await screen.findByRole('heading', { name: '问题反馈' });
    fireEvent.change(screen.getByPlaceholderText('任务标题'), {
      target: { value: '已提交的反馈' },
    });
    act(() => editor.onChange?.(bugMarkdown));
    let pendingSave: Promise<void> | undefined;
    act(() => {
      pendingSave = saveRegistry.saveActive();
    });
    await waitFor(() => expect(host.request).toHaveBeenCalledTimes(1));
    expect(onSavingChange).toHaveBeenLastCalledWith(true);
    first.unmount();
    await saveRegistry.saveActive();
    expect(host.request).toHaveBeenCalledTimes(1);

    render(<IssueFeedbackEditor {...host} />);
    await screen.findByDisplayValue('已提交的反馈');
    fireEvent.change(screen.getByPlaceholderText('任务标题'), {
      target: { value: '新弹窗的草稿' },
    });
    await waitFor(() =>
      expect(host.drafts.get(host.draftKey)).toMatchObject({
        issueDraft: { taskTitle: '新弹窗的草稿' },
      }),
    );
    await act(async () => {
      finishSubmission!(created);
      await pendingSave;
    });
    expect(host.drafts.get(host.draftKey)).toMatchObject({
      issueDraft: { taskTitle: '新弹窗的草稿' },
    });
    expect(host.persistence.remove).not.toHaveBeenCalled();
    expect(host.onCreated).not.toHaveBeenCalled();
    expect(host.success).not.toHaveBeenCalled();
    expect(onSavingChange.mock.calls).toEqual([[true], [false]]);
  });

  it.each([
    ['F', 'feature'],
    ['T', 'task'],
  ] as const)(
    'edits an owned %s issue through the feedback API and preserves its original %s template',
    async (taskClass, templateId) => {
      const host = setup();
      const content = serializeIssueTemplate(templateId, {});
      const existingIssue: IssueRecord = {
        ...created,
        taskClass,
        taskContent: content,
        issueLabels: `${templateId},approved-label`,
        lastUpdateTime: '2026-10-08T10:00:00.000Z',
      };
      const onUpdated = vi.fn();
      const saveRegistry = new IssueSaveRegistry();
      host.request.mockImplementation(async (path, options) => {
        if (path === '/pm/issues/feedback/feedback-1') {
          return options?.method === 'PUT'
            ? { ...existingIssue, taskTitle: '更新后的反馈标题' }
            : existingIssue;
        }
        throw new Error(`Unexpected developer API: ${path}`);
      });
      render(
        <IssueFeedbackEditor
          {...host}
          existingIssue={existingIssue}
          onUpdated={onUpdated}
          saveRegistry={saveRegistry}
        />,
      );
      await screen.findByDisplayValue(existingIssue.taskTitle);
      expect(editor.value).toBe(content);
      expect(screen.queryByRole('button', { name: '更换模板' })).toBeNull();
      expect(screen.getByText(templateId)).toBeTruthy();
      const controls = screen.getAllByRole('combobox') as HTMLInputElement[];
      expect(controls.slice(0, 4).map((control) => control.disabled)).toEqual([
        true,
        false,
        true,
        true,
      ]);
      fireEvent.change(screen.getByPlaceholderText('任务标题'), {
        target: { value: '更新后的反馈标题' },
      });
      act(() =>
        editor.onChange?.('<!-- locode-issue-template:bug@2 -->\n\n更新的正文，无需固定章节'),
      );
      await act(async () => saveRegistry.saveActive());
      await waitFor(() => expect(onUpdated).toHaveBeenCalled());
      expect(host.onCreated).not.toHaveBeenCalled();
      expect(host.request).toHaveBeenCalledTimes(2);
      expect(host.request).toHaveBeenLastCalledWith('/pm/issues/feedback/feedback-1', {
        method: 'PUT',
        query: { applicationId: 'app-a', topUnit: 'tenant-a' },
        body: {
          taskTitle: '更新后的反馈标题',
          taskContent: `<!-- locode-issue-template:${templateId}@1 -->\n\n更新的正文，无需固定章节`,
          taskPriority: 'C',
          deadlineTime: undefined,
        },
      });
      expect(host.error).not.toHaveBeenCalled();
      expect(host.confirm).not.toHaveBeenCalled();
      expect(host.execute).not.toHaveBeenCalled();
    },
  );

  it('isolates edit drafts from creation and other tasks, restores editable fields only and clears only the saved edit', async () => {
    const host = setup();
    const originalCreation = {
      version: 2,
      templateId: 'bug',
      templateVersion: 2,
      issueDraft: { taskTitle: '另一个新建草稿' },
    };
    host.drafts.set(host.draftKey, originalCreation);
    const editKey = `${host.draftKey}:edit:feedback-1`;
    const otherEditKey = `${host.draftKey}:edit:feedback-2`;
    host.drafts.set(otherEditKey, { taskTitle: '另一个修改草稿' });
    const existingIssue = {
      ...created,
      taskClass: 'F' as const,
      issueLabels: 'feature,approved-label',
      taskContent: serializeIssueTemplate('feature'),
    };
    host.drafts.set(editKey, {
      taskTitle: '未完成的修改',
      taskContent: existingIssue.taskContent,
      taskClass: 'B',
      issueTemplateId: 'bug',
      taskPriority: 'A',
      labels: ['bug', 'forbidden'],
      taskOfficer: 'another-user',
      moduleId: 'another-module',
    });
    host.request.mockResolvedValue(existingIssue);
    const onUpdated = vi.fn();
    render(<IssueFeedbackEditor {...host} existingIssue={existingIssue} onUpdated={onUpdated} />);
    await screen.findByDisplayValue('未完成的修改');
    expect(screen.getByText('feature')).toBeTruthy();
    expect(screen.queryByText('forbidden')).toBeNull();
    expect(screen.queryByText('another-user')).toBeNull();
    expect(editor.value).toContain('locode-issue-template:feature@1');
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() => expect(onUpdated).toHaveBeenCalled());
    expect(host.request).toHaveBeenCalledWith(
      '/pm/issues/feedback/feedback-1',
      expect.objectContaining({
        method: 'PUT',
        body: {
          taskTitle: '未完成的修改',
          taskContent: existingIssue.taskContent,
          taskPriority: 'A',
          deadlineTime: undefined,
        },
      }),
    );
    expect(host.persistence.remove).toHaveBeenCalledWith('issues.drafts', editKey);
    expect(host.drafts.has(editKey)).toBe(false);
    expect(host.drafts.get(host.draftKey)).toEqual(originalCreation);
    expect(host.drafts.get(otherEditKey)).toEqual({ taskTitle: '另一个修改草稿' });
  });

  it.each([
    { taskReporter: 'another-user' },
    { taskState: 'C' as const },
    { taskOfficer: 'developer' },
  ])('keeps noneditable feedback read-only and blocks keyboard saves: %j', async (changes) => {
    const host = setup();
    const saveRegistry = new IssueSaveRegistry();
    render(
      <IssueFeedbackEditor
        {...host}
        existingIssue={{ ...created, ...changes }}
        saveRegistry={saveRegistry}
      />,
    );
    await screen.findByDisplayValue(created.taskTitle);
    expect((screen.getByPlaceholderText('任务标题') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: /保\s*存/ }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(editor.readOnly).toBe(true);
    await act(async () => saveRegistry.saveActive());
    expect(host.request).not.toHaveBeenCalled();
    expect(host.onCreated).not.toHaveBeenCalled();
  });

  it('keeps an existing blank task body blank and does not inject a Bug template', async () => {
    const host = setup();
    host.request.mockResolvedValue(created);
    render(
      <IssueFeedbackEditor
        {...host}
        existingIssue={{ ...created, taskClass: 'T', taskContent: '' }}
      />,
    );
    await screen.findByDisplayValue(created.taskTitle);
    expect(editor.value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() => expect(host.success).toHaveBeenCalled());
    expect(host.request).toHaveBeenCalledWith(
      '/pm/issues/feedback/feedback-1',
      expect.objectContaining({ body: expect.objectContaining({ taskContent: '' }) }),
    );
  });

  it('keeps the edit draft and editor open when the task becomes assigned before saving', async () => {
    const host = setup();
    const onUpdated = vi.fn();
    const existingIssue = { ...created, taskContent: bugMarkdown };
    host.request.mockRejectedValue(new Error('问题已分配，不能修改'));
    render(<IssueFeedbackEditor {...host} existingIssue={existingIssue} onUpdated={onUpdated} />);
    await screen.findByDisplayValue(created.taskTitle);
    fireEvent.change(screen.getByPlaceholderText('任务标题'), {
      target: { value: '已填写的修改内容' },
    });
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() => expect(host.error).toHaveBeenCalledWith('问题已分配，不能修改'));
    expect(onUpdated).not.toHaveBeenCalled();
    expect(host.onCancel).not.toHaveBeenCalled();
    expect(host.persistence.remove).not.toHaveBeenCalled();
    expect(host.drafts.get(`${host.draftKey}:edit:feedback-1`)).toMatchObject({
      taskTitle: '已填写的修改内容',
      taskContent: bugMarkdown,
    });
    expect((screen.getByRole('button', { name: /保\s*存/ }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it('keeps a newer edit draft and suppresses callbacks when an old editor saves after unmount', async () => {
    const host = setup();
    const existingIssue = { ...created, taskContent: bugMarkdown };
    const editKey = `${host.draftKey}:edit:feedback-1`;
    const onUpdated = vi.fn();
    const saveRegistry = new IssueSaveRegistry();
    let finishSubmission: ((issue: IssueRecord) => void) | undefined;
    host.request.mockImplementation(
      () =>
        new Promise<IssueRecord>((resolve) => {
          finishSubmission = resolve;
        }),
    );
    const first = render(
      <IssueFeedbackEditor
        {...host}
        existingIssue={existingIssue}
        onUpdated={onUpdated}
        saveRegistry={saveRegistry}
      />,
    );
    await screen.findByDisplayValue(created.taskTitle);
    fireEvent.change(screen.getByPlaceholderText('任务标题'), {
      target: { value: '提交中的修改' },
    });
    let pendingSave: Promise<void> | undefined;
    act(() => {
      pendingSave = saveRegistry.saveActive();
    });
    await waitFor(() => expect(host.request).toHaveBeenCalledTimes(1));
    first.unmount();
    render(<IssueFeedbackEditor {...host} existingIssue={existingIssue} onUpdated={onUpdated} />);
    await screen.findByDisplayValue('提交中的修改');
    fireEvent.change(screen.getByPlaceholderText('任务标题'), {
      target: { value: '新会话中的修改' },
    });
    await waitFor(() =>
      expect(host.drafts.get(editKey)).toMatchObject({ taskTitle: '新会话中的修改' }),
    );
    await act(async () => {
      finishSubmission!(existingIssue);
      await pendingSave;
    });
    expect(host.drafts.get(editKey)).toMatchObject({ taskTitle: '新会话中的修改' });
    expect(host.persistence.remove).not.toHaveBeenCalled();
    expect(onUpdated).not.toHaveBeenCalled();
    expect(host.success).not.toHaveBeenCalled();
  });

  it('provides a lightweight comment editor with canonical images and dedicated authenticated uploads', async () => {
    const host = setup();
    const onChange = vi.fn();
    const view = render(
      <IssueFeedbackCommentEditor
        context={host.context}
        value="![补充截图](#locode-file/image-1)"
        onChange={onChange}
        upload={{ uploadHandler: host.upload.uploadHandler }}
        theme="dark"
      />,
    );
    expect(editor.value).toContain('/apis/locode/file/download/preview/image-1');
    expect(editor.upload).toMatchObject({
      folderPath: 'attachments/feedback',
      uploadHandler: host.upload.uploadHandler,
      maxFileSize: 10 * 1024 * 1024,
      allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
    });
    expect(editor.upload?.commandExecutor).toBeUndefined();
    expect(editor.theme).toBe('dark');
    act(() => editor.onChange?.('![补充截图](/apis/locode/file/download/preview/image-1)'));
    expect(onChange).toHaveBeenCalledWith('![补充截图](#locode-file/image-1)');
    view.rerender(
      <IssueFeedbackCommentEditor
        context={host.context}
        value="评论"
        onChange={onChange}
        disabled
      />,
    );
    expect(editor.readOnly).toBe(true);
    expect(host.request).not.toHaveBeenCalled();
    expect(host.execute).not.toHaveBeenCalled();
  });
});
