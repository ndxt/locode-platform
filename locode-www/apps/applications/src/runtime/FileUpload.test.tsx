import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FileUpload } from './FileUpload';
import { FileUploadRuntimeContext } from './file-upload-context';

vi.mock('./file-upload-api', () => ({
  buildFilePreviewUrl: (fileId: string, apiPrefix = '/apis') =>
    `${apiPrefix}/file/download/preview/${encodeURIComponent(fileId)}`,
  buildFileDownloadUrl: (fileId: string, apiPrefix = '/apis') =>
    `${apiPrefix}/file/download/file/${encodeURIComponent(fileId)}`,
  fetchFileInfo: vi.fn().mockResolvedValue({
    fileId: 'file-1',
    fileName: 'avatar.png',
    fileSize: 128,
  }),
  uploadLocodeFile: vi.fn(),
}));

describe('FileUpload', () => {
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
});
