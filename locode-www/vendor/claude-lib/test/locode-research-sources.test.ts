import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WebFetchResult } from '../packages/core/src/runtime/services.js';
import type { ResearchSourceScope } from '../packages/core/src/runtime/researchSources.js';
import {
  NodeResearchSourceService,
  type NodeResearchSourceOptions,
} from '../packages/node/src/runtime/researchSources.js';

const scope: ResearchSourceScope = {
  applicationId: 'app-a',
  topUnit: 'tenant-a',
  sessionId: 'session-a',
  ownerFingerprint: 'a'.repeat(64),
};
const temporaryDirectories: string[] = [];

afterEach(async () => {
  for (const path of temporaryDirectories.splice(0)) {
    expect(resolve(path).startsWith(`${resolve(tmpdir())}${sep}`)).toBe(true);
    expect(basename(path).startsWith('research-sources-')).toBe(true);
    await rm(path, { recursive: true, force: true });
  }
});

describe('scoped research sources', () => {
  it('keeps full materials frozen while bounding every page, including a very long single line', async () => {
    const service = researchService({ maxPageChars: 17 });
    const text = `first\r\n${'long material '.repeat(500)}\r\nlast`;
    const receipt = await service.extract({ kind: 'text', text, title: 'Requirements input' });
    expect(receipt).toMatchObject({ kind: 'text', origin: 'input', title: 'Requirements input' });
    expect(receipt.contentHash).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(receipt).not.toHaveProperty('content');
    let cursor: string | undefined;
    let recovered = '';
    let pages = 0;
    do {
      const page = await service.read({
        sourceId: receipt.sourceId,
        expectedHash: receipt.contentHash,
        cursor,
        limit: 500,
      });
      expect(page.content.length).toBeLessThanOrEqual(17);
      expect(page.startOffset).toBe(recovered.length);
      expect(page.endOffset).toBe(page.startOffset + page.content.length);
      expect(page.contentHash).toBe(receipt.contentHash);
      recovered += page.content;
      cursor = page.nextCursor;
      expect(page.hasMore).toBe(Boolean(cursor));
      pages += 1;
    } while (cursor);
    expect(pages).toBeGreaterThan(100);
    expect(recovered).toBe(text.replace(/\r\n/g, '\n'));
    expect(recovered.length).toBe(receipt.totalChars);
  });

  it('rejects malformed, mismatched and out-of-range cursors plus stale content hashes', async () => {
    const service = researchService({ maxPageChars: 3 });
    const receipt = await service.extract({ kind: 'text', text: 'abcdef' });
    const first = await service.read({ sourceId: receipt.sourceId });
    const cursor = JSON.parse(first.nextCursor!);
    for (const invalid of [
      'not-json',
      '[]',
      '{}',
      JSON.stringify({ ...cursor, sourceId: 'another-source' }),
      JSON.stringify({ ...cursor, contentHash: 'another-hash' }),
      JSON.stringify({ ...cursor, offset: -1 }),
      JSON.stringify({ ...cursor, offset: 7 }),
      JSON.stringify({ ...cursor, offset: 1.5 }),
      JSON.stringify({ ...cursor, extra: true }),
    ]) {
      await expect(
        service.read({ sourceId: receipt.sourceId, cursor: invalid }),
      ).rejects.toMatchObject({ code: 'RESEARCH_CURSOR_INVALID' });
    }
    await expect(
      service.read({ sourceId: receipt.sourceId, expectedHash: 'stale' }),
    ).rejects.toMatchObject({ code: 'RESEARCH_SOURCE_CHANGED' });
    await expect(service.read({ sourceId: receipt.sourceId, limit: 0 })).rejects.toMatchObject({
      code: 'RESEARCH_INPUT_INVALID',
    });
  });

  it('does not split UTF-16 surrogate pairs or accept a cursor inside a character', async () => {
    const service = researchService({ maxPageChars: 2 });
    const receipt = await service.extract({ kind: 'text', text: 'A\u{1f600}B' });
    const first = await service.read({ sourceId: receipt.sourceId });
    expect(first.content).toBe('A');
    const second = await service.read({ sourceId: receipt.sourceId, cursor: first.nextCursor });
    expect(second.content).toBe('\u{1f600}');
    await expect(
      service.read({
        sourceId: receipt.sourceId,
        cursor: JSON.stringify({
          sourceId: receipt.sourceId,
          contentHash: receipt.contentHash,
          offset: 2,
        }),
      }),
    ).rejects.toMatchObject({ code: 'RESEARCH_CURSOR_INVALID' });
  });

  it('keeps source IDs runtime-local and cannot recover them in a new same-scope constructor', async () => {
    const owner = researchService();
    const receipt = await owner.extract({ kind: 'text', text: 'Runtime-local source snapshot' });
    await expect(researchService().read({ sourceId: receipt.sourceId })).rejects.toMatchObject({
      code: 'RESEARCH_SOURCE_NOT_FOUND',
    });
    await expect(owner.read({ sourceId: receipt.sourceId })).resolves.toMatchObject({
      content: 'Runtime-local source snapshot',
    });
  });

  it.each([
    { applicationId: 'app-b' },
    { topUnit: 'tenant-b' },
    { sessionId: 'session-b' },
    { ownerFingerprint: 'b'.repeat(64) },
  ])(
    'does not authorize a source through a different scope %s or forged request fields',
    async (different) => {
      const owner = researchService();
      const receipt = await owner.extract({ kind: 'text', text: 'private source for scope A' });
      const other = researchService({ scope: { ...scope, ...different } });
      await expect(
        other.read({ sourceId: receipt.sourceId, ...scope } as never),
      ).rejects.toMatchObject({ code: 'RESEARCH_SOURCE_NOT_FOUND' });
      await expect(owner.read({ sourceId: receipt.sourceId })).resolves.toMatchObject({
        content: 'private source for scope A',
      });
    },
  );

  it('injects a frozen trusted scope into the authorized platform file reader', async () => {
    const originalScope = { ...scope };
    const reader = vi.fn(async ({ scope: identity, fileId }) => {
      expect(identity).toEqual(scope);
      expect(Object.isFrozen(identity)).toBe(true);
      expect(fileId).toBe('allowed-file');
      return {
        bytes: new TextEncoder().encode('Authorized platform material'),
        name: 'requirements.txt',
        mimeType: 'text/plain',
      };
    });
    const service = researchService({ scope: originalScope, platformFileReader: reader });
    originalScope.applicationId = 'forged-app';
    const receipt = await service.extract({
      kind: 'platform-file',
      fileId: 'allowed-file',
      applicationId: 'forged-app',
    } as never);
    expect(receipt).toMatchObject({
      origin: 'platform-file',
      uri: 'locode-file://file/allowed-file',
    });
    expect(reader).toHaveBeenCalledTimes(1);
    const denied = researchService({
      platformFileReader: async () => {
        throw new Error('File access denied');
      },
    });
    await expect(denied.extract({ kind: 'platform-file', fileId: 'foreign-file' })).rejects.toThrow(
      'File access denied',
    );
    await expect(
      researchService().extract({ kind: 'platform-file', fileId: 'allowed-file' }),
    ).rejects.toMatchObject({ code: 'RESEARCH_FILE_UNAVAILABLE' });
  });

  it('rejects empty extraction, corrupt documents and material/storage over budget', async () => {
    await expect(researchService().extract({ kind: 'text', text: ' \n\t' })).rejects.toMatchObject({
      code: 'RESEARCH_EXTRACTION_EMPTY',
    });
    await expect(
      researchService().extract({ kind: 'upload', name: 'empty.txt', bytes: new Uint8Array() }),
    ).rejects.toMatchObject({ code: 'RESEARCH_EXTRACTION_EMPTY' });
    await expect(
      researchService().extract({
        kind: 'upload',
        name: 'corrupt.pdf',
        bytes: new TextEncoder().encode('corrupt PDF'),
      }),
    ).rejects.toMatchObject({ code: 'RESEARCH_EXTRACTION_FAILED' });
    await expect(
      researchService({ maxInputBytes: 3 }).extract({ kind: 'text', text: 'four' }),
    ).rejects.toMatchObject({ code: 'RESEARCH_SOURCE_LIMIT' });
    await expect(
      researchService().extract({ kind: 'text', text: 'body', title: 'label'.repeat(1_000) }),
    ).rejects.toMatchObject({ code: 'RESEARCH_INPUT_INVALID' });
    const bounded = researchService({ maxStoredChars: 5, maxSources: 1 });
    const receipt = await bounded.extract({ kind: 'text', text: 'first' });
    await expect(bounded.extract({ kind: 'text', text: 'other' })).rejects.toMatchObject({
      code: 'RESEARCH_SOURCE_LIMIT',
    });
    await expect(bounded.read({ sourceId: receipt.sourceId })).resolves.toMatchObject({
      content: 'first',
    });
  });
});

