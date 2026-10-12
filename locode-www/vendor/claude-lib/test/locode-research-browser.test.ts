import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLocodeBrowserResearchSourceService } from '../packages/locode-bridge/src/locodeResearchSourceService.js';
import { ClaudeWebDatabase } from '../packages/web/src/database.js';
import { createIndexedDbStorageAdapter } from '../packages/web/src/storage.js';
import { createIndexedDbWorkspaceAdapter } from '../packages/web/src/workspace.js';
import { createIndexedDbAttachmentServiceFactory } from '../packages/web/src/attachments.js';
import { createProxyWebFetchServiceFactory } from '../packages/web/src/proxyWebFetch.js';
import { extractAttachmentText } from '../packages/node/src/runtime/attachmentExtractors.js';
import type { ModelAdapter } from '../packages/core/src/adapters/types.js';
import type { ResearchSourceService } from '../packages/core/src/runtime/researchSources.js';

const scope = {
  applicationId: 'app-a',
  topUnit: 'tenant-a',
  sessionId: 'session-a',
  ownerFingerprint: 'a'.repeat(64),
};
const databases: ClaudeWebDatabase[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  const all = databases.splice(0);
  for (const db of all) db.close();
  for (const db of new Map(all.map((db) => [db.name, db])).values()) await db.delete();
});

