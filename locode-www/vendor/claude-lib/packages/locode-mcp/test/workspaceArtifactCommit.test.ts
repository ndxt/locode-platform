import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';
import { MemoryStageRepository, createStageRecord } from '../src/stageRepository.js';

async function fixture(options: { existing?: boolean; failFirst?: boolean; api?: boolean } = {}) {
  const repository = new MemoryStageRepository();
  const payload = [
    {
      input: {
        fileType: options.api ? 'api' : 'page',
        content: options.api
          ? {
              id: 'page1',
              name: 'API',
              type: 'api-gateway',
              nodes: [{ id: 'start', kind: 'start', config: { httpMethod: 'GET', path: '/test' } }],
              edges: [],
              extProps: { params: [] },
            }
          : {
              id: 'page1',
              name: 'Page',
              body: { id: 'root', component: 'Container', children: [] },
            },
      },
      fileId: 'page1',
      ...(options.api ? { moduleId: 'app1_common' } : {}),
      name: 'Page',
      operation: options.existing ? 'update' : 'create',
      ...(options.existing ? {} : { path: 'Design/Page.page.json' }),
    },
  ];
  await repository.put(
    createStageRecord({
      id: 'stage1',
      kind: 'artifact',
      applicationId: 'app1',
      payload,
      stepIds: ['artifact:page1'],
    }),
  );
  const requests: Array<{ path: string; body: any }> = [];
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    baseUrl: 'https://example.test',
    stageRepository: repository,
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ path, body });
      if (path.endsWith('/app/info/app1'))
        return Response.json({ code: 0, data: { applicationId: 'app1' } });
      if (path.endsWith('/snapshot'))
        return Response.json({
          code: 0,
          data: {
            mode: 'v2',
            revision: '5',
            fileTree: {
              version: 1,
              applicationId: 'app1',
              updatedAt: '',
              nodes: options.existing
                ? [
                    {
                      id: 'folder1',
                      type: 'directory',
                      name: 'Existing',
                      parentId: null,
                      createdAt: 1,
                      updatedAt: 1,
                    },
                    {
                      id: 'node1',
                      type: 'file',
                      fileType: options.api ? 'api' : 'page',
                      remoteId: 'page1',
                      name: 'Page',
                      parentId: 'folder1',
                      createdAt: 1,
                      updatedAt: 1,
                    },
                  ]
                : [],
              tombstones: [],
            },
          },
        });
      if (path.endsWith('/dde/info/draft/page1'))
        return Response.json({
          code: 0,
          data: {
            dataOptDescJson: {
              nodes: [
                {
                  id: 'start',
                  type: 'start',
                  exceptionAsError: false,
                  logLevel: 'debug',
                  callParams: {},
                },
              ],
              edges: [],
            },
          },
        });
      if (path.endsWith('/commit')) {
        if (options.failFirst && requests.filter((r) => r.path.endsWith('/commit')).length === 1)
          throw new Error('connection lost after sending');
        return Response.json({ code: 0, data: { status: 'committed', revision: '6' } });
      }
      throw new Error(`Unexpected request: ${path}`);
    },
  });
  return { service, requests, repository };
}

test('workspace artifact commit writes directories and drafts together without publishing', async () => {
  const { service, requests } = await fixture();
  const result = await service.commitStage('stage1');
  const writes = requests.filter((request) => request.body);
  assert.equal(writes.length, 1);
  const operations = writes[0]!.body.operations;
  assert.equal(operations[0].kind, 'metadata');
  assert.equal(operations[1].node.parentId, operations[0].node.id);
  assert.equal(operations[1].draft.pageId, 'page1');
  assert.equal('moduleId' in operations[1].draft, false);
  assert.equal(operations[1].publish, false);
  assert.equal(result.committed[0]!.published, false);
  assert.equal(result.revision, '6');
  const count = requests.length;
  assert.equal((await service.commitStage('stage1')).replayed, true);
  assert.equal(requests.length, count);
});

test('workspace artifact update preserves existing node and directory when no path is supplied', async () => {
  const { service, requests } = await fixture({ existing: true });
  await service.commitStage('stage1');
  const node = requests.find((request) => request.body)!.body.operations[0].node;
  assert.equal(node.id, 'node1');
  assert.equal(node.parentId, 'folder1');
  assert.equal(node.remoteId, 'page1');
});

test('workspace API metadata commit retains the stored node exception and log settings', async () => {
  const { service, requests } = await fixture({ existing: true, api: true });
  await service.commitStage('stage1');
  const operation = requests.find((request) => request.path.endsWith('/commit'))!.body
    .operations[0];
  assert.equal(operation.publish, false);
  assert.equal(operation.draft.dataOptDescJson.nodes[0].exceptionAsError, false);
  assert.equal(operation.draft.dataOptDescJson.nodes[0].logLevel, 'debug');
  assert.deepEqual(operation.draft.extProps.params, []);
});

test('workspace artifact retry reuses the exact persisted request after an uncertain response', async () => {
  const { service, requests, repository } = await fixture({ failFirst: true });
  await assert.rejects(() => service.commitStage('stage1'), /connection lost/);
  const failed = await repository.get('stage1');
  assert.equal(failed!.state, 'failed');
  assert.equal(failed!.steps[0]!.state, 'pending');
  await service.commitStage('stage1');
  const writes = requests.filter((request) => request.body);
  assert.equal(writes.length, 2);
  assert.deepEqual(writes[0]!.body, writes[1]!.body);
  assert.equal(requests.filter((request) => request.path.endsWith('/snapshot')).length, 1);
});

test('workspace ordinary documents preserve docType and submit text or JSON without module ownership', async () => {
  let request: any;
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    baseUrl: 'https://example.test',
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path.endsWith('/snapshot'))
        return Response.json({
          code: 0,
          data: {
            mode: 'v2',
            revision: '0',
            fileTree: {
              version: 1,
              applicationId: 'app1',
              updatedAt: '',
              nodes: [],
              tombstones: [],
            },
          },
        });
      if (path.endsWith('/commit')) {
        request = JSON.parse(String(init?.body));
        return Response.json({ code: 0, data: { status: 'committed', revision: '1' } });
      }
      if (path.endsWith('/app/info/app1'))
        return Response.json({ code: 0, data: { applicationId: 'app1' } });
      return Response.json({ code: 0, data: [] });
    },
  });
  const stage = await service.stageArtifacts([
    { fileType: 'md', name: 'Requirements', source: '# Requirements' },
    { fileType: 'db', name: 'Design', content: { tables: [] } },
    { fileType: 'document', docType: 'ontology', name: 'Model', content: { entities: [] } },
  ]);
  assert.equal(stage.ok, true, JSON.stringify(stage.issues));
  await service.commitStage(stage.stageId!);
  assert.deepEqual(
    request.operations.map((op: any) => op.node.docType),
    ['requirement', 'tableDesign', 'ontology'],
  );
  assert.equal(request.operations[0].draft.docContent, '# Requirements');
  assert.equal(request.operations[1].draft.docContent, '{"tables":[]}');
  for (const op of request.operations) {
    assert.match(op.remoteId, /^[a-f0-9]{32}$/);
    assert.equal(op.draft.docId, op.node.remoteId);
    assert.equal('moduleId' in op.draft, false);
    assert.equal(op.publish, false);
  }
  const invalid = await service.stageArtifacts([
    { fileType: 'document', docType: 'workspace', name: 'Invalid', content: {} },
  ]);
  assert.equal(invalid.ok, false);
});
