import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeArtifactService } from '../src/artifactService.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { LOCODE_ARTIFACT_PUBLISH_TOOL_NAME } from '../src/toolDefinitions.js';
import type { LocodeArtifactInput } from '../src/types.js';

const applicationId = 'react-publication-app';
const fileId = 'react-page-native';
const digest = 'a'.repeat(64);
const input = { fileId, docType: 'react-page' as const };
const confirmed = { ...input, confirmPublish: true, expectedDraftDigest: digest };
const source = `import Section from './section';
export default function Page({ locode }) {
  return <Section value={locode.params.recordId} />;
}`;
const modules = {
  './section.tsx': 'export default function Section({ value }) { return <span>{value}</span>; }',
};
const params = { recordId: 'default-record' };
const paramsSchema = { recordId: { kind: 'string', required: true } };

function fixture(
  options: {
    source?: string | null;
    modules?: Record<string, string>;
    draftApplicationId?: string;
    draftPageId?: string;
    statusDocType?: string;
    statusDocTypes?: string[];
    snapshotGeneration?: string;
    alreadyPublished?: boolean;
    statusDigests?: string[];
    postError?: 'lost' | 'conflict' | 'generation';
    readbackError?: boolean;
    receipt?: unknown;
  } = {},
) {
  const calls: Array<{ path: string; method: string; body: unknown; headers: Headers }> = [];
  const validations: LocodeArtifactInput[][] = [];
  const draft = {
    pageId: options.draftPageId ?? fileId,
    pageName: 'React publication fixture',
    applicationId: options.draftApplicationId ?? applicationId,
    pageDefinition: {
      paramsSchema,
      config: {
        type: 'react-page',
        version: 1,
        ...(options.source === null ? {} : { source: options.source ?? source }),
        modules: options.modules ?? modules,
      },
      body: { id: 'root', component: 'Container', children: [] },
    },
    dataStructure: { params },
  };
  let published = options.alreadyPublished ?? false;
  let attempted = false;
  let statusReads = 0;
  const service = new LocodeArtifactService({
    applicationId,
    projectGeneration: '7',
    baseUrl: 'http://locode.test',
    apiPrefix: '/apis',
    fetchImpl: async (url, init) => {
      const parsed = new URL(String(url));
      const path = parsed.pathname.replace(/^\/apis/, '');
      const method = init?.method ?? 'GET';
      const headers = new Headers(init?.headers);
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ path, method, body, headers });
      if (path === '/page/info/publication-status') {
        assert.equal(method, 'GET');
        assert.equal(parsed.searchParams.get('applicationId'), applicationId);
        if (attempted && options.readbackError) throw new Error('independent status unavailable');
        const currentRead = statusReads++;
        const draftDigest = options.statusDigests?.[currentRead] ?? digest;
        return response([
          {
            pageId: fileId,
            docType: options.statusDocTypes?.[currentRead] ?? options.statusDocType ?? 'react-page',
            status: published ? 'published' : 'unpublished',
            hasPublishedVersion: published,
            draftDigest,
            publishedDigest: published ? digest : null,
            contentRevision: '16',
          },
        ]);
      }
      if (path === `/page/info/publish/${fileId}`) {
        assert.equal(method, 'POST');
        attempted = true;
        if (options.postError === 'conflict' || options.postError === 'generation')
          return Response.json(
            { code: 409, message: `${options.postError} changed` },
            { status: 409 },
          );
        published = true;
        if (options.postError === 'lost') throw new Error('publish response lost');
        return response(options.receipt ?? { pageId: fileId });
      }
      assert.equal(method, 'GET', 'only the explicit native publish route may write');
      if (path === `/app/workspace/${applicationId}/snapshot`)
        return response({
          mode: 'v2',
          generation: options.snapshotGeneration ?? '7',
          revision: '5',
          fileTree: {
            version: 1,
            applicationId,
            updatedAt: '2026-11-07T00:00:00.000Z',
            nodes: [],
            tombstones: [],
          },
        });
      if (path === `/page/info/draft/${fileId}`) return response(draft);
      throw new Error(`Unexpected React publication route: ${path}`);
    },
  });
  const validateSaved = service.validateArtifactsWithContext.bind(service);
  service.validateArtifactsWithContext = async (artifacts) => {
    validations.push(structuredClone(artifacts));
    return await validateSaved(artifacts);
  };
  return { service, calls, validations, draft };
}

