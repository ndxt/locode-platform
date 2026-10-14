import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildFilePreviewUrl,
  createFileUploadMeta,
  deleteFileInfo,
  fetchFileContent,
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
      fileCatalog: 'C',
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
    expect(String(url)).toContain('fileCatalog=C');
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

  it('uses the injected fetcher for whole upload, metadata and deletion', async () => {
    const nativeFetch = vi.fn();
    vi.stubGlobal('fetch', nativeFetch);
    const fetcher = vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(createJsonResponse({ code: 0, data: { fileId: 'file-guarded' } })),
      );
    const options = { apiPrefix: '/apis', fetcher };
    await uploadLocodeFile(new File(['ok'], 'report.txt'), options);
    await fetchFileInfo('file-guarded', options);
    await deleteFileInfo('file-guarded', options);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(nativeFetch).not.toHaveBeenCalled();
  });

  it('uses the injected fetcher for range checking and every upload chunk', async () => {
    const nativeFetch = vi.fn();
    vi.stubGlobal('fetch', nativeFetch);
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(createJsonResponse({ code: 0, data: { start: 0 } }))
      .mockResolvedValueOnce(createJsonResponse({ code: 0, data: { start: 2 } }))
      .mockResolvedValueOnce(createJsonResponse({ code: 0, data: { fileId: 'range-1' } }));
    await expect(
      uploadLocodeFile(
        new File(['test'], 'report.txt'),
        {
          apiPrefix: '/apis',
          fetcher,
          uploadMode: 'resumable',
          chunkSize: 2,
        },
        { computeFileMd5: async () => 'md5' },
      ),
    ).resolves.toMatchObject({ fileId: 'range-1' });
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(nativeFetch).not.toHaveBeenCalled();
  });

  it.each([401, 403])('retains HTTP %s and payload for access classification', async (status) => {
    const payload = { code: status, message: 'raw backend access error' };
    await expect(
      fetchFileInfo('denied', {
        fetcher: vi.fn().mockResolvedValue(createJsonResponse(payload, { status })),
      }),
    ).rejects.toMatchObject({ status, code: status, payload });
  });

  it('retains a denied response code returned with HTTP 200', async () => {
    const payload = { code: '403', message: 'raw backend access error' };
    await expect(
      deleteFileInfo('denied', {
        fetcher: vi.fn().mockResolvedValue(createJsonResponse(payload)),
      }),
    ).rejects.toMatchObject({ status: 403, code: '403', payload });
  });

  it('preserves download bytes and the disposition filename through the injected fetcher', async () => {
    const fetcher = vi.fn().mockResolvedValue(
      new Response('file bytes', {
        headers: {
          'content-type': 'application/pdf',
          'content-disposition':
            "attachment; filename=report.pdf; filename*=UTF-8''%E7%A9%BA%E7%99%BD%E8%AF%81.pdf",
        },
      }),
    );
    const content = await fetchFileContent('file A', 'download', { apiPrefix: '/apis', fetcher });
    expect(content.fileName).toBe('空白证.pdf');
    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(content.blob);
    });
    expect(text).toBe('file bytes');
    expect(fetcher).toHaveBeenCalledWith('/apis/file/download/file/file%20A', expect.anything());
  });

  it('preserves a handled access failure without reading or replacing its error', async () => {
    const failure = Object.assign(new Error('handled'), { runtimeAccessHandled: true });
    await expect(
      fetchFileContent('denied', 'preview', {
        fetcher: vi.fn().mockRejectedValue(failure),
      }),
    ).rejects.toBe(failure);
  });

  it('keeps ordinary backend failure text and details', async () => {
    const payload = { code: 500, message: 'storage unavailable' };
    await expect(
      uploadLocodeFile(new File(['ok'], 'report.txt'), {
        fetcher: vi.fn().mockResolvedValue(createJsonResponse(payload, { status: 500 })),
      }),
    ).rejects.toMatchObject({ message: 'storage unavailable', status: 500, payload });
  });
});