describe('browser research reuses configured host services', () => {
  it('imports full attachment content rather than model summaries, restores IndexedDB source pages and cleans with the session', async () => {
    const db = database();
    const attachments = await attachmentService(db, false);
    const content = `${'Long requirement '.repeat(500)}\n😀Last requirement`;
    const selected = await attachments.prepare('Original user request', [
      { type: 'document', name: 'requirements.txt', data: new TextEncoder().encode(content) },
    ]);
    expect(selected.text.length).toBeLessThan(content.length);
    const service = createLocodeBrowserResearchSourceService({
      scope,
      storage: createIndexedDbStorageAdapter({ db }),
      attachmentService: attachments,
      getSessionOwnerFingerprint: ownerReader(db),
      maxPageChars: 997,
    });
    const receipt = await service.extract({
      kind: 'attachment',
      attachmentId: selected.records[0]!.id,
    });
    expect(receipt.totalChars).toBe(content.length);
    expect(await fullText(service, receipt.sourceId)).toBe(content);
    const page = await service.read({ sourceId: receipt.sourceId });
    const name = db.name;
    db.close();
    const reopened = database(name);
    const restored = createLocodeBrowserResearchSourceService({
      scope,
      storage: createIndexedDbStorageAdapter({ db: reopened }),
      maxPageChars: 997,
    });
    expect(
      (
        await restored.read({
          sourceId: receipt.sourceId,
          cursor: page.nextCursor,
          expectedHash: receipt.contentHash,
        })
      ).startOffset,
    ).toBe(page.endOffset);
    expect(await fullText(restored, receipt.sourceId)).toBe(content);
    expect(await reopened.agentMetadata.count()).toBe(1);
    expect(await reopened.sessions.count()).toBe(1);
    await reopened.deleteSessionTree(scope.sessionId);
    await expect(restored.read({ sourceId: receipt.sourceId })).rejects.toMatchObject({
      code: 'RESEARCH_SOURCE_NOT_FOUND',
    });
  });

  it('refuses guessed attachment IDs from other sessions or a wrongly bound attachment reader', async () => {
    const db = database();
    const foreign = await attachmentService(db, false, 'foreign-session');
    const own = await attachmentService(db, false);
    const prepared = await foreign.prepare('', [
      {
        type: 'document',
        name: 'private.txt',
        data: new TextEncoder().encode('Foreign session material'),
      },
    ]);
    for (const attachmentService of [own, foreign]) {
      const service = createLocodeBrowserResearchSourceService({
        scope,
        attachmentService,
        getSessionOwnerFingerprint: ownerReader(db),
      });
      await expect(
        service.extract({ kind: 'attachment', attachmentId: prepared.records[0]!.id }),
      ).rejects.toMatchObject({ code: 'RESEARCH_FILE_UNAVAILABLE' });
    }
  });

  it('keeps sourceIds private to app, tenant and session when using shared host storage', async () => {
    const storage = createIndexedDbStorageAdapter({ db: database() });
    const service = createLocodeBrowserResearchSourceService({ scope, storage });
    const receipt = await service.extract({ kind: 'text', text: 'Application source' });
    for (const identity of [
      { ...scope, applicationId: 'other' },
      { ...scope, topUnit: 'other' },
      { ...scope, sessionId: 'other' },
      { ...scope, ownerFingerprint: 'b'.repeat(64) },
    ]) {
      await expect(
        createLocodeBrowserResearchSourceService({ scope: identity, storage }).read({
          sourceId: receipt.sourceId,
        }),
      ).rejects.toMatchObject({ code: 'RESEARCH_SOURCE_NOT_FOUND' });
    }
  });

  it('rejects unowned and other-user session attachments without claiming existing records', async () => {
    const db = database();
    const attachments = await attachmentService(db, false);
    const prepared = await attachments.prepare('', [
      {
        type: 'document',
        name: 'private.txt',
        data: new TextEncoder().encode('Owner private material'),
      },
    ]);
    const service = createLocodeBrowserResearchSourceService({
      scope,
      attachmentService: attachments,
      getSessionOwnerFingerprint: ownerReader(db),
    });
    for (const fingerprint of [undefined, 'b'.repeat(64)]) {
      await db.sessions.update(scope.sessionId, {
        metadata: fingerprint ? { researchOwnerFingerprint: fingerprint } : {},
      });
      await expect(
        service.extract({ kind: 'attachment', attachmentId: prepared.records[0]!.id }),
      ).rejects.toMatchObject({ code: 'RESEARCH_FILE_UNAVAILABLE' });
      await expect(
        service.extract({ kind: 'upload', name: 'new.txt', bytes: new Uint8Array([65]) }),
      ).rejects.toMatchObject({ code: 'RESEARCH_FILE_UNAVAILABLE' });
      expect((await db.sessions.get(scope.sessionId))?.metadata?.researchOwnerFingerprint).toBe(
        fingerprint,
      );
    }
    await db.sessions.update(scope.sessionId, {
      metadata: { researchOwnerFingerprint: scope.ownerFingerprint },
    });
    const receipt = await service.extract({
      kind: 'attachment',
      attachmentId: prepared.records[0]!.id,
    });
    expect(await fullText(service, receipt.sourceId)).toBe('Owner private material');
    await expect(
      createLocodeBrowserResearchSourceService({ scope, attachmentService: attachments }).extract({
        kind: 'attachment',
        attachmentId: prepared.records[0]!.id,
      }),
    ).rejects.toMatchObject({ code: 'RESEARCH_FILE_UNAVAILABLE' });
  });

  it('uses the real existing PDF extractor through the configured server route', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const parsed = new URL(String(url));
      expect(parsed.pathname).toBe('/configured-extractor');
      return json(
        await extractAttachmentText(
          Buffer.from(init!.body as ArrayBuffer),
          parsed.searchParams.get('name')!,
          parsed.searchParams.get('mimeType')!,
        ),
      );
    });
    const db = database();
    const attachments = await attachmentService(db, '/configured-extractor');
    const service = createLocodeBrowserResearchSourceService({
      scope,
      attachmentService: attachments,
      getSessionOwnerFingerprint: ownerReader(db),
    });
    const receipt = await service.extract({
      kind: 'upload',
      name: 'requirements.pdf',
      bytes: pdfBytes('Actual browser research PDF'),
    });
    expect(await fullText(service, receipt.sourceId)).toContain('Actual browser research PDF');
  });

  it('preserves configured DOC extraction and explicit missing, empty or failed extractor results', async () => {
    const db = database();
    const attachments = await attachmentService(db, '/configured-extractor');
    const service = createLocodeBrowserResearchSourceService({
      scope,
      attachmentService: attachments,
      getSessionOwnerFingerprint: ownerReader(db),
    });
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json({ extracted: true, text: 'Configured DOC material' }));
    const receipt = await service.extract({
      kind: 'upload',
      name: 'requirements.doc',
      bytes: new Uint8Array([1, 2, 3]),
    });
    expect(await fullText(service, receipt.sourceId)).toBe('Configured DOC material');
    fetcher.mockImplementation(async () => json({ extracted: true, text: '  ' }));
    await expect(
      service.extract({ kind: 'upload', name: 'empty.pdf', bytes: new Uint8Array([4]) }),
    ).rejects.toMatchObject({
      code: 'RESEARCH_EXTRACTION_FAILED',
      message: expect.stringContaining('No text content'),
    });
    fetcher.mockImplementation(async () =>
      json({ extracted: false, text: '', error: 'Corrupt PDF' }, 422),
    );
    await expect(
      service.extract({ kind: 'upload', name: 'bad.pdf', bytes: new Uint8Array([5]) }),
    ).rejects.toMatchObject({
      code: 'RESEARCH_EXTRACTION_FAILED',
      message: expect.stringContaining('Corrupt PDF'),
    });
    const withoutDb = database();
    const without = createLocodeBrowserResearchSourceService({
      scope,
      attachmentService: await attachmentService(withoutDb, false),
      getSessionOwnerFingerprint: ownerReader(withoutDb),
    });
    await expect(
      without.extract({ kind: 'upload', name: 'unsupported.pdf', bytes: new Uint8Array([6]) }),
    ).rejects.toMatchObject({
      code: 'RESEARCH_EXTRACTION_FAILED',
      message: expect.stringContaining('requires the web-api extraction endpoint'),
    });
  });

  it('requires trusted platform file access and forwards frozen constructor identity and byte budget', async () => {
    const identity = { ...scope };
    const db = database();
    const reader = vi.fn(async (input) => {
      expect(input.scope).toEqual(scope);
      expect(Object.isFrozen(input.scope)).toBe(true);
      expect(input.maxBytes).toBe(100);
      return {
        name: 'platform.txt',
        bytes: new TextEncoder().encode('Authorized platform material'),
      };
    });
    const service = createLocodeBrowserResearchSourceService({
      scope: identity,
      maxInputBytes: 100,
      platformFileReader: reader,
      attachmentService: await attachmentService(db, false),
      getSessionOwnerFingerprint: ownerReader(db),
    });
    identity.topUnit = 'mutated-after-construction';
    const receipt = await service.extract({ kind: 'platform-file', fileId: 'selected-file' });
    expect(receipt.uri).toBe('locode-file://file/selected-file');
    expect(await fullText(service, receipt.sourceId)).toBe('Authorized platform material');
    await expect(
      createLocodeBrowserResearchSourceService({ scope }).extract({
        kind: 'platform-file',
        fileId: 'guessed-file',
      }),
    ).rejects.toMatchObject({ code: 'RESEARCH_FILE_UNAVAILABLE' });
    await expect(service.extract({ kind: 'local', path: '../private.txt' })).rejects.toMatchObject({
      code: 'RESEARCH_LOCAL_DISABLED',
    });
  });

  it('uses the existing web proxy without model application and refuses unsupported binary or hidden cross-host following', async () => {
    const apply = vi.fn(async function* () {
      throw new Error('Research must not call model');
    });
    const factory = createProxyWebFetchServiceFactory({
      fetchEndpoint: '/configured-web-fetch',
      applyEndpoint: '/must-not-apply',
    });
    const fetchService = factory({ modelAdapter: { stream: apply } as unknown as ModelAdapter });
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      expect(url).toBe('/configured-web-fetch');
      const requested = JSON.parse(init!.body as string).url as string;
      if (requested.endsWith('/redirect'))
        return json({
          type: 'redirect',
          originalUrl: requested,
          redirectUrl: 'https://other.example/norm',
          status: 302,
          statusText: 'Found',
        });
      return json({
        type: 'content',
        url: requested,
        finalUrl: requested.endsWith('/hidden') ? 'https://other.example/norm' : requested,
        status: 200,
        statusText: 'OK',
        contentType: requested.endsWith('.pdf') ? 'application/pdf' : 'text/markdown',
        bytes: 12,
        markdown: 'Complete fetched source',
      });
    });
    const service = createLocodeBrowserResearchSourceService({ scope, fetchService });
    const receipt = await service.fetch({ url: 'https://standards.example/norm' });
    if ('type' in receipt) throw new Error('Expected source');
    expect(await fullText(service, receipt.sourceId)).toBe('Complete fetched source');
    expect(await service.fetch({ url: 'https://standards.example/redirect' })).toMatchObject({
      type: 'redirect',
      requiresExplicitFollow: true,
    });
    await expect(
      service.fetch({ url: 'https://standards.example/norm.pdf' }),
    ).rejects.toMatchObject({ code: 'RESEARCH_FETCH_UNSUPPORTED' });
    await expect(service.fetch({ url: 'https://standards.example/hidden' })).rejects.toMatchObject({
      code: 'RESEARCH_FETCH_BLOCKED',
    });
    for (const url of [
      'http://127.0.0.1/private',
      'http://169.254.169.254/private',
      'https://user:pass@standards.example/private',
    ]) {
      await expect(service.fetch({ url })).rejects.toMatchObject({
        code: 'RESEARCH_FETCH_BLOCKED',
      });
    }
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(apply).not.toHaveBeenCalled();
  });

  it('keeps unconfigured, unsupported, empty and failed search distinct without constructing a model', async () => {
    expect(
      (await createLocodeBrowserResearchSourceService({ scope }).search({ query: 'norms' })).status,
    ).toBe('not_configured');
    for (const [searchProvider, status] of [
      [
        async () => ({
          status: 'unsupported' as const,
          reason: 'Provider has no search capability',
        }),
        'unsupported',
      ],
      [async () => ({ status: 'ok' as const, sources: [] }), 'empty'],
      [
        async () => {
          throw new Error('Provider unavailable');
        },
        'failed',
      ],
    ] as const) {
      expect(
        (
          await createLocodeBrowserResearchSourceService({ scope, searchProvider }).search({
            query: 'norms',
          })
        ).status,
      ).toBe(status);
    }
    const provider = vi.fn(async () => ({
      status: 'ok' as const,
      sources: [
        {
          url: 'https://standards.example/norm',
          snippet: 's'.repeat(10_000),
          rawPayload: 'Must not leak',
        },
        { url: 'https://elsewhere.example/norm' },
        { url: 'http://127.0.0.1/private' },
      ],
    }));
    const result = await createLocodeBrowserResearchSourceService({
      scope,
      searchProvider: provider,
    }).search({ query: ' norms ', domains: ['standards.example'], maxResults: 1 });
    expect(result.status).toBe('ok');
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0]!.snippet).toHaveLength(2_000);
    expect(result.sources[0]).not.toHaveProperty('rawPayload');
    expect(provider).toHaveBeenCalledWith(
      expect.objectContaining({ scope, query: 'norms', maxResults: 1 }),
    );
  });
});

