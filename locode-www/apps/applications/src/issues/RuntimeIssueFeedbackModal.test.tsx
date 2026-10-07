import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { changeLanguage } from '@shenbi/i18n';
import { ApplicationRuntimeLayout } from '../runtime/application_pages/ApplicationRuntimeLayout';
import { APPLICATION_LAYOUT_SETTINGS_STORAGE_KEY } from '../runtime/application_pages/application-layout-settings';

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  upload: vi.fn(),
  uploadOptions: undefined as { uploadHandler?: (files: File[]) => Promise<unknown> } | undefined,
  editorTheme: undefined as string | undefined,
}));

vi.mock('../../../locode-shell/src/locode/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../../locode-shell/src/locode/client')>();
  return {
    ...original,
    LocodeApiClient: class {
      request = mocks.request;
    },
  };
});

vi.mock('../runtime/application_pages/application-menu', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../runtime/application_pages/application-menu')>()),
  loadApplicationMenuModules: vi.fn(async () => []),
}));

vi.mock('../runtime/file-upload-api', () => ({
  uploadLocodeFile: mocks.upload,
  buildFilePreviewUrl: (fileId: string) => `/apis/locode/file/download/preview/${fileId}`,
}));

vi.mock('../../../../packages/vditor-tools/src/index.ts', () => ({
  getVditorPreviewUrl: (file: { fileId?: string }) =>
    `/apis/locode/file/download/preview/${file.fileId}`,
  VditorContent: (props: {
    value: string;
    onChange: (value: string) => void;
    upload: typeof mocks.uploadOptions;
    theme?: string;
  }) => {
    mocks.uploadOptions = props.upload;
    mocks.editorTheme = props.theme;
    return (
      <textarea
        aria-label="Feedback markdown"
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      />
    );
  },
}));

const validBody =
  '## 问题描述\n按钮无法使用\n\n## 复现步骤\n1. 点击保存\n\n## 预期结果\n保存成功\n\n## 实际结果\n提示失败';

function mountRuntime(applicationId = 'app-a', userCode = 'member-a') {
  return render(
    <MemoryRouter>
      <ApplicationRuntimeLayout
        applicationId={applicationId}
        applicationName="测试应用"
        topUnit="tenant-a"
        user={{ displayName: '普通应用用户', loginName: 'member', userCode, raw: {} }}
        onLogout={vi.fn(async () => undefined)}
      >
        <div>此应用暂无页面</div>
      </ApplicationRuntimeLayout>
    </MemoryRouter>,
  );
}

async function openFeedback() {
  fireEvent.click(screen.getByText('普通应用用户'));
  fireEvent.click(await screen.findByText('问题反馈'));
  await screen.findByPlaceholderText('任务标题', {}, { timeout: 10000 });
  await screen.findByLabelText('Feedback markdown', {}, { timeout: 10000 });
}

