import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FileUpload } from './FileUpload';
import { FileUploadRuntimeContext } from './file-upload-context';
import { RuntimeAccessBoundary } from './access-feedback/RuntimeAccessBoundary';
import { accessFeedbackText } from './access-feedback/access-feedback-text';
import { message } from 'antd';
import {
  buildFileDownloadUrl,
  buildFilePreviewUrl,
  deleteFileInfo,
  fetchFileContent,
  fetchFileInfo,
  uploadLocodeFile,
} from './file-upload-api';

vi.mock('./file-upload-api', () => ({
  buildFilePreviewUrl: vi.fn(
    (fileId: string, apiPrefix = '/apis') =>
      `${apiPrefix}/file/download/preview/${encodeURIComponent(fileId)}`,
  ),
  buildFileDownloadUrl: vi.fn(
    (fileId: string, apiPrefix = '/apis') =>
      `${apiPrefix}/file/download/file/${encodeURIComponent(fileId)}`,
  ),
  deleteFileInfo: vi.fn().mockResolvedValue(undefined),
  fetchFileContent: vi
    .fn()
    .mockImplementation(() => Promise.resolve({ blob: new Blob(['file content']) })),
  fetchFileInfo: vi.fn().mockResolvedValue({
    fileId: 'file-1',
    fileName: 'avatar.png',
    fileSize: 128,
  }),
  uploadLocodeFile: vi.fn(),
}));

