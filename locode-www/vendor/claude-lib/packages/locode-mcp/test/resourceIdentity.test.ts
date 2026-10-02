import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';
import { resolveWorkspaceArtifactId } from '../src/resourceIdentity.js';

test('resource aliases use metadata only, preserve canonical IDs and reject ambiguity', () => {
  const node = { id: 'node', remoteId: 'artifact', type: 'file', fileType: 'api' };
  assert.equal(resolveWorkspaceArtifactId([node], 'node', 'api'), 'artifact');
  assert.equal(resolveWorkspaceArtifactId([node], 'artifact', 'api'), 'artifact');
  assert.equal(
    resolveWorkspaceArtifactId([{ ...node, id: 'artifact' }], 'artifact', 'api'),
    'artifact',
  );
  assert.throws(() => resolveWorkspaceArtifactId([node], 'node', 'page'), /type/);
  assert.throws(
    () => resolveWorkspaceArtifactId([{ ...node, remoteId: undefined }], 'node', 'api'),
    /type/,
  );
  assert.throws(
    () =>
      resolveWorkspaceArtifactId(
        [node, { ...node, id: 'artifact', remoteId: 'different' }],
        'artifact',
        'api',
      ),
    /ambiguous/,
  );
});

test('explicit artifact reads reject a resource from another application', async () => {
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app-a',
    baseUrl: 'https://locode.example',
    fetchImpl: async (url, init) => {
      if (String(url).endsWith('/snapshot'))
        return Response.json({
          code: 0,
          data: {
            mode: 'v2',
            generation: '7',
            revision: '1',
            fileTree: { version: 1, applicationId: 'app-a', nodes: [] },
          },
        });
      assert.equal(new Headers(init?.headers).get('X-Locode-Application-Id'), 'app-a');
      assert.equal(new Headers(init?.headers).get('X-Locode-Reference-Kind'), 'resource');
      return Response.json({
        code: 0,
        data: { generation: '7', applicationId: 'app-b', pageId: 'page-b' },
      });
    },
  });
  await assert.rejects(
    () => service.readFile({ fileId: 'page-b', fileType: 'page' }),
    /current application/,
  );
});

// Page renderers share one PageInfo identity; explicit React consent is enforced by artifact input guards.
test('renderer conversion retains the existing page identity without accepting other resource types', () => {
  const page = { id: 'workspace-page', type: 'file', remoteId: 'page-id', fileType: 'page' };
  assert.equal(resolveWorkspaceArtifactId([page], 'page-id', 'react-page'), 'page-id');
  assert.equal(resolveWorkspaceArtifactId([page], 'workspace-page', 'mobile'), 'page-id');
  assert.throws(() => resolveWorkspaceArtifactId([page], 'page-id', 'api'), /type/);
});
