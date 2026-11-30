import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { changeLanguage } from '@shenbi/i18n';
import { ApplicationRuntimeLayout } from '../runtime/application_pages/ApplicationRuntimeLayout';
import { applicationLayoutSettingsKey } from '../runtime/application_pages/application-layout-settings';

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
  VditorPreview: (props: { value: string; theme?: string }) => (
    <div data-testid="Feedback preview" data-theme={props.theme}>
      {props.value}
    </div>
  ),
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

async function openFeedbackList() {
  fireEvent.click(screen.getByText('普通应用用户'));
  fireEvent.click(await screen.findByText('问题反馈'));
  await screen.findByRole('button', { name: '反馈问题' }, { timeout: 10000 });
}

async function openFeedback() {
  await openFeedbackList();
  fireEvent.click(screen.getByRole('button', { name: '反馈问题' }));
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
      if (path === '/pm/issues/feedback') return { objList: [], pageDesc: { totalRows: 0 } };
      if (path === '/pm/issues') return { taskId: 'issue-1', issueNo: 23 };
      if (path === '/pm/issues/attachment-folder')
        return {
          applicationId: 'app-a',
          topUnit: 'tenant-a',
          libraryId: 'app-a',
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

  it('posts a bug for the current app and tenant then refreshes the list without reading IDE APIs', async () => {
    mountRuntime();
    await openFeedback();
    fireEvent.change(screen.getByPlaceholderText('任务标题'), {
      target: { value: '反馈标题' },
    });
    fireEvent.change(screen.getByLabelText('Feedback markdown'), { target: { value: validBody } });
    const event = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    await screen.findByRole('button', { name: '反馈问题' });
    expect(mocks.request).toHaveBeenCalledWith('/pm/issues', {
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
      mocks.request.mock.calls.filter(([path]) => path === '/pm/issues/feedback'),
    ).toHaveLength(2);
    expect(mocks.request.mock.calls.map(([path]) => path)).toEqual([
      '/pm/issues/feedback',
      '/pm/issues',
      '/pm/issues/feedback',
    ]);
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
    expect(mocks.request.mock.calls.every(([path]) => path === '/pm/issues/feedback')).toBe(true);
  });

  it('uses the application dark theme for the feedback editor', async () => {
    localStorage.setItem(
      applicationLayoutSettingsKey('tenant-a', 'member-a', 'app-a'),
      JSON.stringify({ pageStyle: 'dark' }),
    );
    mountRuntime();
    await openFeedback();
    expect(mocks.editorTheme).toBe('dark');
  });

  it('uses the runtime upload port with current app and tenant for pasted screenshots', async () => {
    mountRuntime();
    await openFeedback();
    mocks.upload.mockResolvedValue({ fileId: 'image-1', fileName: 'screen.png' });
    const file = new File(['screenshot'], 'screen.png', { type: 'image/png' });
    const result = await mocks.uploadOptions!.uploadHandler!([file]);
    expect(mocks.request).toHaveBeenCalledWith('/pm/issues/attachment-folder', {
      method: 'POST',
      query: { applicationId: 'app-a', topUnit: 'tenant-a' },
    });
    expect(mocks.upload).toHaveBeenCalledExactlyOnceWith(file, {
      applicationId: 'app-a',
      topUnit: 'tenant-a',
      libraryId: 'app-a',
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
