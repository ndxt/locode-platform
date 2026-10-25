import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';

test('missing native drafts fail instead of converting null into an ID-only saved document', async () => {
  for (const fileType of ['api', 'page', 'mobile', 'flow'] as const) {
    for (const missing of [null, {}, []]) {
      const service = new LocodeArtifactService({
        applicationId: 'app1',
        projectGeneration: '7',
        baseUrl: 'https://fixture.example',
        fetchImpl: async (url) =>
          new Response(
            JSON.stringify({
              code: 0,
              data: String(url).endsWith('/snapshot')
                ? {
                    applicationId: 'app1',
                    mode: 'v2',
                    generation: '7',
                    revision: '1',
                    fileTree: { version: 1, applicationId: 'app1', nodes: [], tombstones: [] },
                  }
                : missing,
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
      });
      await assert.rejects(
        service.readFile({ fileId: 'missing', fileType }),
        fileType === 'api'
          ? /native API definition is unavailable/
          : /native artifact draft is unavailable/,
      );
      const [diff] = await service.diffArtifacts({
        artifacts: [{ fileId: 'missing', fileType, content: { id: 'missing' } }],
      });
      assert.equal(diff!.changed, null);
      assert.equal(diff!.baseReadback, 'unavailable');
      assert.equal(diff!.snapshot.baseDigest, null);
    }
  }
});