describe('local research materials', () => {
  it('reads a selected file inside an independent root without returning absolute filesystem paths', async () => {
    const root = await temporaryRoot();
    await mkdir(join(root, 'materials'));
    await writeFile(join(root, 'materials', 'requirements.txt'), 'Selected local material');
    const service = researchService({ localRoot: root });
    const receipt = await service.extract({ kind: 'local', path: 'materials/requirements.txt' });
    expect(receipt.origin).toBe('local');
    expect(new URL(receipt.uri).protocol).toBe('locode-research-local:');
    expect(JSON.stringify(receipt)).not.toContain(root);
    await expect(service.read({ sourceId: receipt.sourceId })).resolves.toMatchObject({
      content: 'Selected local material',
    });
    await expect(
      researchService().extract({ kind: 'local', path: 'materials/requirements.txt' }),
    ).rejects.toMatchObject({ code: 'RESEARCH_LOCAL_DISABLED' });
  });

  it('rejects traversal, absolute paths, unknown extensions and non-file targets', async () => {
    const root = await temporaryRoot();
    await writeFile(join(root, 'requirements.txt'), 'inside');
    await mkdir(join(root, 'directory.txt'));
    const service = researchService({ localRoot: root });
    for (const path of [
      '../outside.txt',
      'materials/../../outside.txt',
      join(root, 'requirements.txt'),
      'code.ts',
      'directory.txt',
    ]) {
      await expect(service.extract({ kind: 'local', path })).rejects.toMatchObject({
        code: 'RESEARCH_LOCAL_INVALID',
      });
    }
    await expect(
      researchService({ localRoot: 'relative-root' }).extract({
        kind: 'local',
        path: 'requirements.txt',
      }),
    ).rejects.toMatchObject({ code: 'RESEARCH_LOCAL_INVALID' });
  });

  it('rejects a symlink root and symlink directory segments, including Windows junctions', async () => {
    const parent = await temporaryRoot();
    const allowed = join(parent, 'allowed');
    const outside = join(parent, 'outside');
    await mkdir(allowed);
    await mkdir(outside);
    await writeFile(join(outside, 'secret.txt'), 'outside material');
    const rootLink = join(parent, 'root-link');
    await symlink(outside, rootLink, 'junction');
    await symlink(outside, join(allowed, 'linked'), 'junction');
    await expect(
      researchService({ localRoot: rootLink }).extract({ kind: 'local', path: 'secret.txt' }),
    ).rejects.toMatchObject({ code: 'RESEARCH_LOCAL_INVALID' });
    await expect(
      researchService({ localRoot: allowed }).extract({ kind: 'local', path: 'linked/secret.txt' }),
    ).rejects.toMatchObject({ code: 'RESEARCH_LOCAL_INVALID' });
  });
});

