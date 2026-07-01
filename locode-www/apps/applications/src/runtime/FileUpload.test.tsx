import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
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
});
