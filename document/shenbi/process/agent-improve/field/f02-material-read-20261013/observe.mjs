import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Evidence harness only: all extraction and paging are delegated to production implementations.
// Run from locode-www/vendor/claude-lib with: pnpm exec node --import tsx <absolute observe.mjs>
const evidenceDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(evidenceDir, '../../../../../..');
const vendor = resolve(root, 'locode-www/vendor/claude-lib');
const sourcePath = resolve(vendor, 'packages/node/src/runtime/researchSources.ts');
const { NodeResearchSourceService } = await import(pathToFileURL(sourcePath).href);
const hash = (value) => createHash('sha256').update(value).digest('hex');
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const repoPath = (value) => relative(root, value).replaceAll('\\', '/');
const syntheticScope = {
  applicationId: 'f02-local-evidence-only',
  topUnit: 'f02-synthetic-tenant',
  sessionId: 'f02-production-code-memory-only',
  ownerFingerprint: hash('f02-synthetic-owner-not-a-login-identity'),
};
const service = new NodeResearchSourceService({ scope: syntheticScope, maxPageChars: 4_000 });
const endpoint = 'http://localhost:3100/api/agent/attachments/extract-text';
const requireFromNode = createRequire(sourcePath);
const coreEntry = requireFromNode.resolve('@local/claude-code-agent-core');
const sources = [
  'apps/web-api/src/server.ts',
  'packages/node/src/runtime/attachmentExtractors.ts',
  'packages/node/src/runtime/researchSources.ts',
  'packages/core/src/runtime/researchSourceCatalog.ts',
  'packages/core/src/runtime/researchSources.ts',
  'packages/node/dist/runtime/attachmentExtractors.js',
  'packages/core/dist/runtime/researchSourceCatalog.js',
  'packages/core/dist/runtime/researchSources.js',
  'packages/node/node_modules/pdf-parse/dist/pdf-parse/esm/PDFParse.js',
].map((path) => resolve(vendor, path));
sources.push(coreEntry);
const runtimeObservation = JSON.parse(execFileSync('powershell.exe', [
  '-NoProfile', '-Command',
  "$liveConnection = Get-NetTCPConnection -LocalPort 3100 -State Listen -ErrorAction Stop | Select-Object -First 1; $liveProcess = Get-CimInstance Win32_Process -Filter ('ProcessId = ' + $liveConnection.OwningProcess); $entry = if ($liveProcess.CommandLine -match 'src[\\/]server\\.ts') {'src/server.ts via tsx'} elseif ($liveProcess.CommandLine -match 'dist[\\/]server\\.cjs') {'dist/server.cjs'} else {'unknown entrypoint'}; [pscustomobject]@{port=3100;pid=$liveConnection.OwningProcess;processName=$liveProcess.Name;processCreatedAt=$liveProcess.CreationDate.ToString('o');entrypoint=$entry;repositoryMentioned=($liveProcess.CommandLine -like '*locode-platform*')} | ConvertTo-Json -Compress",
], { encoding: 'utf8' }).trim());

async function fileIdentity(path) {
  const bytes = await readFile(path);
  const info = await stat(path);
  return { path: repoPath(path), bytes: bytes.length, sha256: hash(bytes), modifiedAt: info.mtime.toISOString() };
}

async function httpExtract({ bytes, name, mimeType, missingName = false }) {
  const url = new URL(endpoint);
  if (!missingName) url.searchParams.set('name', name);
  if (mimeType) url.searchParams.set('mimeType', mimeType);
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    body: bytes,
    signal: AbortSignal.timeout(90_000),
  });
  const raw = Buffer.from(await response.arrayBuffer());
  const result = JSON.parse(raw.toString('utf8'));
  return {
    raw,
    result,
    metadata: {
      url: url.href,
      method: 'POST',
      authentication: 'none; pure public extraction endpoint',
      status: response.status,
      contentType: response.headers.get('content-type'),
      responseBytes: raw.length,
      responseBodySha256: hash(raw),
      extracted: result.extracted,
      ...(result.error ? { error: result.error } : {}),
      textCharsUtf16: typeof result.text === 'string' ? result.text.length : null,
      textUtf8Sha256: typeof result.text === 'string' ? hash(Buffer.from(result.text, 'utf8')) : null,
    },
  };
}

