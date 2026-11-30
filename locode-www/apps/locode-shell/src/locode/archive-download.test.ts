/** @vitest-environment jsdom */
import { Blob as NodeBlob } from 'node:buffer';
import { createHash, webcrypto } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAccessToken, LocodeApiClient, setAccessToken } from './client';

describe('project archive download', () => {
  const bytes = new Uint8Array([80, 75, 3, 4, 1, 2, 3]);
  const hash = createHash('sha256').update(bytes).digest('hex');
  beforeEach(() => {
    localStorage.clear();
    setAccessToken('session-token');
    vi.stubGlobal('crypto', webcrypto);
    vi.stubGlobal('Blob', NodeBlob);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  function response(body: BodyInit = bytes, headers: Record<string, string> = {}) {
    return new Response(body, {
      headers: {
        'Content-Type': 'application/zip',
        'X-Archive-SHA256': hash,
        'Content-Length': String(bytes.byteLength),
        ...headers,
      },
    });
  }

  it('authenticates, verifies the downloaded bytes, and accepts a successful rotated session', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      response(bytes, {
        'x-auth-token': 'rotated-token',
        'Content-Disposition': "attachment; filename*=UTF-8''B-%E6%B5%8B%E8%AF%95.zip",
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { blob, filename } = await new LocodeApiClient().readProjectArchive(
      '/app/version/B/exports/frozen/archive',
    );
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes);
    expect(blob.type).toBe('application/zip');
    expect(filename).toBe('B-测试.zip');
    const options = fetchMock.mock.calls[0]![1] as RequestInit;
    expect(new Headers(options.headers).get('x-auth-token')).toBe('session-token');
    expect(options.credentials).toBe('include');
    expect(options.cache).toBe('no-store');
    expect(getAccessToken()).toBe('rotated-token');
  });

  it('rejects HTTP 200 business errors instead of creating a fake ZIP', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ code: 701, message: '版本不可用' }), {
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    await expect(new LocodeApiClient().readProjectArchive('/archive')).rejects.toThrow(
      '版本不可用',
    );
  });

  it('rejects changed or truncated bytes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(response(bytes, { 'X-Archive-SHA256': '0'.repeat(64) })),
    );
    await expect(new LocodeApiClient().readProjectArchive('/archive')).rejects.toThrow(
      '摘要不匹配',
    );
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(bytes, { 'Content-Length': '8' })));
    await expect(new LocodeApiClient().readProjectArchive('/archive')).rejects.toThrow(
      '下载不完整',
    );
  });

  it('rejects missing hash and oversized declared archives', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(bytes, { 'X-Archive-SHA256': '' })));
    await expect(new LocodeApiClient().readProjectArchive('/archive')).rejects.toThrow(
      '完整性证明',
    );
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(response(bytes, { 'Content-Length': String(64 * 1024 * 1024 + 1) })),
    );
    await expect(new LocodeApiClient().readProjectArchive('/archive')).rejects.toThrow('大小限制');
  });

  it('bounds streaming archives even when Content-Length is absent', async () => {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(64 * 1024 * 1024 + 1));
        controller.close();
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(stream, {
          headers: { 'Content-Type': 'application/zip', 'X-Archive-SHA256': hash },
        }),
      ),
    );
    await expect(new LocodeApiClient().readProjectArchive('/archive')).rejects.toThrow('大小限制');
  });

  it('does not adopt the anonymous token on an unauthorized response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ message: '登录已过期' }), {
          status: 401,
          headers: { 'x-auth-token': 'anonymous-token' },
        }),
      ),
    );
    await expect(new LocodeApiClient().readProjectArchive('/archive')).rejects.toThrow(
      '登录已过期',
    );
    expect(getAccessToken()).toBeUndefined();
  });
});
