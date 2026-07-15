// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createLocodeVditorUpload } from './upload';

describe('createLocodeVditorUpload', () => {
  it('uses the requested application library and folder path', async () => {
    const execute = vi.fn(async (commandId: string) => {
      if (commandId === 'locode.projectFiles.loadLibrary') {
        return { applicationId: 'app-a', libraryId: 'library-a' };
      }
      return { fileId: 'file-a', fileName: 'shot.png' };
    });
    const upload = createLocodeVditorUpload({
      commandExecutor: execute,
      folderPath: 'static/issues',
      accept: 'image/png',
      allowedMimeTypes: ['image/png'],
      maxFileSize: 10 * 1024 * 1024,
      resolveUrl: (file) => `#locode-file/${file.fileId}`,
    });
    const file = new File(['image'], 'shot.png', { type: 'image/png' });

    const response = JSON.parse(await upload.handler([file])) as Record<string, unknown>;

    expect(upload.accept).toBe('image/png');
    expect(execute).toHaveBeenCalledWith(
      'locode.projectFiles.upload',
      expect.objectContaining({
        applicationId: 'app-a',
        libraryId: 'library-a',
        folderPath: 'static/issues',
      }),
    );
    expect(response).toMatchObject({
      code: 0,
      data: { succMap: { 'shot.png': '#locode-file/file-a' } },
    });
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
    const response = JSON.parse(
      await upload.handler([new File(['too large'], 'payload.txt', { type: 'text/plain' })]),
    ) as { code: number };

    expect(response.code).toBe(1);
    expect(execute).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalled();
  });
});