function database(name = `research-browser-${crypto.randomUUID()}`): ClaudeWebDatabase {
  const db = new ClaudeWebDatabase(name);
  databases.push(db);
  return db;
}
async function attachmentService(
  db: ClaudeWebDatabase,
  serverExtractionEndpoint: string | false,
  sessionId = scope.sessionId,
) {
  if (!(await db.sessions.get(sessionId))) {
    const now = new Date().toISOString();
    await db.sessions.put({
      sessionId,
      createdAt: now,
      updatedAt: now,
      messages: [],
      messageCount: 0,
      metadata: { researchOwnerFingerprint: scope.ownerFingerprint },
    });
  }
  const workspace = createIndexedDbWorkspaceAdapter({ db });
  return createIndexedDbAttachmentServiceFactory({
    db,
    serverExtractionEndpoint,
    maxModelCharsPerAttachment: 20,
    maxModelCharsTotal: 20,
  })({ sessionId, cwd: workspace.cwd(), currentDirectory: workspace.cwd(), workspace });
}
function ownerReader(db: ClaudeWebDatabase) {
  return async () => {
    const fingerprint = (await db.sessions.get(scope.sessionId))?.metadata
      ?.researchOwnerFingerprint;
    return typeof fingerprint === 'string' ? fingerprint : undefined;
  };
}
async function fullText(service: ResearchSourceService, sourceId: string): Promise<string> {
  let text = '';
  let cursor: string | undefined;
  do {
    const page = await service.read({ sourceId, ...(cursor ? { cursor } : {}) });
    text += page.content;
    cursor = page.nextCursor;
  } while (cursor);
  return text;
}
function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}
function pdfBytes(text: string): Uint8Array {
  const content = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET\n`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  pdf += offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`)
    .join('');
  pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}