function response(data: unknown): Response {
  return Response.json({ code: 0, data });
}

test('React publication preview accepts its public type and validates saved source, modules and input metadata without writes', async () => {
  const f = fixture();
  const original = structuredClone(f.draft);
  const preview = (await executeLocodeArtifactTool(
    f.service,
    LOCODE_ARTIFACT_PUBLISH_TOOL_NAME,
    input,
  )) as Awaited<ReturnType<LocodeArtifactService['publishArtifact']>>;
  assert.equal(preview.ok, true);
  assert.equal(preview.docType, 'react-page');
  assert.equal(preview.writeAttempted, false);
  assert.equal(preview.validation?.ok, true);
  assert.equal(preview.runtimeAcceptance, 'unverified');
  assert.deepEqual(preview.nextAction, { kind: 'confirm_publish', input: confirmed });
  assert.ok(f.calls.every((call) => call.method === 'GET'));
  assert.equal(f.validations.length, 1);
  const artifact = f.validations[0]![0]!;
  assert.equal(artifact.docType, 'react-page');
  assert.equal(artifact.source, source);
  assert.deepEqual(artifact.modules, modules);
  assert.deepEqual(artifact.content?.params, params);
  assert.deepEqual(artifact.content?.paramsSchema, paramsSchema);
  assert.deepEqual(f.draft, original);
});

test('React confirmation publishes the native reviewed digest once through the page family and independently reads the real type', async () => {
  const f = fixture();
  const original = structuredClone(f.draft);
  const result = await f.service.publishArtifact(confirmed);
  assert.equal(result.ok, true);
  assert.equal(result.docType, 'react-page');
  assert.equal(result.status?.draftDigest, digest);
  assert.equal(result.status?.publishedDigest, digest);
  assert.equal(result.readback, 'observed');
  const writes = f.calls.filter((call) => call.method === 'POST');
  assert.equal(writes.length, 1);
  assert.equal(writes[0]!.path, `/page/info/publish/${fileId}`);
  assert.deepEqual(writes[0]!.body, { expectedDraftDigest: digest });
  assert.equal(writes[0]!.headers.get('X-Project-Generation'), '7');
  assert.equal(writes[0]!.headers.get('X-Locode-Application-Id'), applicationId);
  assert.equal(writes[0]!.headers.get('X-Locode-Reference-Kind'), 'resource');
  assert.equal(f.calls.at(-1)!.path, '/page/info/publication-status');
  assert.equal(f.calls.at(-1)!.method, 'GET');
  assert.deepEqual(f.draft, original);
});

test('Browser and stdio React previews share the native result and need no write confirmation', async () => {
  const f = fixture();
  const tool = createLocodeArtifactRuntimeTools(f.service).find(
    (candidate) => candidate.name === LOCODE_ARTIFACT_PUBLISH_TOOL_NAME,
  )!;
  let permissionRequests = 0;
  const iterator = tool.execute(input, {
    toolUseId: 'react-publication-preview',
    agentId: 'test',
    services: {
      abortSignal: new AbortController().signal,
      sessionId: 'test',
      currentDirectory: '',
      permissionChannel: {
        async *request() {
          permissionRequests++;
          yield* [];
          return { behavior: 'allow' };
        },
      },
    },
  } as never);
  let step = await iterator.next();
  while (!step.done) step = await iterator.next();
  const browser = step.value;
  const stdio = await executeLocodeArtifactTool(
    f.service,
    LOCODE_ARTIFACT_PUBLISH_TOOL_NAME,
    input,
  );
  assert.equal(browser.isError, undefined);
  assert.deepEqual(browser.data, stdio);
  assert.equal(permissionRequests, 0);
  assert.ok(f.calls.every((call) => call.method === 'GET'));
});

for (const [description, options] of [
  ['missing source', { source: null }],
  ['empty source', { source: '   ' }],
  ['invalid TSX', { source: 'export default function Page() { return <div>;' }],
  ['missing module', { modules: {} }],
  ['invalid module', { modules: { './section.tsx': 'export const section = <div>;' } }],
] as const) {
  test(`React publication rejects ${description} through the existing React validator before any write`, async () => {
    const f = fixture(options);
    const result = await f.service.publishArtifact(confirmed);
    assert.equal(result.ok, false);
    assert.equal(result.writeAttempted, false);
    assert.equal(result.validation?.ok, false);
    assert.ok(result.validation?.issues.some((issue) => issue.severity === 'error'));
    assert.ok(f.calls.every((call) => call.method === 'GET'));
  });
}

