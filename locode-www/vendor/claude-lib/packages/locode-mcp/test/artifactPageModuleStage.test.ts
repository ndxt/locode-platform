import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { LocodeArtifactService } from '../src/artifactService.js';
import { FileStageRepository } from '../src/fileStageRepository.js';
import type { LocodeArtifactInput } from '../src/types.js';

for (const fileType of ['page', 'mobile', 'react-page'] as const) {
  test(`${fileType} retains reviewed module in durable native stage and original uncertain commit`, async () => {
    const stateDirectory = await mkdtemp(join(tmpdir(), 'locode-page-module-stage-'));
    const repository = new FileStageRepository(stateDirectory);
    const requests: Array<{ method: string; path: string; body?: Record<string, unknown> }> = [];
    let originalRequest: Record<string, unknown> | undefined;
    const json = (data: unknown) =>
      new Response(JSON.stringify({ code: 0, data }), {
        headers: { 'content-type': 'application/json' },
      });
    const fetchImpl: typeof fetch = async (url, init) => {
      const path = new URL(String(url)).pathname;
      const method = init?.method ?? 'GET';
      const body = init?.body
        ? (JSON.parse(String(init.body)) as Record<string, unknown>)
        : undefined;
      requests.push({ path, method, body });
      if (path.endsWith('/app/info/app1'))
        return json({ applicationId: 'app1', topUnit: 'UNIT1', generation: '7' });
      if (path.endsWith('/app/module/list/app1'))
        return json([
          { applicationId: 'app1', moduleId: 'reviewed-module', moduleName: 'Reviewed owner' },
          { applicationId: 'app1', moduleId: 'other-module', moduleName: 'Other owner' },
        ]);
      if (path.endsWith('/app/workspace/app1/snapshot'))
        return json({
          mode: 'v2',
          generation: '7',
          revision: '41',
          fileTree: { version: 1, applicationId: 'app1', nodes: [], tombstones: [] },
        });
      if (path.endsWith('/app/workspace/app1/commit') && method === 'POST') {
        originalRequest = body;
        throw new Error('response unavailable after original atomic commit');
      }
      if (path.includes('/app/workspace/app1/operations/')) {
        assert.ok(originalRequest);
        return json({
          status: 'committed',
          applicationId: 'app1',
          operationId: originalRequest.operationId,
          result: {
            status: 'committed',
            applicationId: 'app1',
            operationId: originalRequest.operationId,
            transactionId: originalRequest.transactionId,
            generation: '7',
            revision: '42',
          },
        });
      }
      return json([]);
    };
    const serviceFor = (generation?: string) =>
      new LocodeArtifactService({
        applicationId: 'app1',
        ...(generation !== undefined ? { projectGeneration: generation } : {}),
        auth: { kind: 'session', token: 'same-test-session' },
        baseUrl: 'https://locode.example',
        apiPrefix: '/apis/locode',
        fetchImpl,
        stageRepository: new FileStageRepository(stateDirectory),
      });
    const content = {
      id: 'original-page',
      name: 'Original body',
      params: { recordCode: '' },
      paramsSchema: { recordCode: { kind: 'string' } },
      body: { id: 'original-root', component: 'Container', children: [] },
    };
    const artifact: LocodeArtifactInput = {
      fileType,
      fileId: content.id,
      moduleId: 'reviewed-module',
      name: content.name,
      path: `Reviewed/Original.${fileType === 'react-page' ? 'page.tsx' : fileType === 'mobile' ? 'mobile.json' : 'page.json'}`,
      content,
      ...(fileType === 'react-page'
        ? {
            source: 'export default function Page() { return <div>Original body</div>; }',
            codePageUseCase: 'explicit-user-confirmed' as const,
          }
        : {}),
    };
    try {
      const stage = await serviceFor('7').stageArtifacts([artifact]);
      assert.equal(stage.ok, true, JSON.stringify(stage.issues));
      assert.ok(stage.stageId);
      const persisted = await repository.get(stage.stageId);
      assert.ok(persisted?.preparedRequest);
      const frozen = structuredClone(persisted.preparedRequest);
      const frozenOperations = frozen.operations as Array<Record<string, unknown>>;
      const upsert = frozenOperations.find((operation) => operation.kind === 'upsert');
      assert.ok(upsert);
      assert.equal(upsert.publish, false);
      assert.equal(upsert.remoteId, 'original-page');
      assert.equal((upsert.draft as Record<string, unknown>).moduleId, 'reviewed-module');
      assert.equal(frozen.expectedGeneration, '7');
      assert.equal(frozen.baseRevision, '41');

      artifact.moduleId = 'other-module';
      content.name = 'Caller changed after review';
      const readsBeforeCommit = requests.filter((request) => request.method === 'GET').length;
      await assert.rejects(
        () => serviceFor('8').commitStage(stage.stageId!),
        /PROJECT_GENERATION_CHANGED/,
      );
      assert.equal(requests.filter((request) => request.method === 'POST').length, 0);
      await assert.rejects(
        () => serviceFor('7').commitStage(stage.stageId!),
        /WORKSPACE_COMMIT_UNCERTAIN/,
      );
      assert.deepEqual(originalRequest, frozen);
      assert.equal(
        requests.filter((request) => request.method === 'GET').length,
        readsBeforeCommit,
      );
      assert.equal((await repository.get(stage.stageId))?.workspaceCommitPending, true);

      const result = await serviceFor().commitStage(stage.stageId);
      assert.equal(result.status, 'completed');
      assert.equal(result.revision, '42');
      assert.equal(result.committed[0]?.moduleId, 'reviewed-module');
      assert.equal(result.committed[0]?.published, false);
      assert.equal(requests.filter((request) => request.method === 'POST').length, 1);
      assert.equal(requests.filter((request) => request.path.includes('/operations/')).length, 1);
      assert.deepEqual((await repository.get(stage.stageId))?.preparedRequest, frozen);
      assert.equal((await repository.get(stage.stageId))?.state, 'completed');
    } finally {
      assert.equal(stateDirectory.startsWith(join(tmpdir(), 'locode-page-module-stage-')), true);
      await rm(stateDirectory, { recursive: true, force: true });
    }
  });
}
