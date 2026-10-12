import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import test from 'node:test';
import {
  createLocodeResearchSourceService,
  createLocodeResearchSourceServiceFromEnv,
} from '../src/researchSourceService.js';

const scope = {
  applicationId: 'app-a',
  topUnit: 'tenant-a',
  sessionId: 'session-a',
  ownerFingerprint: 'a'.repeat(64),
};

test('research assembly uses native file ACLs and host credentials for both metadata and bytes', async () => {
  const calls: Array<{ url: URL; headers: Headers; init: RequestInit | undefined }> = [];
  const service = createLocodeResearchSourceService({
    scope,
    platformBackend: {
      baseUrl: 'https://locode.example',
      apiPrefix: '/apis/locode',
      auth: { kind: 'session', token: 'fixture-session-credential' },
      fetchImpl: async (request, init) => {
        const url = new URL(String(request));
        calls.push({ url, headers: new Headers(init?.headers), init });
        if (url.pathname.endsWith('/info/file/file-a')) {
          return json({
            code: 0,
            data: { fileId: 'file-a', fileName: 'requirements.txt', mimeType: 'text/plain' },
          });
        }
        assert.equal(url.pathname, '/apis/locode/file/download/file/file-a');
        return new Response('Authorized native file material', {
          headers: { 'content-type': 'text/plain' },
        });
      },
    },
  });
  const receipt = await service.extract({ kind: 'platform-file', fileId: 'file-a' });
  assert.equal(receipt.uri, 'locode-file://file/file-a');
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.equal(call.headers.get('x-auth-token'), 'fixture-session-credential');
    assert.equal(call.headers.get('X-Locode-Application-Id'), scope.applicationId);
    assert.equal(call.headers.get('X-Locode-Reference-Kind'), 'resource');
    assert.equal(call.init?.redirect, 'manual');
  }
  assert.equal(
    (await service.read({ sourceId: receipt.sourceId })).content,
    'Authorized native file material',
  );
  assert.ok(!JSON.stringify(receipt).includes('fixture-session-credential'));
});

test('research assembly preserves native metadata denial and never downloads a denied file', async () => {
  let calls = 0;
  const service = createLocodeResearchSourceService({
    scope,
    platformBackend: {
      baseUrl: 'https://locode.example',
      auth: { kind: 'bearer', token: 'fixture-bearer-credential' },
      fetchImpl: async (_request, init) => {
        calls += 1;
        assert.equal(
          new Headers(init?.headers).get('authorization'),
          'Bearer fixture-bearer-credential',
        );
        return json({ code: 403, message: 'File access denied' });
      },
    },
  });
  await assert.rejects(service.extract({ kind: 'platform-file', fileId: 'denied-file' }), {
    code: 'RESEARCH_FILE_UNAVAILABLE',
  });
  assert.equal(calls, 1);
});

test('research assembly rejects metadata identity mismatch before downloading', async () => {
  let calls = 0;
  const service = createLocodeResearchSourceService({
    scope,
    platformBackend: {
      baseUrl: 'https://locode.example',
      auth: { kind: 'session', token: 'fixture' },
      fetchImpl: async () => {
        calls += 1;
        return json({ code: 0, data: { fileId: 'another-file', fileName: 'material.txt' } });
      },
    },
  });
  await assert.rejects(service.extract({ kind: 'platform-file', fileId: 'file-a' }), {
    code: 'RESEARCH_FILE_UNAVAILABLE',
  });
  assert.equal(calls, 1);
});

test('native downloads reject HTTP or business denial and refuse credential-bearing redirects', async () => {
  for (const denied of [
    new Response('Denied', { status: 403 }),
    json({ code: 403, message: 'File download denied' }),
    new Response(null, { status: 302, headers: { location: 'https://another.example/private' } }),
  ]) {
    const service = createLocodeResearchSourceService({
      scope,
      platformBackend: {
        baseUrl: 'https://locode.example',
        auth: { kind: 'session', token: 'fixture' },
        fetchImpl: async (request) =>
          String(request).includes('/info/file/')
            ? json({ code: 0, data: { fileName: 'material.txt', mimeType: 'text/plain' } })
            : denied,
      },
    });
    await assert.rejects(service.extract({ kind: 'platform-file', fileId: 'file-a' }), {
      code: 'RESEARCH_FILE_UNAVAILABLE',
    });
  }
});

