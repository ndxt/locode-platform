import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/index.js';

test('artifact commits retain source versions when staging reads a later workspace snapshot', async () => {
  const fileTree = {
    version: 1,
    applicationId: 'app1',
    updatedAt: '2026-06-17T10:00:00.000Z',
    tombstones: [],
    nodes: [
      {
        id: 'local-node',
        type: 'file',
        docType: 'page',
        name: '页面',
        parentId: null,
        remoteId: 'page-resource',
        remoteModuleId: 'business-documents',
        nodeRevision: '4',
        contentRevision: '3',
        createdAt: 1,
        updatedAt: 1,
      },
    ],
  };
  const respond = (data: unknown) =>
    new Response(JSON.stringify({ code: 0, data }), {
      headers: { 'content-type': 'application/json' },
    });
  let command: { operations: Array<Record<string, unknown>> } | undefined;
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis/locode',
    fetchImpl: async (url, init) => {
      const pathname = new URL(String(url)).pathname;
      if (pathname.endsWith('/snapshot')) {
        return respond({ mode: 'v2', generation: '7', revision: '0', fileTree });
      }
      if (pathname.endsWith('/commit')) {
        command = JSON.parse(String(init?.body));
        return respond({ status: 'committed', revision: '1', fileTree });
      }
      if (pathname.endsWith('/app/info/app1'))
        return respond({ generation: '7', applicationId: 'app1' });
      return respond([]);
    },
  });
  const staged = await service.stageArtifacts([
    {
      docType: 'page',
      fileId: 'page-resource',
      content: {
        id: 'page-resource',
        name: '测试页面',
        body: { id: 'root', component: 'Container', children: [] },
      },
      expectedNodeRevision: '2',
      expectedContentRevision: '2',
    },
  ]);
  assert.equal(staged.ok, true, JSON.stringify(staged.issues));
  await service.commitStage(staged.stageId!);
  assert.ok(command);
  assert.equal(command.operations[0]?.nodeId, 'local-node');
  assert.equal(command.operations[0]?.remoteId, 'page-resource');
  assert.equal(command.operations[0]?.expectedNodeRevision, '2');
  assert.equal(command.operations[0]?.expectedContentRevision, '2');
});
