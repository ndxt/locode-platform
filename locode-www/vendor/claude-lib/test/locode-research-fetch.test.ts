import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ModelAdapter } from '@local/claude-code-agent-core';
import { RuntimeWebFetchClient } from '../packages/node/src/runtime/webFetch.js';

afterEach(() => vi.unstubAllGlobals());

describe('research content fetch without a model', () => {
  it('fetches and caches complete converted content without a model adapter', async () => {
    const fetcher = vi.fn(
      async () =>
        new Response('<h1>Source title</h1><p>Full research material</p>', {
          headers: { 'content-type': 'text/html' },
        }),
    );
    vi.stubGlobal('fetch', fetcher);
    const client = new RuntimeWebFetchClient({
      options: { enabled: true, maxMarkdownChars: 3 },
    });
    const first = await client.fetch('https://source.example/norm');
    const cached = await client.fetch('https://source.example/norm');
    expect(first).toMatchObject({ type: 'content' });
    if (first.type !== 'content' || cached.type !== 'content') throw new Error('Expected content');
    expect(first.markdown).toContain('Full research material');
    expect(cached).toMatchObject({ fromCache: true, markdown: first.markdown });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ redirect: 'manual' });
    await expect(
      client.applyPrompt('Summarize', first.markdown, new AbortController().signal),
    ).rejects.toThrow('WebFetch prompt processing requires a configured model adapter.');
  });

  it('fetch does not call a supplied model and applyPrompt still does', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('Full material')),
    );
    const stream = vi.fn(async function* () {
      yield { type: 'text_delta' as const, text: 'Summary' };
    });
    const client = new RuntimeWebFetchClient({
      modelAdapter: { stream } as unknown as ModelAdapter,
      options: { maxMarkdownChars: 4 },
    });
    const result = await client.fetch('https://source.example/material');
    expect(stream).not.toHaveBeenCalled();
    if (result.type !== 'content') throw new Error('Expected content');
    expect(result.markdown).toBe('Full material');
    expect(
      await client.applyPrompt('Summarize', result.markdown, new AbortController().signal),
    ).toBe('Summary');
    expect(stream).toHaveBeenCalledTimes(1);
    expect(stream.mock.calls[0]?.[0]).toMatchObject({
      messages: [
        { content: expect.stringContaining('Full\n\n[Content truncated due to length.]') },
      ],
    });
  });

  it('keeps fetcher-owned binary bytes available to trusted readers, including cache hits', async () => {
    const bytes = new Uint8Array([0, 255, 17, 35]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(bytes, { headers: { 'content-type': 'application/pdf' } })),
    );
    const client = new RuntimeWebFetchClient({ persistBinaryContent: false });
    const first = await client.fetch('https://source.example/document.pdf');
    const cached = await client.fetch('https://source.example/document.pdf');
    if (first.type !== 'content' || cached.type !== 'content') throw new Error('Expected content');
    expect(first.persistedPath).toBeUndefined();
    expect(client.readFetchedBytes(first, 4)).toEqual(bytes);
    expect(client.readFetchedBytes(cached, 4)).toEqual(bytes);
    const copy = client.readFetchedBytes(first, 4);
    copy[0] = 99;
    expect(client.readFetchedBytes(first, 4)).toEqual(bytes);
    expect(() => client.readFetchedBytes({ ...first }, 4)).toThrow('not owned');
    expect(() => client.readFetchedBytes(first, 3)).toThrow('exceeds');
  });

  it('enforces the existing byte budget and reports cross-host redirects without following', async () => {
    const fetcher = vi.fn(async (url: string) =>
      url.endsWith('/redirect')
        ? new Response(null, { status: 302, headers: { location: 'https://other.example/norm' } })
        : new Response('Too large'),
    );
    vi.stubGlobal('fetch', fetcher);
    const client = new RuntimeWebFetchClient({ options: { maxContentBytes: 3 } });
    await expect(client.fetch('https://source.example/material')).rejects.toThrow(
      'maxContentBytes',
    );
    expect(await client.fetch('https://source.example/redirect')).toMatchObject({
      type: 'redirect',
      redirectUrl: 'https://other.example/norm',
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
