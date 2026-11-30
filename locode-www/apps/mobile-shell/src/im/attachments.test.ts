import { describe, expect, it, vi } from 'vitest';
import type { BackendRequest } from '@shenbi/im/types';
import { uploadAttachment } from './attachments';

vi.mock('expo-image-picker', () => ({}));
vi.mock('expo-document-picker', () => ({}));
vi.mock('expo-sharing', () => ({}));
vi.mock('expo-file-system', () => ({
  File: class extends Blob {
    constructor(uri: string) {
      super([uri]);
    }
  },
  Directory: class {},
  Paths: {},
}));

describe('native attachment upload', () => {
  it('uploads a File multipart with tenant context and preserves the picked filename', async () => {
    const request = vi.fn<
      (path: string, options?: Parameters<BackendRequest>[1]) => Promise<unknown>
    >(async () => ({
      fileId: 'f1',
      fileName: 'internal-uuid.txt',
    }));
    const payload = await uploadAttachment(
      request as BackendRequest,
      {
        uri: 'file:///cache/document.txt',
        name: '需求文档.txt',
        type: 'text/plain',
        size: 27,
      },
      'app',
      'tenant',
    );
    expect(payload).toMatchObject({
      fileId: 'f1',
      name: '需求文档.txt',
      size: 27,
      mime: 'text/plain',
    });
    expect(request).toHaveBeenCalledWith(
      '/file/upload/whole',
      expect.objectContaining({
        method: 'POST',
        body: expect.any(FormData),
        query: expect.objectContaining({
          topUnit: 'tenant',
          applicationId: 'app',
          fileName: '需求文档.txt',
        }),
      }),
    );
    const options = request.mock.calls[0]?.[1] as unknown as { body: FormData };
    expect(options.body.get('file')).toBeInstanceOf(Blob);
  });

  it('does not upload oversized files or files without application context', async () => {
    const request = vi.fn();
    const file = {
      uri: 'file:///cache/file.bin',
      name: 'file.bin',
      type: 'application/octet-stream',
      size: 100 * 1024 * 1024 + 1,
    };
    await expect(uploadAttachment(request, file, 'app', 'tenant')).rejects.toThrow();
    await expect(uploadAttachment(request, { ...file, size: 1 }, 'app', '')).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
});
