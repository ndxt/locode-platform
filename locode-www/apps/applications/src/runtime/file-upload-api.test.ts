import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildFilePreviewUrl,
  createFileUploadMeta,
  fetchFileInfo,
  uploadLocodeFile,
} from './file-upload-api';

function createJsonResponse(payload: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
    ...init,
  });
}

describe('file-upload-api', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('builds preview urls against the locode file preview endpoint', () => {
    expect(buildFilePreviewUrl('file A', '/apis')).toBe('/apis/file/download/preview/file%20A');
  });

  it('creates upload metadata with application defaults', () => {
    expect(
      createFileUploadMeta(new File(['hello'], 'contract.pdf'), {
        applicationId: 'app-1',
        topUnit: 'unit-1',
      }),
    ).toMatchObject({
      fileName: 'contract.pdf',
      libraryId: 'app-1',
      applicationId: 'app-1',
      topUnit: 'unit-1',
      fileCatalog: 'unit-1',
      folderPath: 'static',
      fileSize: 5,
    });
  });

  it('loads file info for echoing existing file ids', async () => {
    const fetch = vi.fn().mockResolvedValue(
      createJsonResponse({
        code: 0,
        data: {
          fileId: 'file-1',
          fileName: 'avatar.png',
          fileSize: 128,
        },
      }),
    );
    vi.stubGlobal('fetch', fetch);

    await expect(fetchFileInfo('file-1', { apiPrefix: '/apis' })).resolves.toMatchObject({
      fileId: 'file-1',
      fileName: 'avatar.png',
      fileSize: 128,
    });
    expect(fetch).toHaveBeenCalledWith(
      '/apis/file/info/file/file-1',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('uses whole upload by default and sends backend metadata params', async () => {
    const fetch = vi.fn().mockResolvedValue(
      createJsonResponse({
        code: 0,
        data: {
          fileId: 'file-2',
          fileName: 'report.txt',
        },
      }),
    );
    vi.stubGlobal('fetch', fetch);

    const result = await uploadLocodeFile(new File(['ok'], 'report.txt'), {
      apiPrefix: '/apis',
      applicationId: 'app-1',
      topUnit: 'unit-1',
    });

    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(result.fileId).toBe('file-2');
    expect(String(url)).toContain('/apis/file/upload/whole?');
    expect(String(url)).toContain('libraryId=app-1');
    expect(String(url)).toContain('topUnit=unit-1');
    expect(String(url)).toContain('fileCatalog=unit-1');
    expect(String(url)).toContain('folderPath=static');
    expect(init).toMatchObject({ method: 'POST' });
    expect(init.body).toBeInstanceOf(FormData);
  });

  it('uses range check plus secondpass metadata when resumable upload can be skipped', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(createJsonResponse({ code: 0, data: { signal: 'secondpass' } }))
      .mockResolvedValueOnce(
        createJsonResponse({
          code: 0,
          data: {
            fileId: 'file-fast',
            fileName: 'fast.txt',
          },
        }),
      );
    vi.stubGlobal('fetch', fetch);

    const result = await uploadLocodeFile(
      new File(['fast'], 'fast.txt'),
      {
        apiPrefix: '/apis',
        applicationId: 'app-1',
        topUnit: 'unit-1',
        uploadMode: 'resumable',
      },
      { computeFileMd5: () => Promise.resolve('md5-fast') },
    );

    expect(result.fileId).toBe('file-fast');
    expect(String(fetch.mock.calls[0]?.[0])).toContain('/apis/file/upload/range?');
    expect(String(fetch.mock.calls[0]?.[0])).toContain('fileMd5=md5-fast');
    expect(String(fetch.mock.calls[1]?.[0])).toContain('/apis/file/upload/secondpass?');
  });
});
