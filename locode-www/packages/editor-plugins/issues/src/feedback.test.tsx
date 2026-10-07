// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import type { LocodeVditorUploadOptions } from '@shenbi/vditor-tools';
import { IssueFeedbackEditor, IssueSaveRegistry } from './feedback';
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
}));
vi.mock('@shenbi/vditor-tools', () => ({
  VditorContent: (props: {
    value?: string;
    onChange?: (value: string) => void;
    upload?: LocodeVditorUploadOptions;
    theme?: 'classic' | 'dark';
    options?: { hint?: { extend?: { hint?: typeof editor.hint }[] } };
  }) => {
    editor.value = props.value ?? '';
    editor.onChange = props.onChange;
    editor.upload = props.upload;
    editor.theme = props.theme;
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

  it('validates the same required template sections before submitting', async () => {
    const host = setup();
    const onSavingChange = vi.fn();
    render(<IssueFeedbackEditor {...host} onSavingChange={onSavingChange} />);
    await screen.findByRole('heading', { name: '问题反馈' });
    fireEvent.change(screen.getByPlaceholderText('任务标题'), {
      target: { value: '订单列表异常' },
    });
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    await screen.findByText(/请完善必填章节/);
    expect(host.error).toHaveBeenCalledWith(expect.stringContaining('问题描述'));
    expect(host.request).not.toHaveBeenCalled();
    expect(onSavingChange).not.toHaveBeenCalled();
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
});