async function expectedFailure(label, fn, expectedCode) {
  try {
    await fn();
    throw new Error(`${label}: operation unexpectedly succeeded`);
  } catch (error) {
    assert.equal(error.code, expectedCode, label);
    return { label, code: error.code, message: error.message, expectedCode, verified: true };
  }
}

function extractedPositions(text) {
  // These offsets refer only to the returned text, never to invented OOXML paragraphs/PDF pages.
  const blocks = [...text.matchAll(/\S(?:[\s\S]*?)(?=\n\s*\n|$)/g)].map((match, index) => ({
    extractedBlock: index + 1,
    startOffsetUtf16: match.index,
    endOffsetUtf16: match.index + match[0].length,
    textUtf8Sha256: hash(Buffer.from(match[0], 'utf8')),
    excerpt: match[0].slice(0, 220),
  }));
  const pageMarkers = [...text.matchAll(/--\s*(\d+)\s+of\s+(\d+)\s*--/g)].map((match) => ({
    literal: match[0],
    reportedPage: Number(match[1]),
    reportedTotalPages: Number(match[2]),
    startOffsetUtf16: match.index,
    endOffsetUtf16: match.index + match[0].length,
  }));
  // Installed production PDFParse appends each marker after that page's text (getText).
  const pdfTextRanges = pageMarkers.map((marker, index) => {
    const start = index === 0 ? 0 : pageMarkers[index - 1].endOffsetUtf16;
    const content = text.slice(start, marker.startOffsetUtf16);
    return {
      extractorReportedPage: marker.reportedPage,
      spanStartOffsetUtf16: start,
      spanEndOffsetUtf16: marker.startOffsetUtf16,
      includesExtractorSeparators: true,
      readableCharsExcludingSurroundingWhitespace: content.trim().length,
      emptyExtractedText: !content.trim(),
      excerpt: content.trim().slice(0, 180),
    };
  });
  if (pageMarkers.length) {
    assert.equal(pageMarkers.at(-1).reportedPage, pageMarkers.length);
    for (const [index, marker] of pageMarkers.entries()) {
      assert.equal(marker.reportedPage, index + 1);
      assert.equal(marker.reportedTotalPages, pageMarkers.length);
    }
  }
  return {
    structuralMetadataFromEndpoint: 'unavailable: endpoint returns text/extracted/error only',
    docxPhysicalPages: 'unavailable',
    ooxmlParagraphIds: 'unavailable',
    extractedBlocksAreDerived: true,
    blockDelimiter: 'blank lines in returned text; no claim of original document paragraph IDs',
    blocks,
    pageMarkers,
    pdfTextRanges,
    pdfPagesWithEmptyExtractedText: pdfTextRanges.filter((page) => page.emptyExtractedText).map((page) => page.extractorReportedPage),
    pdfPageMapping: pageMarkers.length ? 'literal markers emitted by production PDF text extractor; no separate parser' : 'unavailable: no literal page markers',
  };
}