describe('research fetch and configured search providers', () => {
  it('uses the configured fetch service and stores a bounded traceable source', async () => {
    const fetch = vi.fn(async (url: string) => fetchedText(url, 'Normative text '.repeat(100)));
    const service = researchService({ fetchService: { fetch }, maxPageChars: 30 });
    const receipt = await service.fetch({ url: 'https://standards.example/norm#section' });
    expect(receipt).toMatchObject({
      origin: 'web',
      originalUrl: 'https://standards.example/norm',
      finalUrl: 'https://standards.example/norm',
    });
    expect(fetch).toHaveBeenCalledWith('https://standards.example/norm');
    const page = await service.read({ sourceId: (receipt as { sourceId: string }).sourceId });
    expect(page.content).toHaveLength(30);
    expect(page.hasMore).toBe(true);
  });

  it.each([
    'file:///secret.txt',
    'https://user:secret@standards.example/norm',
    'http://localhost/norm',
    'https://127.0.0.1/norm',
    'https://10.0.0.1/norm',
    'https://169.254.169.254/latest',
    'https://100.64.0.1/norm',
    'https://172.16.0.1/norm',
    'https://192.168.0.1/norm',
    'https://[::1]/norm',
    'https://[::ffff:127.0.0.1]/norm',
    'https://[fc00::1]/norm',
  ])('blocks non-public fetch %s before calling the fetch service', async (url) => {
    const fetch = vi.fn();
    await expect(researchService({ fetchService: { fetch } }).fetch({ url })).rejects.toMatchObject(
      { code: 'RESEARCH_FETCH_BLOCKED' },
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it('blocks private or mixed DNS results and hosts outside the configured allowlist', async () => {
    const fetch = vi.fn();
    for (const addresses of [['10.0.0.1'], ['93.184.216.34', '127.0.0.1']]) {
      const service = researchService({
        fetchService: { fetch },
        network: { resolveHost: async () => addresses },
      });
      await expect(service.fetch({ url: 'https://standards.example/norm' })).rejects.toMatchObject({
        code: 'RESEARCH_FETCH_BLOCKED',
      });
    }
    const service = researchService({
      fetchService: { fetch },
      network: { allowedHosts: ['allowed.example'], resolveHost: publicHost },
    });
    await expect(service.fetch({ url: 'https://other.example/norm' })).rejects.toMatchObject({
      code: 'RESEARCH_FETCH_BLOCKED',
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('returns cross-host redirects for explicit follow-up without silently following them', async () => {
    const fetch = vi.fn(
      async (url: string): Promise<WebFetchResult> => ({
        type: 'redirect',
        originalUrl: url,
        redirectUrl: 'https://redirect.example/norm',
        status: 302,
        statusText: 'Found',
      }),
    );
    const service = researchService({ fetchService: { fetch } });
    await expect(service.fetch({ url: 'https://standards.example/norm' })).resolves.toEqual({
      type: 'redirect',
      originalUrl: 'https://standards.example/norm',
      redirectUrl: 'https://redirect.example/norm',
      status: 302,
      requiresExplicitFollow: true,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    const unsafeRedirect = researchService({
      fetchService: {
        fetch: async (url) => ({
          type: 'redirect',
          originalUrl: url,
          redirectUrl: 'https://127.0.0.1/private',
          status: 302,
          statusText: 'Found',
        }),
      },
    });
    await expect(
      unsafeRedirect.fetch({ url: 'https://standards.example/norm' }),
    ).rejects.toMatchObject({ code: 'RESEARCH_FETCH_BLOCKED' });
  });

  it('requires a trusted byte reader for fetched documents instead of interpreting binary markdown', async () => {
    const fetch = vi.fn(async (url: string) => ({
      ...fetchedText(url, '%PDF-binary'),
      contentType: 'application/pdf',
      persistedPath: '/not-a-public-input',
    }));
    const withoutReader = researchService({ fetchService: { fetch } });
    await expect(
      withoutReader.fetch({
        url: 'https://standards.example/norm.pdf',
        path: '/secret.txt',
      } as never),
    ).rejects.toMatchObject({ code: 'RESEARCH_FETCH_UNSUPPORTED' });
    const reader = vi.fn(async ({ scope: identity }) => {
      expect(identity).toEqual(scope);
      return {
        bytes: new TextEncoder().encode('Reader-owned document text'),
        name: 'fetched.txt',
        mimeType: 'text/plain',
      };
    });
    const withReader = researchService({ fetchService: { fetch }, readFetchedDocument: reader });
    const receipt = await withReader.fetch({ url: 'https://standards.example/norm.pdf' });
    expect(reader).toHaveBeenCalledTimes(1);
    await expect(
      withReader.read({ sourceId: (receipt as { sourceId: string }).sourceId }),
    ).resolves.toMatchObject({ content: 'Reader-owned document text' });
  });

  it('reports unavailable, failed, empty and excessive fetch responses distinctly', async () => {
    await expect(
      researchService().fetch({ url: 'https://standards.example/norm' }),
    ).rejects.toMatchObject({ code: 'RESEARCH_FETCH_UNAVAILABLE' });
    await expect(
      researchService({
        fetchService: {
          fetch: async () => {
            throw new Error('upstream down');
          },
        },
      }).fetch({ url: 'https://standards.example/norm' }),
    ).rejects.toMatchObject({ code: 'RESEARCH_FETCH_FAILED', retryable: true });
    await expect(
      researchService({ fetchService: { fetch: async (url) => fetchedText(url, '  ') } }).fetch({
        url: 'https://standards.example/norm',
      }),
    ).rejects.toMatchObject({ code: 'RESEARCH_EXTRACTION_EMPTY' });
    await expect(
      researchService({
        maxInputBytes: 3,
        fetchService: { fetch: async (url) => fetchedText(url, 'four') },
      }).fetch({ url: 'https://standards.example/norm' }),
    ).rejects.toMatchObject({ code: 'RESEARCH_SOURCE_LIMIT' });
    await expect(
      researchService({
        fetchService: {
          fetch: async (url) => ({
            ...fetchedText(url, 'Access denied'),
            status: 403,
            statusText: 'Forbidden',
          }),
        },
      }).fetch({ url: 'https://standards.example/norm' }),
    ).rejects.toMatchObject({ code: 'RESEARCH_FETCH_FAILED' });
  });

  it('distinguishes no configuration, provider unsupported, zero results and provider failure', async () => {
    await expect(researchService().search({ query: 'standards' })).resolves.toMatchObject({
      status: 'not_configured',
      sources: [],
    });
    await expect(
      researchService({
        searchProvider: async () => ({
          status: 'unsupported',
          reason: 'Configured model has no search capability',
        }),
      }).search({ query: 'standards' }),
    ).resolves.toMatchObject({
      status: 'unsupported',
      reason: 'Configured model has no search capability',
    });
    await expect(
      researchService({ searchProvider: async () => ({ status: 'ok', sources: [] }) }).search({
        query: 'standards',
      }),
    ).resolves.toEqual({ status: 'empty', query: 'standards', sources: [] });
    await expect(
      researchService({
        searchProvider: async () => {
          throw new Error('search upstream down');
        },
      }).search({ query: 'standards' }),
    ).resolves.toMatchObject({
      status: 'failed',
      error: { code: 'RESEARCH_SEARCH_FAILED', retryable: true },
    });
  });

  it('reuses the injected search function with trusted scope and bounded deduplicated sources', async () => {
    const provider = vi.fn(async ({ scope: identity, query, domains, maxResults }) => {
      expect(identity).toEqual(scope);
      expect(query).toBe('norms');
      expect(domains).toEqual(['standards.example']);
      expect(maxResults).toBe(1);
      return {
        status: 'ok' as const,
        sources: [
          {
            title: 'Applicable standard',
            url: 'https://standards.example/norm',
            snippet: 'scope and revision',
          },
          { url: 'https://standards.example/norm' },
          { url: 'https://competitor.example/features' },
        ],
      };
    });
    const result = await researchService({ searchProvider: provider }).search({
      query: ' norms ',
      maxResults: 1,
      domains: ['standards.example'],
    });
    expect(result).toEqual({
      status: 'ok',
      query: 'norms',
      sources: [
        {
          title: 'Applicable standard',
          url: 'https://standards.example/norm',
          snippet: 'scope and revision',
        },
      ],
    });
    expect(provider).toHaveBeenCalledTimes(1);
  });

  it('projects bounded search citations without forwarding provider payloads', async () => {
    const service = researchService({
      searchProvider: async () => ({
        status: 'ok',
        sources: [
          {
            url: 'https://standards.example/norm',
            title: 't'.repeat(1_000),
            snippet: 's'.repeat(10_000),
            rawProviderBody: 'must not become a tool result',
          } as never,
        ],
      }),
    });
    const result = await service.search({ query: 'norms' });
    expect(result.status).toBe('ok');
    const source = result.sources[0]!;
    expect(source.title!.length).toBeLessThanOrEqual(512);
    expect(source.snippet!.length).toBeLessThanOrEqual(2_000);
    expect(source).not.toHaveProperty('rawProviderBody');
  });
});

function researchService(
  options: Partial<NodeResearchSourceOptions> = {},
): NodeResearchSourceService {
  return new NodeResearchSourceService({ scope, network: { resolveHost: publicHost }, ...options });
}

async function publicHost(): Promise<string[]> {
  return ['93.184.216.34'];
}

function fetchedText(url: string, markdown: string): Extract<WebFetchResult, { type: 'content' }> {
  return {
    type: 'content',
    url,
    finalUrl: url,
    status: 200,
    statusText: 'OK',
    contentType: 'text/html',
    bytes: Buffer.byteLength(markdown),
    markdown,
  };
}

async function temporaryRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'research-sources-'));
  temporaryDirectories.push(root);
  return root;
}
