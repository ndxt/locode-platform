import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FileUpload } from './FileUpload';
import { FileUploadRuntimeContext } from './file-upload-context';
import {
  buildFileDownloadUrl,
  buildFilePreviewUrl,
  deleteFileInfo,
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
  fetchFileInfo: vi.fn().mockResolvedValue({
    fileId: 'file-1',
    fileName: 'avatar.png',
    fileSize: 128,
  }),
  uploadLocodeFile: vi.fn(),
}));

describe('FileUpload', () => {
  beforeEach(() => vi.clearAllMocks());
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
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);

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
      expect(open).toHaveBeenCalledWith(
        '/apis/file/download/preview/file-1',
        '_blank',
        'noopener,noreferrer',
      );
    });
  });

  it('opens the original download url from the download action', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);

    render(
      <FileUploadRuntimeContext.Provider
        value={{ apiPrefix: '/apis', applicationId: 'app-1', topUnit: 'unit-1' }}
      >
        <FileUpload value="file-1" />
      </FileUploadRuntimeContext.Provider>,
    );

    const downloadButton = await screen.findByTitle('Download file');
    fireEvent.click(downloadButton);

    expect(open).toHaveBeenCalledWith(
      '/apis/file/download/file/file-1',
      '_blank',
      'noopener,noreferrer',
    );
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
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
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
      expect(open).toHaveBeenCalledWith(
        '/apis/file/download/file/file-1',
        '_blank',
        'noopener,noreferrer',
      );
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
      expect(deleteFileInfo).toHaveBeenCalledWith('file-1', { apiPrefix: '/apis/locode' }),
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
});