describe('runtime problem feedback', () => {
  beforeEach(async () => {
    // rc-util deliberately repeats "test-id" in test mode; use real unique IDs for modal a11y.
    vi.stubEnv('NODE_ENV', 'development');
    await changeLanguage('zh-CN');
    localStorage.clear();
    mocks.request.mockReset();
    mocks.upload.mockReset();
    mocks.request.mockImplementation(async (path: string) => {
      if (path === '/pm/issues') return { taskId: 'issue-1', issueNo: 23 };
      if (path === '/pm/issues/attachment-folder')
        return {
          applicationId: 'app-a',
          topUnit: 'tenant-a',
          libraryId: 'lib-a',
          folderPath: 'attachments/feedback',
          folderId: 'feedback-folder-a',
        };
      throw new Error(`Unexpected runtime request: ${path}`);
    });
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
    const computedStyle = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => computedStyle(element));
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('opens the fixed bug form even with no page and validates required sections', async () => {
    mountRuntime();
    await openFeedback();
    expect(await screen.findByRole('dialog', { name: '问题反馈' })).toBeInTheDocument();
    expect(mocks.editorTheme).toBe('classic');
    expect(screen.queryByRole('button', { name: '更换模板' })).not.toBeInTheDocument();
    expect((screen.getByLabelText('Feedback markdown') as HTMLTextAreaElement).value).toContain(
      '## 问题描述',
    );
    fireEvent.change(screen.getByPlaceholderText('任务标题'), {
      target: { value: '反馈标题' },
    });
    fireEvent.click(screen.getByRole('button', { name: /保存/ }));
    await screen.findByText(/请完善必填章节/);
    expect(mocks.request).not.toHaveBeenCalled();
  });

  it('posts the current app and tenant as a bug and closes without reading IDE APIs', async () => {
    mountRuntime();
    await openFeedback();
    fireEvent.change(screen.getByPlaceholderText('任务标题'), {
      target: { value: '反馈标题' },
    });
    fireEvent.change(screen.getByLabelText('Feedback markdown'), { target: { value: validBody } });
    const event = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(mocks.request).toHaveBeenCalledExactlyOnceWith('/pm/issues', {
      method: 'POST',
      body: expect.objectContaining({
        applicationId: 'app-a',
        topUnit: 'tenant-a',
        taskTitle: '反馈标题',
        taskContent: validBody,
        taskClass: 'B',
        issueTemplateId: 'bug',
        issueLabels: 'bug',
        taskOfficer: undefined,
      }),
    });
    expect(
      Object.keys(localStorage).filter((key) => key.startsWith('locode:runtime-feedback:')),
    ).toHaveLength(0);
    const closedEvent = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, cancelable: true });
    window.dispatchEvent(closedEvent);
    expect(closedEvent.defaultPrevented).toBe(false);
  });

  it('preserves X-closed drafts for the same user and application only', async () => {
    const first = mountRuntime();
    await openFeedback();
    fireEvent.change(screen.getByPlaceholderText('任务标题'), {
      target: { value: '未提交反馈' },
    });
    await waitFor(() => expect(localStorage.length).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    first.unmount();
    const differentUser = mountRuntime('app-a', 'member-b');
    await openFeedback();
    expect(screen.getByPlaceholderText('任务标题')).toHaveValue('');
    differentUser.unmount();
    const differentApp = mountRuntime('app-b');
    await openFeedback();
    expect(screen.getByPlaceholderText('任务标题')).toHaveValue('');
    differentApp.unmount();
    mountRuntime();
    await openFeedback();
    expect(screen.getByPlaceholderText('任务标题')).toHaveValue('未提交反馈');
    expect(mocks.request).not.toHaveBeenCalled();
  });

  it('uses the application dark theme for the feedback editor', async () => {
    localStorage.setItem(
      APPLICATION_LAYOUT_SETTINGS_STORAGE_KEY,
      JSON.stringify({ pageStyle: 'dark' }),
    );
    mountRuntime();
    await openFeedback();
    expect(mocks.editorTheme).toBe('dark');
  });

  it('keeps the modal open while submission is pending and closes after success', async () => {
    let complete!: (value: unknown) => void;
    mocks.request.mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    mountRuntime();
    await openFeedback();
    fireEvent.change(screen.getByPlaceholderText('任务标题'), { target: { value: '等待提交' } });
    fireEvent.change(screen.getByLabelText('Feedback markdown'), { target: { value: validBody } });
    fireEvent.click(screen.getByRole('button', { name: /保存/ }));
    await waitFor(() => expect(mocks.request).toHaveBeenCalledOnce());
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /放\s*弃/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape', keyCode: 27 });
    expect(screen.getByPlaceholderText('任务标题')).toBeInTheDocument();
    await act(async () => complete({ taskId: 'issue-1', issueNo: 23 }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('uses the runtime upload port with current app and tenant for pasted screenshots', async () => {
    mountRuntime();
    await openFeedback();
    mocks.upload.mockResolvedValue({ fileId: 'image-1', fileName: 'screen.png' });
    const file = new File(['screenshot'], 'screen.png', { type: 'image/png' });
    const result = await mocks.uploadOptions!.uploadHandler!([file]);
    expect(mocks.request).toHaveBeenCalledExactlyOnceWith('/pm/issues/attachment-folder', {
      method: 'POST',
      query: { applicationId: 'app-a', topUnit: 'tenant-a' },
    });
    expect(mocks.upload).toHaveBeenCalledExactlyOnceWith(file, {
      applicationId: 'app-a',
      topUnit: 'tenant-a',
      libraryId: 'lib-a',
      folderPath: 'attachments/feedback',
      uploadMode: 'whole',
    });
    expect(result).toEqual({
      files: [
        expect.objectContaining({
          fileId: 'image-1',
          previewUrl: '/apis/locode/file/download/preview/image-1',
        }),
      ],
    });
  });

  it('rejects an attachment destination from a different application', async () => {
    mountRuntime();
    await openFeedback();
    mocks.request.mockResolvedValue({
      applicationId: 'app-b',
      topUnit: 'tenant-a',
      libraryId: 'lib-b',
      folderPath: 'attachments/feedback',
    });
    await expect(
      mocks.uploadOptions!.uploadHandler!([
        new File(['image'], 'screen.png', { type: 'image/png' }),
      ]),
    ).rejects.toThrow('反馈附件目录与当前应用不一致');
    expect(mocks.upload).not.toHaveBeenCalled();
  });
});
