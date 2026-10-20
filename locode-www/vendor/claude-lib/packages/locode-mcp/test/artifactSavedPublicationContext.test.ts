import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeArtifactService } from '../src/artifactService.js';

const applicationId = 'saved-context-app';
const fileId = 'saved-page';
const digest = 'a'.repeat(64);

function fixture(
  reference: 'saved' | 'missing' | 'forbidden' | 'transport' | 'other-application' = 'saved',
  options: { gatewayMethod?: 'G' | 'P'; workspaceError?: boolean } = {},
) {
  const calls: Array<{ path: string; method: string; headers: Headers; body: unknown }> = [];
  let published = false;
  const status = () => ({
    pageId: fileId,
    fileType: 'page',
    status: published ? 'published' : 'unpublished',
    hasPublishedVersion: published,
    draftDigest: digest,
    publishedDigest: published ? digest : null,
    contentRevision: '4',
  });
  const service = new LocodeArtifactService({
    applicationId,
    projectGeneration: '0',
    baseUrl: 'http://locode.test',
    apiPrefix: '/apis',
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname.replace(/^\/apis/, '');
      const method = init?.method ?? 'GET';
      calls.push({
        path,
        method,
        headers: new Headers(init?.headers),
        body: init?.body ? JSON.parse(String(init.body)) : null,
      });
      if (path === '/page/info/publication-status') return response([status()]);
      if (path === `/page/info/publish/${fileId}`) {
        assert.equal(method, 'POST');
        published = true;
        return response({ pageId: fileId });
      }
      assert.equal(method, 'GET', 'validation performs only reads');
      if (path === `/app/workspace/${applicationId}/snapshot`) {
        if (options.workspaceError)
          return Response.json({ code: 403, message: 'workspace forbidden' }, { status: 403 });
        return response({
          mode: 'v2',
          generation: '0',
          revision: '5',
          fileTree: {
            version: 1,
            applicationId,
            updatedAt: '2026-10-02T00:00:00.000Z',
            nodes: [],
            tombstones: [],
          },
        });
      }
      if (path === `/page/info/draft/${fileId}`)
        return response({
          pageId: fileId,
          pageName: 'Saved parent',
          applicationId,
          pageDefinition: {
            body: {
              id: 'root',
              component: 'Container',
              children: [{ id: 'child', component: 'Model', props: { fileId: 'saved-child' } }],
            },
          },
          dataStructure: {
            methods: {
              load: { body: [{ type: 'callGateway', gatewayFileId: 'saved-api', method: 'GET' }] },
            },
          },
        });
      if (path === '/page/info/draft/saved-child' || path === '/dde/info/draft/saved-api') {
        if (reference === 'missing')
          return Response.json({ code: 404, message: 'not found' }, { status: 404 });
        if (reference === 'forbidden')
          return Response.json({ code: 403, message: 'reference forbidden' }, { status: 403 });
        if (reference === 'transport') throw new Error('reference connection lost');
        const scope = reference === 'other-application' ? 'another-app' : applicationId;
        return path.startsWith('/page')
          ? response({ pageId: 'saved-child', pageName: 'Saved child', applicationId: scope })
          : response({
              optApiId: 'saved-api',
              optName: 'Saved API',
              applicationId: scope,
              moduleId: 'business-module',
              taskType: options.gatewayMethod ?? 'G',
            });
      }
      throw new Error(`Unexpected saved publication route: ${path}`);
    },
  });
  return { service, calls };
}

function response(data: unknown): Response {
  return Response.json({ code: 0, data });
}

