import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';
import { MemoryStageRepository, createStageRecord } from '../src/stageRepository.js';
import { flowDocumentToBackendFormat } from '../src/flowDraft.js';

function flow(name = 'Business title') {
  return {
    id: 'flow1',
    name,
    type: 'workflow-flow' as const,
    attrs: { moduleId: 'business-module', flowName: name },
    nodes: [
      { id: 'start', type: 'start', x: 0, y: 0, properties: {} },
      { id: 'end', type: 'end', x: 200, y: 0, properties: {} },
    ],
    edges: [{ id: 'transition', startNodeId: 'start', endNodeId: 'end', properties: {} }],
  };
}

async function fixture(
  options: { existing?: boolean; path?: string; collision?: boolean; page?: boolean } = {},
) {
  const repository = new MemoryStageRepository();
  const content = options.page
    ? {
        id: 'flow1',
        name: 'Business title',
        body: { id: 'root', component: 'Container', children: [] },
      }
    : flow();
  const fileType = options.page ? 'page' : 'flow';
  const artifact = {
    input: { fileType, fileId: 'flow1', moduleId: 'business-module', content },
    fileId: 'flow1',
    name: 'Business title',
    moduleId: 'business-module',
    operation: options.existing ? 'update' : 'create',
    ...(options.path === undefined ? {} : { path: options.path }),
  };
  const folder = {
    id: 'folder',
    type: 'directory',
    name: 'Design',
    parentId: null,
    createdAt: 1,
    updatedAt: 1,
  };
  const node = {
    id: 'node',
    remoteId: 'flow1',
    type: 'file',
    fileType,
    name: 'Stable filename',
    parentId: 'folder',
    createdAt: 1,
    updatedAt: 1,
  };
  const nodes = options.existing ? [folder, node] : [folder];
  if (options.collision) nodes.push({ ...node, id: 'collision', remoteId: 'another-flow' });
  const requests: Array<{ path: string; method: string; body?: Record<string, unknown> }> = [];
  const service = new LocodeArtifactService({
    applicationId: 'app',
    projectGeneration: '7',
    baseUrl: 'https://isolated.test',
    stageRepository: repository,
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ path, method: init?.method ?? 'GET', body });
      if (path.endsWith('/snapshot'))
        return Response.json({
          code: 0,
          data: {
            mode: 'v2',
            generation: '7',
            revision: '5',
            fileTree: { version: 1, applicationId: 'app', updatedAt: '', nodes, tombstones: [] },
          },
        });
      if (path.endsWith('/commit'))
        return Response.json({ code: 0, data: { status: 'committed', revision: '6' } });
      if (path.endsWith('/app/info/app'))
        return Response.json({ code: 0, data: { applicationId: 'app', generation: '7' } });
      if ((init?.method ?? 'GET') === 'GET') return Response.json({ code: 0, data: [] });
      throw new Error('Unexpected mocked write: ' + path);
    },
  });
  const prepare = () =>
    (
      service as unknown as {
        prepareArtifactWorkspaceCommit(
          artifacts: unknown[],
          app: { raw: object },
          id: string,
        ): Promise<Record<string, unknown>>;
      }
    ).prepareArtifactWorkspaceCommit([artifact], { raw: {} }, 'stage');
  const commit = async () => {
    const record = createStageRecord({
      id: 'stage',
      kind: 'artifact',
      applicationId: 'app',
      payload: [artifact],
      stepIds: ['artifact:flow1'],
    });
    record.preparedRequest = await prepare();
    await repository.put(record);
    return service.commitStage('stage');
  };
  return { service, prepare, commit, requests, artifact, nodes };
}

for (const explicitPath of [undefined, 'Design/Stable filename.flow.json'])
  test(
    'same-ID content commit preserves filename and business title: ' + String(explicitPath),
    async () => {
      const f = await fixture({ existing: true, path: explicitPath });
      await f.commit();
      const request = f.requests.find((r) => r.path.endsWith('/commit'))!.body!;
      const operation = (
        request.operations as Array<{
          node: Record<string, unknown>;
          draft: Record<string, unknown>;
        }>
      )[0];
      assert.equal(operation.node.name, 'Stable filename');
      assert.equal(operation.node.id, 'node');
      assert.equal(operation.node.remoteId, 'flow1');
      assert.equal(operation.node.parentId, 'folder');
      assert.equal(operation.draft.flowCode, 'flow1');
      assert.equal(operation.draft.flowName, 'Business title');
      assert.deepEqual(operation.draft.flowJsonDesc, flowDocumentToBackendFormat(flow()));
      assert.equal(f.requests.filter((r) => r.method !== 'GET').length, 1);
    },
  );

test('new explicit path determines workspace filename independently of business title', async () => {
  const f = await fixture({ path: 'Design/Author filename.page.json', page: true });
  await f.commit();
  const request = f.requests.find((r) => r.path.endsWith('/commit'))!.body!;
  const operations = request.operations as Array<{
    node: Record<string, unknown>;
    draft: Record<string, unknown>;
  }>;
  const operation = operations.find((op) => op.draft)!;
  assert.equal(operation.node.name, 'Author filename');
  assert.equal(operation.node.parentId, 'folder');
  assert.equal(operation.draft.pageName, 'Business title');
});