const manifest = {
  observedAt: new Date().toISOString(),
  repositoryCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  nodeVersion: process.version,
  scope: syntheticScope,
  coverage: {
    liveHttpExtraction: true,
    productionCodeInMemoryPagination: true,
    userDAuthenticatedSessionBinding: false,
    browserAttachmentWorkflow: false,
    persistentSourceRoundtrip: false,
    requirementsGeneration: false,
    webStandardsOrCompetitorResearch: false,
    f02FullyPassed: false,
    businessWrites: false,
    modelCalls: false,
  },
  hashDefinition: {
    fileSha256: 'SHA-256 of exact input bytes',
    httpResponseBodySha256: 'SHA-256 of exact HTTP JSON response bytes',
    httpTextUtf8Sha256: 'SHA-256 of result.text encoded as UTF-8 without alteration',
    sourceContentHash: 'sha256: + SHA-256 of extracted text after CRLF -> LF normalization, UTF-8 encoded',
    paginationOffsets: 'JavaScript UTF-16 string offsets; end exclusive; host budget 4000, requested limit 20000',
  },
  provenance: {
    sourceEntrypoint: repoPath(sourcePath),
    coreResolvedPackageEntrypoint: repoPath(coreEntry),
    extractorDependencies: {
      mammoth: JSON.parse(await readFile(resolve(vendor, 'packages/node/node_modules/mammoth/package.json'), 'utf8')).version,
      pdfParse: JSON.parse(await readFile(resolve(vendor, 'packages/node/node_modules/pdf-parse/package.json'), 'utf8')).version,
    },
    liveRuntime: {
      ...runtimeObservation,
      packageBoundary: 'web-api imports extractAttachmentText through built Node public package exports',
      observationBasis: 'Get-NetTCPConnection + Win32_Process whitelist; command line/credentials not retained',
      versionProof: 'process predates current commit; exact loaded-module hashes unavailable without restart/instrumentation',
      currentDeploymentClaimed: false,
    },
    files: await Promise.all(sources.map(fileIdentity)),
  },
  materials: [],
  negativeObservations: [],
};