describe('FileUpload', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const NativeURL = URL;
    vi.stubGlobal(
      'URL',
      class extends NativeURL {
        static createObjectURL = vi.fn(() => 'blob:guarded-file');
        static revokeObjectURL = vi.fn();
      },
    );
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('echoes an existing file id as an AntD upload file item', async () => {
    render(
      <FileUploadRuntimeContext.Provider
        value={{ apiPrefix: '/apis', applicationId: 'app-1', topUnit: 'unit-1' }}
      >
        <FileUpload value="file-1" />
      </FileUploadRuntimeContext.Provider>,
    );

    await waitFor(() => {
      expect(screen.getByText('avatar.png')).toBeInTheDocument();
    });
  });

  it('opens the preview url when clicking a text list item name', async () => {
    const opened = { opener: {}, location: { href: 'about:blank' }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockImplementation(() => opened as unknown as Window);

    render(
      <FileUploadRuntimeContext.Provider
        value={{ apiPrefix: '/apis', applicationId: 'app-1', topUnit: 'unit-1' }}
      >
        <FileUpload value="file-1" />
      </FileUploadRuntimeContext.Provider>,
    );

    const fileName = await screen.findByText('avatar.png');
    fireEvent.click(fileName);

    await waitFor(() => {
      expect(open).toHaveBeenCalledWith('about:blank', '_blank');
      expect(opened.opener).toBeNull();
      expect(opened.location.href).toBe('blob:guarded-file');
      expect(fetchFileContent).toHaveBeenCalledWith(
        'file-1',
        'preview',
        expect.objectContaining({ fetcher: expect.any(Function) }),
      );
    });
  });

  it('opens the original download url from the download action', async () => {
    let downloadName = '';
    let downloadUrl = '';
    vi.mocked(fetchFileContent).mockResolvedValueOnce({
      blob: new Blob(['bytes']),
      fileName: '服务器材料.pdf',
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloadName = this.download;
      downloadUrl = this.href;
    });

    render(
      <FileUploadRuntimeContext.Provider
        value={{ apiPrefix: '/apis', applicationId: 'app-1', topUnit: 'unit-1' }}
      >
        <FileUpload value="file-1" />
      </FileUploadRuntimeContext.Provider>,
    );

    const downloadButton = await screen.findByTitle('Download file');
    fireEvent.click(downloadButton);

    await waitFor(() => expect(downloadName).toBe('服务器材料.pdf'));
    expect(downloadUrl).toBe('blob:guarded-file');
  });

  it('keeps the upload list hidden when showUploadList is false', async () => {
    render(
      <FileUploadRuntimeContext.Provider
        value={{ apiPrefix: '/apis', applicationId: 'app-1', topUnit: 'unit-1' }}
      >
        <FileUpload showUploadList={false} value="file-1" />
      </FileUploadRuntimeContext.Provider>,
    );

    await waitFor(() => {
      expect(screen.queryByTitle('Download file')).not.toBeInTheDocument();
      expect(screen.queryByText('avatar.png')).not.toBeInTheDocument();
    });
  });

  it('respects explicit showDownloadIcon=false in showUploadList config', async () => {
    render(
      <FileUploadRuntimeContext.Provider
        value={{ apiPrefix: '/apis', applicationId: 'app-1', topUnit: 'unit-1' }}
      >
        <FileUpload showUploadList={{ showDownloadIcon: false }} value="file-1" />
      </FileUploadRuntimeContext.Provider>,
    );

    await waitFor(() => {
      expect(screen.getByText('avatar.png')).toBeInTheDocument();
      expect(screen.queryByTitle('Download file')).not.toBeInTheDocument();
    });
  });

  it('calls custom onDownload before opening the source file', async () => {
    const onDownload = vi.fn();

    render(
      <FileUploadRuntimeContext.Provider
        value={{ apiPrefix: '/apis', applicationId: 'app-1', topUnit: 'unit-1' }}
      >
        <FileUpload onDownload={onDownload} value="file-1" />
      </FileUploadRuntimeContext.Provider>,
    );

    const downloadButton = await screen.findByTitle('Download file');
    fireEvent.click(downloadButton);

    await waitFor(() => {
      expect(onDownload).toHaveBeenCalledWith(expect.objectContaining({ uid: 'file-1' }));
      expect(fetchFileContent).toHaveBeenCalledWith('file-1', 'download', expect.anything());
    });
  });

  it('echoes only controlled value IDs and safe names without native metadata or URLs', async () => {
    const { container, rerender } = render(
      <FileUpload
        fileAccessMode="controlled"
        value={['file-1', 'file-2']}
        fileInfos={[
          {
            fileId: 'file-1',
            fileName: '申请材料.pdf',
            url: '/native-leak',
            thumbUrl: '/thumbnail-leak',
          } as never,
          { fileId: 'other', fileName: '其他办件.pdf' },
        ]}
        listType="picture"
      />,
    );
    await screen.findByText('申请材料.pdf');
    expect(screen.getByText('file-2')).toBeInTheDocument();
    expect(screen.queryByText('其他办件.pdf')).not.toBeInTheDocument();
    expect(container.querySelector('a[href]')).toBeNull();
    expect(container.querySelector('img[src]')).toBeNull();
    expect(fetchFileInfo).not.toHaveBeenCalled();
    expect(buildFileDownloadUrl).not.toHaveBeenCalled();
    expect(buildFilePreviewUrl).not.toHaveBeenCalled();
    rerender(
      <FileUpload
        fileAccessMode="controlled"
        value="file-2"
        fileInfos={[{ fileId: 'file-2', fileName: '更新标签.pdf' }]}
      />,
    );
    await screen.findByText('更新标签.pdf');
    expect(screen.queryByText('申请材料.pdf')).not.toBeInTheDocument();
  });

  it('delegates controlled preview and download to page callbacks only', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const onPreview = vi.fn();
    const onDownload = vi.fn();
    render(
      <FileUpload
        fileAccessMode="controlled"
        value="file-1"
        fileInfos={[{ fileId: 'file-1', fileName: '材料.pdf' }]}
        onPreview={onPreview}
        onDownload={onDownload}
      />,
    );
    fireEvent.click(await screen.findByText('材料.pdf'));
    fireEvent.click(screen.getByTitle('Download file'));
    await waitFor(() => expect(onPreview).toHaveBeenCalledOnce());
    expect(onDownload).toHaveBeenCalledOnce();
    expect(onDownload).toHaveBeenCalledWith({
      uid: 'file-1',
      name: '材料.pdf',
      status: 'done',
      response: { fileId: 'file-1', fileName: '材料.pdf' },
    });
    expect(open).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(buildFileDownloadUrl).not.toHaveBeenCalled();
    expect(buildFilePreviewUrl).not.toHaveBeenCalled();
  });

  it('does nothing on controlled access without page callbacks', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    render(<FileUpload fileAccessMode="controlled" value="file-1" listType="picture-card" />);
    fireEvent.click(await screen.findByText('file-1'));
    fireEvent.click(screen.getByTitle('Download file'));
    expect(open).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchFileInfo).not.toHaveBeenCalled();
  });

  it('controlled removal only changes IDs even if deleteOnRemove is supplied', async () => {
    const onChange = vi.fn();
    render(
      <FileUpload
        fileAccessMode="controlled"
        value={['file-1', 'file-2']}
        onChange={onChange}
        deleteOnRemove
      />,
    );
    await screen.findByText('file-1');
    fireEvent.click(screen.getAllByTitle('Remove file')[0]!);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(['file-2']));
    expect(deleteFileInfo).not.toHaveBeenCalled();
  });

  it('honors a controlled remove veto without changing value or storage', async () => {
    const onChange = vi.fn();
    const onRemove = vi.fn().mockResolvedValue(false);
    render(
      <FileUpload
        fileAccessMode="controlled"
        value="file-1"
        onChange={onChange}
        onRemove={onRemove}
        deleteOnRemove
      />,
    );
    fireEvent.click(await screen.findByTitle('Remove file'));
    await waitFor(() => expect(onRemove).toHaveBeenCalledOnce());
    expect(onChange).not.toHaveBeenCalled();
    expect(deleteFileInfo).not.toHaveBeenCalled();
    expect(screen.getByText('file-1')).toBeInTheDocument();
  });

  it('keeps native deleteOnRemove behavior', async () => {
    const onChange = vi.fn();
    render(<FileUpload value="file-1" onChange={onChange} deleteOnRemove />);
    fireEvent.click(await screen.findByTitle('Remove file'));
    await waitFor(() =>
      expect(deleteFileInfo).toHaveBeenCalledWith('file-1', {
        apiPrefix: '/apis/locode',
        fetcher: expect.any(Function),
      }),
    );
    expect(onChange).toHaveBeenCalledWith('');
  });

  it('caches controlled upload names through value echo and never creates native links', async () => {
    vi.mocked(uploadLocodeFile).mockResolvedValueOnce({
      fileId: 'uploaded-1',
      fileName: '上传文件.pdf',
    });
    const onChange = vi.fn();
    const { container, rerender } = render(
      <FileUpload
        fileAccessMode="controlled"
        onChange={onChange}
        applicationId="app-1"
        libraryId="lib-1"
      />,
    );
    fireEvent.change(container.querySelector('input[type="file"]')!, {
      target: { files: [new File(['content'], '上传文件.pdf', { type: 'application/pdf' })] },
    });
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('uploaded-1'));
    await screen.findByText('上传文件.pdf');
    rerender(
      <FileUpload
        fileAccessMode="controlled"
        onChange={onChange}
        applicationId="app-1"
        libraryId="lib-1"
        value="uploaded-1"
      />,
    );
    await screen.findByText('上传文件.pdf');
    expect(fetchFileInfo).not.toHaveBeenCalled();
    expect(buildFileDownloadUrl).not.toHaveBeenCalled();
    expect(buildFilePreviewUrl).not.toHaveBeenCalled();
    expect(container.querySelector('a[href]')).toBeNull();
    rerender(
      <FileUpload
        fileAccessMode="controlled"
        applicationId="app-1"
        libraryId="lib-2"
        value="uploaded-1"
      />,
    );
    await screen.findByText('uploaded-1');
    expect(screen.queryByText('上传文件.pdf')).not.toBeInTheDocument();
  });

  it.each([
    ['app-1', 'owner'],
    ['different-app', undefined],
  ])('binds upload tenant to its application for %s', async (applicationId, expectedTopUnit) => {
    vi.mocked(uploadLocodeFile).mockResolvedValue({ fileId: 'file-1' });
    const { container } = render(
      <FileUploadRuntimeContext.Provider value={{ applicationId: 'app-1', topUnit: 'owner' }}>
        <FileUpload applicationId={applicationId} topUnit="system" />
      </FileUploadRuntimeContext.Provider>,
    );
    fireEvent.change(container.querySelector('input[type="file"]')!, {
      target: { files: [new File(['content'], 'test.txt')] },
    });
    await waitFor(() =>
      expect(uploadLocodeFile).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ applicationId, topUnit: expectedTopUnit }),
      ),
    );
  });

  it('preserves multiple controlled upload values as ID arrays', async () => {
    vi.mocked(uploadLocodeFile).mockResolvedValueOnce({ fileId: 'new-id', fileName: '新材料.pdf' });
    const onChange = vi.fn();
    const { container } = render(
      <FileUpload
        fileAccessMode="controlled"
        value={['existing-id']}
        multiple
        onChange={onChange}
      />,
    );
    await screen.findByText('existing-id');
    fireEvent.change(container.querySelector('input[type="file"]')!, {
      target: { files: [new File(['new'], '新材料.pdf')] },
    });
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(['existing-id', 'new-id']));
    expect(fetchFileInfo).not.toHaveBeenCalled();
  });

  it('cancels a pending native echo when access switches to controlled', async () => {
    let resolveInfo!: (value: { fileId: string; fileName: string }) => void;
    vi.mocked(fetchFileInfo).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveInfo = resolve;
        }),
    );
    const { container, rerender } = render(<FileUpload value="file-1" />);
    await waitFor(() => expect(fetchFileInfo).toHaveBeenCalledOnce());
    rerender(
      <FileUpload
        value="file-1"
        fileAccessMode="controlled"
        fileInfos={[{ fileId: 'file-1', fileName: '受控材料.pdf' }]}
      />,
    );
    resolveInfo({ fileId: 'file-1', fileName: '旧原生结果.pdf' });
    await screen.findByText('受控材料.pdf');
    expect(screen.queryByText('旧原生结果.pdf')).not.toBeInTheDocument();
    expect(container.querySelector('a[href]')).toBeNull();
    expect(buildFileDownloadUrl).not.toHaveBeenCalled();
    expect(buildFilePreviewUrl).not.toHaveBeenCalled();
  });

  it.each(['upload', 'download', 'delete'] as const)(
    'keeps inputs and files when %s is denied, with one public operation toast',
    async (operation) => {
      const rawMessage = 'No auth: private backend role detail';
      const failure = Object.assign(new Error(rawMessage), { status: 403 });
      const toast = vi.spyOn(message, 'error').mockImplementation(() => undefined as never);
      const warning = vi.spyOn(message, 'warning').mockImplementation(() => undefined as never);
      if (operation === 'upload') vi.mocked(uploadLocodeFile).mockRejectedValueOnce(failure);
      if (operation === 'download') vi.mocked(fetchFileContent).mockRejectedValueOnce(failure);
      if (operation === 'delete') vi.mocked(deleteFileInfo).mockRejectedValueOnce(failure);
      const onChange = vi.fn();
      const { container } = render(
        <RuntimeAccessBoundary fetcher={vi.fn()} pageName="材料登记">
          {() => (
            <div>
              <input aria-label="未提交说明" defaultValue="保留未提交输入" />
              <FileUpload
                value="file-1"
                multiple={operation === 'upload'}
                onChange={onChange}
                deleteOnRemove
              />
            </div>
          )}
        </RuntimeAccessBoundary>,
      );
      fireEvent.change(screen.getByLabelText('未提交说明'), {
        target: { value: '用户刚写的未提交说明' },
      });
      if (operation === 'upload') {
        fireEvent.change(container.querySelector('input[type="file"]')!, {
          target: { files: [new File(['content'], '材料.pdf')] },
        });
      } else {
        fireEvent.click(
          await screen.findByTitle(operation === 'download' ? 'Download file' : 'Remove file'),
        );
      }
      await waitFor(() => expect(warning).toHaveBeenCalledTimes(1));
      expect(warning).toHaveBeenCalledWith({
        key: 'runtime-access-operation',
        content: accessFeedbackText('operationForbidden'),
      });
      expect(screen.queryByTestId('runtime-access-feedback')).not.toBeInTheDocument();
      expect(screen.getByLabelText('未提交说明')).toHaveValue('用户刚写的未提交说明');
      expect(await screen.findByText('avatar.png')).toBeInTheDocument();
      expect(screen.queryByText(rawMessage)).not.toBeInTheDocument();
      expect(toast).not.toHaveBeenCalled();
      expect(onChange).not.toHaveBeenCalled();
    },
  );

  it('closes the reserved preview window on a denied request without a raw toast', async () => {
    const opened = { opener: {}, location: { href: 'about:blank' }, close: vi.fn() };
    vi.spyOn(window, 'open').mockImplementation(() => opened as unknown as Window);
    const toast = vi.spyOn(message, 'error').mockImplementation(() => undefined as never);
    const warning = vi.spyOn(message, 'warning').mockImplementation(() => undefined as never);
    vi.mocked(fetchFileContent).mockRejectedValueOnce(
      Object.assign(new Error('No auth: internal'), { status: 403 }),
    );
    render(
      <RuntimeAccessBoundary fetcher={vi.fn()}>
        {() => <FileUpload value="file-1" />}
      </RuntimeAccessBoundary>,
    );
    fireEvent.click(await screen.findByText('avatar.png'));
    await waitFor(() => expect(warning).toHaveBeenCalledOnce());
    expect(screen.queryByTestId('runtime-access-feedback')).not.toBeInTheDocument();
    expect(screen.getByText('avatar.png')).toBeInTheDocument();
    expect(opened.close).toHaveBeenCalledOnce();
    expect(opened.location.href).toBe('about:blank');
    expect(toast).not.toHaveBeenCalled();
  });

  it.each(['upload', 'delete'] as const)(
    'keeps ordinary %s failure feedback and storage value',
    async (operation) => {
      const failure = new Error('storage temporarily unavailable');
      const toast = vi.spyOn(message, 'error').mockImplementation(() => undefined as never);
      if (operation === 'upload') vi.mocked(uploadLocodeFile).mockRejectedValueOnce(failure);
      else vi.mocked(deleteFileInfo).mockRejectedValueOnce(failure);
      const onChange = vi.fn();
      const { container } = render(
        <RuntimeAccessBoundary fetcher={vi.fn()}>
          {() => (
            <FileUpload
              value={operation === 'upload' ? undefined : 'file-1'}
              onChange={onChange}
              deleteOnRemove
            />
          )}
        </RuntimeAccessBoundary>,
      );
      if (operation === 'upload') {
        fireEvent.change(container.querySelector('input[type="file"]')!, {
          target: { files: [new File(['content'], '材料.pdf')] },
        });
      } else fireEvent.click(await screen.findByTitle('Remove file'));
      await waitFor(() => expect(toast).toHaveBeenCalledWith(failure.message));
      expect(screen.queryByTestId('runtime-access-feedback')).not.toBeInTheDocument();
      expect(onChange).not.toHaveBeenCalled();
    },
  );

  it('loads picture thumbnails once through the guard and revokes them on unmount', async () => {
    const { container, rerender, unmount } = render(
      <FileUpload value="file-1" listType="picture" />,
    );
    await waitFor(() => expect(container.querySelector('img')?.src).toBe('blob:guarded-file'));
    expect(container.querySelector('img')?.src).not.toContain('/file/download/');
    expect(fetchFileContent).toHaveBeenCalledTimes(1);
    rerender(<FileUpload value="file-1" listType="picture" />);
    expect(fetchFileContent).toHaveBeenCalledTimes(1);
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:guarded-file');
  });

  it('preserves controlled remove delegation and value when its operation is denied', async () => {
    const onChange = vi.fn();
    const onRemove = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('No auth: callback role'), { status: 403 }));
    const warning = vi.spyOn(message, 'warning').mockImplementation(() => undefined as never);
    const toast = vi.spyOn(message, 'error').mockImplementation(() => undefined as never);
    render(
      <RuntimeAccessBoundary fetcher={vi.fn()}>
        {() => (
          <FileUpload
            value="file-1"
            fileAccessMode="controlled"
            deleteOnRemove
            onChange={onChange}
            onRemove={onRemove}
          />
        )}
      </RuntimeAccessBoundary>,
    );
    fireEvent.click(await screen.findByTitle('Remove file'));
    await waitFor(() => expect(warning).toHaveBeenCalledOnce());
    expect(onRemove).toHaveBeenCalledOnce();
    expect(onChange).not.toHaveBeenCalled();
    expect(deleteFileInfo).not.toHaveBeenCalled();
    expect(screen.getByText('file-1')).toBeInTheDocument();
    expect(screen.queryByTestId('runtime-access-feedback')).not.toBeInTheDocument();
    expect(toast).not.toHaveBeenCalled();
  });
});