for (const path of [
  'Design/../Escape.flow.json',
  'Design/Stable filename.api.json',
  'Design/',
  'Design/.flow.json',
  'Design/New name.flow.json',
])
  test('invalid or moved same-ID content path is rejected before a write: ' + path, async () => {
    const f = await fixture({ existing: true, path });
    await assert.rejects(f.prepare(), /ARTIFACT_PATH_(INVALID|CONFLICT)/);
    assert.equal(f.requests.filter((r) => r.method !== 'GET').length, 0);
    assert.equal(f.nodes.find((node) => node.id === 'node')!.name, 'Stable filename');
  });

test('a new explicit filename cannot overwrite a different native identity', async () => {
  const f = await fixture({ path: 'Design/Stable filename.flow.json', collision: true });
  await assert.rejects(f.prepare(), /ARTIFACT_PATH_CONFLICT/);
  assert.equal(f.requests.filter((r) => r.method !== 'GET').length, 0);
});

test('explicit flow file rename changes only workspace metadata and preserves native business body', async () => {
  const f = await fixture({ existing: true });
  const original = flowDocumentToBackendFormat(flow());
  const result = await (
    f.service as unknown as {
      applyFileOperation(
        nodes: unknown[],
        operation: unknown,
        options: unknown,
      ): Promise<{ nodes: Array<Record<string, unknown>>; drafts: Map<string, unknown> }>;
    }
  ).applyFileOperation(
    f.nodes,
    { action: 'rename', nodeId: 'node', newName: 'Renamed filename' },
    {
      application: { raw: {} },
      operationIndex: 0,
      plannedIds: [],
    },
  );
  assert.equal(result.nodes.find((node) => node.id === 'node')!.name, 'Renamed filename');
  assert.equal(result.nodes.find((node) => node.id === 'node')!.remoteId, 'flow1');
  assert.equal(result.drafts.size, 0);
  assert.equal(f.requests.length, 0);
  assert.deepEqual(f.artifact.input.content, flow());
  assert.deepEqual(flowDocumentToBackendFormat(flow()), original);
});

// Exercise the public stage boundary, not only its private prepared-request writer.
test('actual stage then first commit keeps supplied flow path separate from authored title', async () => {
  const f = await fixture({ existing: true });
  const stage = await f.service.stageArtifacts([
    {
      fileType: 'flow',
      fileId: 'flow1',
      moduleId: 'business-module',
      path: 'Design/Stable filename.flow.json',
      content: flow(),
    },
  ]);
  assert.equal(stage.ok, true, JSON.stringify(stage.issues));
  assert.ok(stage.stageId);
  assert.equal(f.requests.filter((request) => request.method !== 'GET').length, 0);
  const receipt = await f.service.commitStage(stage.stageId!);
  assert.equal(receipt.committed[0].fileId, 'flow1');
  assert.equal(receipt.committed[0].path, 'Design/Stable filename.flow.json');
  const operation = (
    f.requests.find((request) => request.path.endsWith('/commit'))!.body!.operations as Array<{
      node: Record<string, unknown>;
      draft: Record<string, unknown>;
    }>
  )[0];
  assert.equal(operation.node.id, 'node');
  assert.equal(operation.node.name, 'Stable filename');
  assert.equal(operation.node.remoteId, 'flow1');
  assert.equal(operation.draft.flowName, 'Business title');
  assert.deepEqual(operation.draft.flowJsonDesc, flowDocumentToBackendFormat(flow()));
});

for (const originalPath of ['Design/Stable filename.flow.json/', 'Design/../Escape.flow.json'])
  test(
    'the actual stage rejects raw invalid paths before any commit: ' + originalPath,
    async () => {
      const f = await fixture({ existing: true });
      await assert.rejects(
        f.service.stageArtifacts([
          {
            fileType: 'flow',
            fileId: 'flow1',
            moduleId: 'business-module',
            path: originalPath,
            content: flow(),
          },
        ]),
        /ARTIFACT_PATH_INVALID/,
      );
      assert.equal(f.requests.filter((request) => request.method !== 'GET').length, 0);
    },
  );

test('manifest synchronization preserves an existing workspace node ID distinct from its remote ID', async () => {
  const f = await fixture({ existing: true, path: 'Design/Stable filename.flow.json' });
  await (
    f.service as unknown as {
      syncSharedFileTreeManifest(
        artifacts: unknown[],
        application: { raw: object },
      ): Promise<unknown>;
    }
  ).syncSharedFileTreeManifest([{ artifact: f.artifact, result: {} }], { raw: {} });
  const operation = (
    f.requests.find((request) => request.path.endsWith('/commit'))!.body!.operations as Array<{
      manifest: { nodes: Array<Record<string, unknown>> };
    }>
  )[0];
  const files = operation.manifest.nodes.filter((node) => node.type === 'file');
  assert.equal(files.length, 1);
  assert.equal(files[0].id, 'node');
  assert.equal(files[0].remoteId, 'flow1');
  assert.equal(files[0].name, 'Stable filename');
  assert.equal(files[0].parentId, 'folder');
});