test('saved page preview resolves existing page and Gateway references without publishing', async () => {
  const f = fixture();
  const result = await f.service.publishArtifact({ fileId, fileType: 'page' });
  assert.equal(result.ok, true);
  assert.equal(result.validation?.ok, true);
  assert.equal(result.writeAttempted, false);
  assert.equal(result.readback, 'observed');
  assert.deepEqual(result.validation?.issues, []);
  assert.deepEqual(result.nextAction, {
    kind: 'confirm_publish',
    input: { fileId, fileType: 'page', confirmPublish: true, expectedDraftDigest: digest },
  });
  assert.ok(f.calls.some((call) => call.path === '/dde/info/draft/saved-api'));
  assert.ok(f.calls.some((call) => call.path === '/page/info/draft/saved-child'));
  assert.ok(f.calls.every((call) => call.method === 'GET'));
});

test('confirmed saved page revalidates references before one frozen publication and independent status', async () => {
  const f = fixture();
  const result = await f.service.publishArtifact({
    fileId,
    fileType: 'page',
    confirmPublish: true,
    expectedDraftDigest: digest,
  });
  assert.equal(result.ok, true);
  assert.equal(result.validation?.ok, true);
  assert.equal(result.writeAttempted, true);
  assert.equal(result.status?.publishedDigest, digest);
  const writes = f.calls.filter((call) => call.method !== 'GET');
  assert.equal(writes.length, 1);
  assert.equal(writes[0]?.path, `/page/info/publish/${fileId}`);
  assert.deepEqual(writes[0]?.body, { expectedDraftDigest: digest });
  assert.equal(writes[0]?.headers.get('X-Project-Generation'), '0');
  assert.equal(writes[0]?.headers.get('X-Locode-Application-Id'), applicationId);
  assert.equal(f.calls.at(-1)?.path, '/page/info/publication-status');
});

for (const reference of ['missing', 'forbidden', 'transport', 'other-application'] as const)
  test(`saved publication rejects ${reference} reference context before any write`, async () => {
    const f = fixture(reference);
    const pending = f.service.publishArtifact({
      fileId,
      fileType: 'page',
      confirmPublish: true,
      expectedDraftDigest: digest,
    });
    if (reference !== 'missing') {
      await assert.rejects(
        pending,
        reference === 'forbidden'
          ? /reference forbidden/
          : reference === 'transport'
            ? /reference connection lost/
            : /does not belong to the current application/,
      );
      assert.equal(f.calls.filter((call) => call.path === '/dde/info/draft/saved-api').length, 1);
      assert.equal(
        f.calls.filter((call) => call.path === '/page/info/draft/saved-child').length,
        1,
      );
      assert.ok(f.calls.every((call) => call.method === 'GET'));
      return;
    }
    const result = await pending;
    assert.equal(result.ok, false);
    assert.equal(result.validation?.ok, false);
    assert.equal(result.writeAttempted, false);
    assert.equal(result.requiresConfirmation, false);
    assert.equal(result.nextAction, undefined);
    assert.ok(
      result.validation?.issues.some((issue) => issue.code === 'page-artifact-reference-missing'),
    );
    assert.ok(
      result.validation?.issues.some(
        (issue) => issue.code === 'gateway-artifact-reference-missing',
      ),
    );
    assert.ok(f.calls.every((call) => call.method === 'GET'));
  });

test('saved publication preserves Gateway method checks with reference context', async () => {
  const f = fixture('saved', { gatewayMethod: 'P' });
  const result = await f.service.publishArtifact({
    fileId,
    fileType: 'page',
    confirmPublish: true,
    expectedDraftDigest: digest,
  });
  assert.equal(result.ok, false);
  assert.equal(result.writeAttempted, false);
  assert.ok(
    result.validation?.issues.some((issue) => issue.code === 'gateway-artifact-method-mismatch'),
  );
  assert.ok(f.calls.every((call) => call.method === 'GET'));
});

test('saved publication rejects unavailable workspace context before any write', async () => {
  const f = fixture('saved', { workspaceError: true });
  await assert.rejects(
    f.service.publishArtifact({
      fileId,
      fileType: 'page',
      confirmPublish: true,
      expectedDraftDigest: digest,
    }),
    /workspace forbidden/,
  );
  assert.ok(f.calls.every((call) => call.method === 'GET'));
});