test('native downloads enforce declared and streamed material size budgets', async () => {
  for (const headers of [{ 'content-length': '4' }, {}]) {
    const service = createLocodeResearchSourceService({
      scope,
      maxInputBytes: 3,
      platformBackend: {
        baseUrl: 'https://locode.example',
        auth: { kind: 'session', token: 'fixture' },
        fetchImpl: async (request) =>
          String(request).includes('/info/file/')
            ? json({ code: 0, data: { fileName: 'material.txt' } })
            : new Response('four', { headers }),
      },
    });
    await assert.rejects(service.extract({ kind: 'platform-file', fileId: 'file-a' }), {
      code: 'RESEARCH_SOURCE_LIMIT',
    });
  }
});

test('research env assembly never inherits the artifact root and explicitly reports unconfigured search', async () => {
  const env = { LOCODE_MCP_LOCAL_ARTIFACT_ROOT: 'D:/fixture-artifact-root' };
  const service = createLocodeResearchSourceServiceFromEnv(scope, {}, env);
  await assert.rejects(service.extract({ kind: 'local', path: 'material.txt' }), {
    code: 'RESEARCH_LOCAL_DISABLED',
  });
  assert.equal((await service.search({ query: 'applicable standards' })).status, 'not_configured');
  await assert.rejects(service.extract({ kind: 'platform-file', fileId: 'file-a' }), {
    code: 'RESEARCH_FILE_UNAVAILABLE',
  });
});

test('research env assembly reuses full model-free web fetch and existing byte budgets', async (t) => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  t.mock.method(
    globalThis,
    'fetch',
    async (request: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(request), init });
      return new Response('<h1>Norm</h1><p>Complete material body</p>', {
        headers: { 'content-type': 'text/html' },
      });
    },
  );
  const providers = { network: { resolveHost: async () => ['93.184.216.34'] } };
  const service = createLocodeResearchSourceServiceFromEnv(scope, providers, {
    WEB_FETCH_TIMEOUT_MS: '2000',
    WEB_FETCH_MAX_BYTES: '100',
    WEB_FETCH_MAX_MARKDOWN_CHARS: '3',
    AI_PROVIDER: 'must-not-create-model',
    MODEL_WEB_SEARCH: 'auto',
  });
  const receipt = await service.fetch({ url: 'https://standards.example/norm' });
  if ('type' in receipt) throw new Error('Expected research receipt');
  assert.ok(
    (await service.read({ sourceId: receipt.sourceId })).content.includes('Complete material body'),
  );
  assert.equal((await service.search({ query: 'standards' })).status, 'not_configured');
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.init?.redirect, 'manual');
  const tooSmall = createLocodeResearchSourceServiceFromEnv(scope, providers, {
    WEB_FETCH_MAX_BYTES: '3',
  });
  await assert.rejects(tooSmall.fetch({ url: 'https://standards.example/norm' }), {
    code: 'RESEARCH_FETCH_FAILED',
  });
});

test('research env fetch reads only client-owned document bytes and rejects corrupt PDF extraction', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response('%PDF-1.4\nBroken PDF', { headers: { 'content-type': 'application/pdf' } }),
  );
  const service = createLocodeResearchSourceServiceFromEnv(
    scope,
    { network: { resolveHost: async () => ['93.184.216.34'] } },
    {},
  );
  await assert.rejects(service.fetch({ url: 'https://standards.example/norm.pdf' }), {
    code: 'RESEARCH_EXTRACTION_FAILED',
  });
});

