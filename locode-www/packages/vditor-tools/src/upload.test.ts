// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createLocodeVditorUpload, normalizeVditorUploadResponse } from './upload';

describe('createLocodeVditorUpload', () => {
  it('uses the requested application library and folder path', async () => {
    const execute = vi.fn(async (commandId: string) => {
      if (commandId === 'locode.projectFiles.loadLibrary') {
        return { applicationId: 'app-a', libraryId: 'library-a' };
      }
      return { fileId: 'file-a', fileName: 'shot.png' };
    });
    const insertUploadedContent = vi.fn();
    const upload = createLocodeVditorUpload(
      {
        commandExecutor: execute,
        folderPath: 'static/issues',
        accept: 'image/png',
        allowedMimeTypes: ['image/png'],
        maxFileSize: 10 * 1024 * 1024,
        resolveUrl: (file) => `#locode-file/${file.fileId}`,
      },
      insertUploadedContent,
    );
    const file = new File(['image'], 'shot.png', { type: 'image/png' });

    const response = await upload.handler([file]);

    expect(upload.accept).toBe('image/png');
    expect(execute).toHaveBeenCalledWith(
      'locode.projectFiles.upload',
      expect.objectContaining({
        applicationId: 'app-a',
        libraryId: 'library-a',
        folderPath: 'static/issues',
      }),
    );
    expect(response).toBeNull();
    expect(insertUploadedContent).toHaveBeenCalledWith('![shot.png](#locode-file/file-a)\n');
  });

  it('rejects unsupported and oversized files before upload', async () => {
    const execute = vi.fn();
    const onError = vi.fn();
    const upload = createLocodeVditorUpload({
      commandExecutor: execute,
      allowedMimeTypes: ['image/png'],
      maxFileSize: 2,
      onError,
    });
    const response = await upload.handler([
      new File(['too large'], 'payload.txt', { type: 'text/plain' }),
    ]);

    expect(response).toBeNull();
    expect(execute).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalled();
  });

  it('extracts uploaded files from wrapped fetch responses', () => {
    const response = normalizeVditorUploadResponse(['shot.png'], {
      files: [
        {
          code: 0,
          data: {
            fileId: 'file-a',
            fileName: 'shot.png',
          },
        },
      ],
    });

    expect(JSON.parse(response)).toEqual({
      code: 0,
      msg: '',
      data: {
        errFiles: [],
        succMap: {
          'shot.png': '/apis/locode/file/download/preview/file-a',
        },
      },
    });
  });
});