const materials = [
  { key: 'oil-warehouse-word', path: 'document/model-design/test-case-doc/oil-warehouse-mag.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  { key: 'locode-whitepaper-pdf', path: 'document/frontpage/Description/低代码引擎技术白皮书.pdf', mimeType: 'application/pdf' },
];
for (const material of materials) {
  const path = resolve(root, material.path);
  const bytes = await readFile(path);
  const name = basename(path);
  const live = await httpExtract({ bytes, name, mimeType: material.mimeType });
  await writeFile(resolve(evidenceDir, `${material.key}.http-response.json`), live.raw);
  assert.equal(live.metadata.status, 200);
  assert.equal(live.result.extracted, true);
  assert.ok(live.result.text.trim());
  await writeFile(resolve(evidenceDir, `${material.key}.http-text.txt`), live.result.text, 'utf8');
  const receipt = await service.extract({ kind: 'upload', bytes, name, mimeType: material.mimeType });
  const normalized = live.result.text.replace(/\r\n/g, '\n');
  assert.equal(receipt.contentHash, `sha256:${hash(Buffer.from(normalized, 'utf8'))}`);
  assert.equal(receipt.totalChars, normalized.length);
  const pages = [];
  let recovered = '';
  let cursor;
  do {
    const page = await service.read({ sourceId: receipt.sourceId, expectedHash: receipt.contentHash, ...(cursor ? { cursor } : {}), limit: 20_000 });
    assert.equal(page.startOffset, recovered.length);
    assert.equal(page.endOffset, page.startOffset + page.content.length);
    assert.ok(page.content.length <= 4_000);
    assert.equal(page.contentHash, receipt.contentHash);
    assert.equal(page.hasMore, Boolean(page.nextCursor));
    recovered += page.content;
    pages.push({ ordinal: pages.length + 1, startOffset: page.startOffset, endOffset: page.endOffset, chars: page.content.length, textUtf8Sha256: hash(Buffer.from(page.content, 'utf8')), hasMore: page.hasMore, ...(page.nextCursor ? { nextCursor: page.nextCursor } : {}) });
    cursor = page.nextCursor;
  } while (cursor);
  assert.equal(recovered, normalized);
  assert.equal(recovered.length, receipt.totalChars);
  await writeFile(resolve(evidenceDir, `${material.key}.paginated.txt`), recovered, 'utf8');
  const positions = extractedPositions(recovered);
  await writeFile(resolve(evidenceDir, `${material.key}.positions.json`), json(positions), 'utf8');
  manifest.materials.push({ key: material.key, input: await fileIdentity(path), liveHttp: live.metadata, localProductionSource: { receipt, pages, pageCount: pages.length, normalizedHttpTextEqualsConcatenatedPages: true, concatTextUtf8Sha256: hash(Buffer.from(recovered, 'utf8')), derivedBlockCount: positions.blocks.length, literalPdfPageMarkerCount: positions.pageMarkers.length, pdfPagesWithEmptyExtractedText: positions.pdfPagesWithEmptyExtractedText, structuralMetadataAvailable: false } });
  manifest.negativeObservations.push(await expectedFailure(`${material.key}: stale source hash`, () => service.read({ sourceId: receipt.sourceId, expectedHash: 'sha256:' + '0'.repeat(64) }), 'RESEARCH_SOURCE_CHANGED'));
  manifest.negativeObservations.push(await expectedFailure(`${material.key}: invalid cursor`, () => service.read({ sourceId: receipt.sourceId, cursor: 'not-json' }), 'RESEARCH_CURSOR_INVALID'));
  manifest.negativeObservations.push(await expectedFailure(`${material.key}: out-of-range cursor`, () => service.read({ sourceId: receipt.sourceId, cursor: JSON.stringify({ sourceId: receipt.sourceId, contentHash: receipt.contentHash, offset: receipt.totalChars + 1 }) }), 'RESEARCH_CURSOR_INVALID'));
}

for (const material of [
  { key: 'empty-text', bytes: Buffer.alloc(0), name: 'empty.txt', mimeType: 'text/plain', expectedCode: 'RESEARCH_EXTRACTION_EMPTY' },
  { key: 'corrupt-pdf', bytes: Buffer.from('not a PDF document'), name: 'corrupt.pdf', mimeType: 'application/pdf', expectedCode: 'RESEARCH_EXTRACTION_FAILED' },
  { key: 'corrupt-word', bytes: Buffer.from('not a Word document'), name: 'corrupt.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', expectedCode: 'RESEARCH_EXTRACTION_FAILED' },
]) {
  const live = await httpExtract(material);
  await writeFile(resolve(evidenceDir, `${material.key}.http-response.json`), live.raw);
  assert.equal(live.metadata.status, 200);
  assert.equal(live.result.extracted, material.key === 'empty-text');
  assert.equal(live.result.text, '');
  const failure = await expectedFailure(material.key, () => service.extract({ kind: 'upload', bytes: material.bytes, name: material.name, mimeType: material.mimeType }), material.expectedCode);
  manifest.negativeObservations.push({ label: material.key, inputBytes: material.bytes.length, inputSha256: hash(material.bytes), liveHttp: live.metadata, productionSource: failure });
}
const missingName = await httpExtract({ bytes: Buffer.from('fixture'), missingName: true });
assert.equal(missingName.metadata.status, 400);
await writeFile(resolve(evidenceDir, 'missing-name.http-response.json'), missingName.raw);
manifest.negativeObservations.push({ label: 'missing-name', liveHttp: missingName.metadata });
manifest.finishedAt = new Date().toISOString();
await writeFile(resolve(evidenceDir, 'observations.json'), json(manifest), 'utf8');
console.log(JSON.stringify({ observations: repoPath(resolve(evidenceDir, 'observations.json')), materials: manifest.materials.map((item) => ({ key: item.key, bytes: item.input.bytes, status: item.liveHttp.status, chars: item.localProductionSource.receipt.totalChars, pages: item.localProductionSource.pageCount, blocks: item.localProductionSource.derivedBlockCount, pdfMarkers: item.localProductionSource.literalPdfPageMarkerCount, concatMatchesHttp: true })), negativeObservationCount: manifest.negativeObservations.length, f02FullyPassed: false }));