test('research env fetch extracts an actual PDF from owned bytes and preserves complete paginated text', async (t) => {
  const pdf = pdfBytes('Actual fetched research PDF text');
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls += 1;
    return new Response(pdf, { headers: { 'content-type': 'application/pdf' } });
  });
  const service = createLocodeResearchSourceServiceFromEnv(
    scope,
    { network: { resolveHost: async () => ['93.184.216.34'] }, maxPageChars: 10 },
    {},
  );
  const receipt = await service.fetch({ url: 'https://standards.example/norm.pdf' });
  if ('type' in receipt) throw new Error('Expected research receipt');
  let content = '';
  let cursor: string | undefined;
  do {
    const page = await service.read({ sourceId: receipt.sourceId, ...(cursor ? { cursor } : {}) });
    content += page.content;
    cursor = page.nextCursor;
  } while (cursor);
  assert.ok(content.includes('Actual fetched research PDF text'));
  assert.equal(content.length, receipt.totalChars);
  const cached = await service.fetch({ url: 'https://standards.example/norm.pdf' });
  if ('type' in cached) throw new Error('Expected research receipt');
  assert.equal(cached.contentHash, receipt.contentHash);
  assert.equal(calls, 1);
  assert.ok(!JSON.stringify(receipt).includes('persistedPath'));
});

test('research env fetch honors the existing timeout without constructing a model', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (_request: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('Fixture fetch timeout')), {
          once: true,
        });
      }),
  );
  const service = createLocodeResearchSourceServiceFromEnv(
    scope,
    { network: { resolveHost: async () => ['93.184.216.34'] } },
    { WEB_FETCH_TIMEOUT_MS: '5' },
  );
  await assert.rejects(service.fetch({ url: 'https://standards.example/norm' }), {
    code: 'RESEARCH_FETCH_FAILED',
    message: 'Research fetch failed: Fixture fetch timeout',
  });
});

test('research env fetch rejects invalid existing budget configuration', () => {
  for (const key of [
    'WEB_FETCH_TIMEOUT_MS',
    'WEB_FETCH_MAX_BYTES',
    'WEB_FETCH_MAX_MARKDOWN_CHARS',
  ]) {
    assert.throws(() => createLocodeResearchSourceServiceFromEnv(scope, {}, { [key]: '-1' }), {
      code: 'RESEARCH_INPUT_INVALID',
    });
  }
});

test('research env assembly uses only an explicitly configured independent material root', async () => {
  const root = await mkdtemp(join(tmpdir(), 'research-assembly-'));
  try {
    await writeFile(join(root, 'material.txt'), 'Independent research material root');
    const service = createLocodeResearchSourceServiceFromEnv(
      scope,
      {},
      {
        LOCODE_MCP_RESEARCH_ROOT: root,
        LOCODE_MCP_LOCAL_ARTIFACT_ROOT: 'D:/unrelated-artifact-root',
      },
    );
    const receipt = await service.extract({ kind: 'local', path: 'material.txt' });
    assert.equal(
      (await service.read({ sourceId: receipt.sourceId })).content,
      'Independent research material root',
    );
    const restarted = createLocodeResearchSourceServiceFromEnv(
      scope,
      {},
      { LOCODE_MCP_RESEARCH_ROOT: root },
    );
    await assert.rejects(restarted.read({ sourceId: receipt.sourceId }), {
      code: 'RESEARCH_SOURCE_NOT_FOUND',
    });
  } finally {
    assert.ok(resolve(root).startsWith(`${resolve(tmpdir())}${sep}`));
    assert.ok(basename(root).startsWith('research-assembly-'));
    await rm(root, { recursive: true, force: true });
  }
});

test('research assembly uses injected providers without rebuilding or inheriting a model configuration', async () => {
  let calls = 0;
  const service = createLocodeResearchSourceServiceFromEnv(
    scope,
    {
      searchProvider: async ({ scope: identity, query }) => {
        calls += 1;
        assert.deepEqual(identity, scope);
        assert.equal(query, 'norms');
        return {
          status: 'ok',
          sources: [{ url: 'https://standards.example/norm', title: 'Norm source' }],
        };
      },
      platformFileReader: async () => ({
        bytes: new TextEncoder().encode('Explicit reader'),
        name: 'material.txt',
      }),
    },
    { MODEL_WEB_SEARCH: 'auto', AI_PROVIDER: 'unused-provider', LOCODE_AUTH_MODE: 'not-used' },
  );
  assert.equal((await service.search({ query: 'norms' })).status, 'ok');
  assert.equal(calls, 1);
  const receipt = await service.extract({ kind: 'platform-file', fileId: 'file-a' });
  assert.equal((await service.read({ sourceId: receipt.sourceId })).content, 'Explicit reader');
});

function json(payload: unknown): Response {
  return new Response(JSON.stringify(payload), { headers: { 'content-type': 'application/json' } });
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
