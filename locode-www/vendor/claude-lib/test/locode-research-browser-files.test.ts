import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { app } from '../apps/web-api/src/server.js';
import { createLocodeBrowserResearchSourceService } from '../packages/locode-bridge/src/locodeResearchSourceService.js';
import { createLocodeResearchPlatformFileReader } from '../packages/locode-mcp/src/researchPlatformFiles.js';
import { createProxyWebFetchServiceFactory } from '../packages/web/src/proxyWebFetch.js';
import { ClaudeWebDatabase } from '../packages/web/src/database.js';
import { createIndexedDbAttachmentServiceFactory } from '../packages/web/src/attachments.js';
import { createIndexedDbWorkspaceAdapter } from '../packages/web/src/workspace.js';
import type { ModelAdapter, WebFetchResult } from '../packages/core/src/browser.js';

const scope = {
  applicationId: 'app-a',
  topUnit: 'tenant-a',
  sessionId: 'session-a',
  ownerFingerprint: 'a'.repeat(64),
};
const databases: ClaudeWebDatabase[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  for (const db of databases.splice(0)) {
    db.close();
    await db.delete();
  }
});

describe('browser research authenticated files and owned binary proxy', () => {
  it('extracts a real PDF from the actual proxy response and existing server extractor without a model', async () => {
    const bytes = pdfBytes('Actual fetched research PDF');
    const model = vi.fn(async function* () {
      throw new Error('Must not use a model');
    });
    const factory = createProxyWebFetchServiceFactory({
      fetchEndpoint: '/fixture-fetch',
      includeDocumentBytes: true,
    });
    const fetchService = factory({ modelAdapter: { stream: model } as unknown as ModelAdapter });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (url === '/fixture-fetch') return app.request('/api/agent/webfetch/fetch', init);
      if (String(url).includes('/fixture-extract?'))
        return app.request(
          String(url).replace('/fixture-extract', '/api/agent/attachments/extract-text'),
          init,
        );
      expect(String(url)).toBe('https://standards.example/norm.pdf');
      expect(new Headers(init?.headers).has('x-auth-token')).toBe(false);
      return new Response(bytes, { headers: { 'content-type': 'application/pdf' } });
    });
    const result = await fetchService.fetch('https://standards.example/norm.pdf');
    expect(result.type).toBe('content');
    expect(result).not.toHaveProperty('documentBytesBase64');
    if (result.type !== 'content') throw new Error('Expected content');
    expect(result.markdown).toBe('');
    expect(fetchService.readFetchedBytes(result, bytes.length)).toEqual(bytes);
    expect(() => fetchService.readFetchedBytes({ ...result }, bytes.length)).toThrow(
      'exact response',
    );
    const copy = fetchService.readFetchedBytes(result, bytes.length);
    copy[0] = 0;
    expect(fetchService.readFetchedBytes(result, bytes.length)[0]).toBe(bytes[0]);
    const options = await attachments();
    const service = createLocodeBrowserResearchSourceService({
      scope,
      ...options,
      fetchService,
      readFetchedDocument: async ({ result, maxBytes }) => ({
        bytes: fetchService.readFetchedBytes(result, maxBytes),
        name: 'norm.pdf',
        mimeType: result.contentType,
      }),
    });
    const receipt = await service.fetch({ url: 'https://standards.example/norm.pdf' });
    if ('type' in receipt) throw new Error('Expected receipt');
    expect((await service.read({ sourceId: receipt.sourceId })).content).toContain(
      'Actual fetched research PDF',
    );
    expect(model).not.toHaveBeenCalled();
  });

  it('keeps document bytes opt-in and verifies MIME, exact size, base64 and accessor budgets', async () => {
    const content = {
      type: 'content',
      url: 'https://standards.example/norm.pdf',
      finalUrl: 'https://standards.example/norm.pdf',
      status: 200,
      statusText: 'OK',
      contentType: 'application/pdf',
      bytes: 3,
      markdown: '',
      documentBytesBase64: 'AQID',
    };
    const fetcher = vi.spyOn(globalThis, 'fetch');
    const enabled = createProxyWebFetchServiceFactory({
      includeDocumentBytes: true,
      maxContentBytes: 3,
    })({ modelAdapter: {} as ModelAdapter });
    for (const bad of [
      { ...content, contentType: 'application/octet-stream' },
      { ...content, bytes: 4 },
      { ...content, documentBytesBase64: 'invalid' },
      { ...content, documentBytesBase64: 'AQIDBA==' },
    ]) {
      fetcher.mockResolvedValueOnce(Response.json(bad));
      await expect(enabled.fetch(content.url)).rejects.toThrow('document bytes');
    }
    fetcher.mockResolvedValueOnce(Response.json(content));
    const result = await enabled.fetch(content.url);
    expect(JSON.parse(fetcher.mock.calls.at(-1)![1]!.body as string)).toMatchObject({
      includeDocumentBytes: true,
    });
    expect(() =>
      enabled.readFetchedBytes(result as Extract<WebFetchResult, { type: 'content' }>, 2),
    ).toThrow('exact response');
    const ordinary = createProxyWebFetchServiceFactory()({ modelAdapter: {} as ModelAdapter });
    fetcher.mockResolvedValueOnce(Response.json({ ...content, documentBytesBase64: undefined }));
    const plainResult = await ordinary.fetch(content.url);
    expect(JSON.parse(fetcher.mock.calls.at(-1)![1]!.body as string)).not.toHaveProperty(
      'includeDocumentBytes',
    );
    expect(() =>
      ordinary.readFetchedBytes(plainResult as Extract<WebFetchResult, { type: 'content' }>, 3),
    ).toThrow('exact response');
  });

  it('rejects corrupt proxy-owned PDF bytes through the actual server extractor', async () => {
    const fetchService = createProxyWebFetchServiceFactory({
      fetchEndpoint: '/fixture-fetch',
      includeDocumentBytes: true,
    })({ modelAdapter: {} as ModelAdapter });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (url === '/fixture-fetch') return app.request('/api/agent/webfetch/fetch', init);
      if (String(url).includes('/fixture-extract?'))
        return app.request(
          String(url).replace('/fixture-extract', '/api/agent/attachments/extract-text'),
          init,
        );
      return new Response(new Uint8Array([1, 2, 3]), {
        headers: { 'content-type': 'application/pdf' },
      });
    });
    const service = createLocodeBrowserResearchSourceService({
      scope,
      ...(await attachments()),
      fetchService,
      readFetchedDocument: async ({ result, maxBytes }) => ({
        bytes: fetchService.readFetchedBytes(result, maxBytes),
        name: 'broken.pdf',
        mimeType: result.contentType,
      }),
    });
    await expect(
      service.fetch({ url: 'https://standards.example/broken.pdf' }),
    ).rejects.toMatchObject({ code: 'RESEARCH_EXTRACTION_FAILED' });
  });

  it('reads authorized native metadata and exact file bytes through the same browser-safe platform reader', async () => {
    const fileBytes = new TextEncoder().encode('Authorized browser file material');
    const native = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const path = new URL(String(url)).pathname;
      const headers = new Headers(init?.headers);
      expect(headers.get('x-auth-token')).toBe('fixture-login');
      expect(headers.get('X-Locode-Application-Id')).toBe(scope.applicationId);
      expect(init?.credentials).toBe('include');
      expect(init?.redirect).toBe('manual');
      if (path.endsWith('/info/file/selected-file'))
        return Response.json({
          code: 0,
          data: { fileId: 'selected-file', fileName: 'requirements.txt', mimeType: 'text/plain' },
        });
      expect(path).toBe('/apis/locode/file/download/file/selected-file');
      return new Response(fileBytes, { headers: { 'content-type': 'text/plain' } });
    });
    const reader = createLocodeResearchPlatformFileReader({
      baseUrl: 'https://platform.example',
      apiPrefix: '/apis/locode',
      auth: { kind: 'session', token: 'fixture-login' },
      credentials: 'include',
      fetchImpl: native,
    });
    const service = createLocodeBrowserResearchSourceService({
      scope,
      ...(await attachments()),
      platformFileReader: reader,
    });
    const receipt = await service.extract({ kind: 'platform-file', fileId: 'selected-file' });
    expect((await service.read({ sourceId: receipt.sourceId })).content).toBe(
      'Authorized browser file material',
    );
    expect(native).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(receipt)).not.toContain('fixture-login');
  });

  it('preserves native denials, business errors and redirect refusal without a fabricated source', async () => {
    for (const failure of ['metadata', 'redirect', 'business']) {
      let downloads = 0;
      const native = async (url: string | URL | Request) => {
        if (String(url).includes('/info/'))
          return failure === 'metadata'
            ? Response.json({ code: 403, message: 'Denied' })
            : Response.json({ code: 0, data: { fileId: 'file', fileName: 'notes.txt' } });
        downloads += 1;
        return failure === 'redirect'
          ? new Response(null, { status: 302, headers: { location: 'https://other.example/file' } })
          : Response.json({ code: 403, message: 'Denied' });
      };
      const reader = createLocodeResearchPlatformFileReader({
        baseUrl: 'https://platform.example',
        auth: { kind: 'session', token: 'fixture-login' },
        fetchImpl: native,
      });
      const service = createLocodeBrowserResearchSourceService({
        scope,
        ...(await attachments()),
        platformFileReader: reader,
      });
      await expect(
        service.extract({ kind: 'platform-file', fileId: 'file' }),
      ).rejects.toMatchObject({ code: 'RESEARCH_FILE_UNAVAILABLE' });
      expect(downloads).toBe(failure === 'metadata' ? 0 : 1);
    }
  });

  it('retains the actual server byte budget and cross-host redirect evidence in binary mode', async () => {
    vi.stubEnv('WEB_FETCH_MAX_BYTES', '3');
    const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(new Uint8Array([1, 2, 3, 4]), {
        headers: { 'content-type': 'application/pdf' },
      }),
    );
    const oversized = await app.request('/api/agent/webfetch/fetch', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        url: 'https://standards.example/large.pdf',
        includeDocumentBytes: true,
      }),
    });
    expect(oversized.status).toBe(500);
    expect(await oversized.json()).not.toHaveProperty('documentBytesBase64');
    fetcher.mockResolvedValueOnce(
      new Response(null, { status: 302, headers: { location: 'https://other.example/norm.pdf' } }),
    );
    const redirected = await app.request('/api/agent/webfetch/fetch', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        url: 'https://standards.example/norm.pdf',
        includeDocumentBytes: true,
      }),
    });
    expect(await redirected.json()).toMatchObject({
      type: 'redirect',
      redirectUrl: 'https://other.example/norm.pdf',
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

async function attachments() {
  const db = new ClaudeWebDatabase(`research-files-${crypto.randomUUID()}`);
  databases.push(db);
  const now = new Date().toISOString();
  await db.sessions.put({
    sessionId: scope.sessionId,
    createdAt: now,
    updatedAt: now,
    messages: [],
    messageCount: 0,
    metadata: { researchOwnerFingerprint: scope.ownerFingerprint },
  });
  const workspace = createIndexedDbWorkspaceAdapter({ db });
  return {
    attachmentService: await createIndexedDbAttachmentServiceFactory({
      db,
      serverExtractionEndpoint: '/fixture-extract',
    })({
      sessionId: scope.sessionId,
      cwd: workspace.cwd(),
      currentDirectory: workspace.cwd(),
      workspace,
    }),
    getSessionOwnerFingerprint: async () =>
      (await db.sessions.get(scope.sessionId))?.metadata?.researchOwnerFingerprint as
        | string
        | undefined,
  };
}
function pdfBytes(text: string): Uint8Array {
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET\n`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const start = pdf.length;
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`)
    .join('')}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}