for (const options of [
  { statusDocType: 'page' },
  { statusDocType: 'mobile' },
  { draftApplicationId: 'another-application' },
  { draftPageId: 'another-page' },
  { snapshotGeneration: '8' },
]) {
  test(`React publication rejects mismatched native scope ${JSON.stringify(options)} before writing`, async () => {
    const f = fixture(options);
    await assert.rejects(f.service.publishArtifact(confirmed));
    assert.ok(f.calls.every((call) => call.method === 'GET'));
  });
}

test('React stale review, draft change during validation and an exactly published version require no POST', async () => {
  const stale = fixture();
  const rejected = await stale.service.publishArtifact({
    ...confirmed,
    expectedDraftDigest: 'old',
  });
  assert.equal(rejected.ok, false);
  assert.equal(stale.validations.length, 0);
  const changed = fixture({ statusDigests: [digest, 'b'.repeat(64)] });
  const changedResult = await changed.service.publishArtifact(confirmed);
  assert.equal(changedResult.ok, false);
  assert.equal(changedResult.writeAttempted, false);
  const current = fixture({ alreadyPublished: true });
  const preview = await current.service.publishArtifact(input);
  assert.equal(preview.ok, true);
  assert.equal(preview.requiresConfirmation, false);
  assert.deepEqual(preview.nextAction, { kind: 'none' });
  const already = await current.service.publishArtifact(confirmed);
  assert.equal(already.ok, true);
  assert.equal(already.writeAttempted, false);
  for (const f of [stale, changed, current])
    assert.ok(f.calls.every((call) => call.method === 'GET'));
});

for (const postError of ['conflict', 'generation'] as const) {
  test(`React native ${postError} rejection never replays publication`, async () => {
    const f = fixture({ postError });
    const result = await f.service.publishArtifact(confirmed);
    assert.equal(result.ok, false);
    assert.equal(result.writeAttempted, true);
    assert.equal(result.nextAction, undefined);
    assert.equal(f.calls.filter((call) => call.method === 'POST').length, 1);
  });
}

test('React lost publication receipt reconciles only an independently matching published version', async () => {
  const observed = fixture({ postError: 'lost' });
  const recovered = await observed.service.publishArtifact(confirmed);
  assert.equal(recovered.ok, true);
  assert.equal(recovered.acknowledgment, 'unknown');
  assert.equal(recovered.readback, 'observed');
  assert.equal(recovered.status?.publishedDigest, digest);
  assert.equal(observed.calls.filter((call) => call.method === 'POST').length, 1);

  const unknown = fixture({ postError: 'lost', readbackError: true });
  const retained = await unknown.service.publishArtifact(confirmed);
  assert.equal(retained.ok, false);
  assert.equal(retained.readback, 'unknown');
  assert.equal(retained.status, undefined);
  assert.equal(retained.nextAction, undefined);
  assert.equal(unknown.calls.filter((call) => call.method === 'POST').length, 1);
});

test('React mismatched publish receipt or unreadable fresh state stays unverified without replay', async () => {
  const wrong = fixture({ receipt: { pageId: 'different-page' } });
  const wrongResult = await wrong.service.publishArtifact(confirmed);
  assert.equal(wrongResult.ok, false);
  assert.equal(wrongResult.acknowledgment, 'invalid');
  assert.equal(wrongResult.nextAction, undefined);
  const unreadable = fixture({ readbackError: true });
  const unreadableResult = await unreadable.service.publishArtifact(confirmed);
  assert.equal(unreadableResult.ok, false);
  assert.equal(unreadableResult.readback, 'unknown');
  assert.equal(unreadableResult.nextAction, undefined);
  for (const f of [wrong, unreadable])
    assert.equal(f.calls.filter((call) => call.method === 'POST').length, 1);
});

test('React publication readback rejects a PageSchema type substituted after the POST', async () => {
  const f = fixture({ statusDocTypes: ['react-page', 'react-page', 'page'] });
  const result = await f.service.publishArtifact(confirmed);
  assert.equal(result.ok, false);
  assert.equal(result.readback, 'unknown');
  assert.equal(result.status, undefined);
  assert.equal(result.nextAction, undefined);
  assert.equal(f.calls.filter((call) => call.method === 'POST').length, 1);
});
