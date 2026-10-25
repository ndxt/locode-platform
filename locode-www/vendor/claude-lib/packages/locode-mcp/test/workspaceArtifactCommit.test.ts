import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';
import { LocodeBackendClient } from '../src/client.js';
import { MemoryStageRepository, createStageRecord } from '../src/stageRepository.js';
import { LocodeWorkspaceCommitError } from '../src/workspaceCommitFailure.js';

interface WorkspaceTestOperation {
  kind: string;
  nodeId: string;
  remoteId: string;
  node: Record<string, unknown>;
  draft: Record<string, unknown>;
  publish: boolean;
}
interface WorkspaceTestRequest {
  baseRevision: string;
  operationId: string;
  transactionId: string;
  operations: WorkspaceTestOperation[];
}

async function fixture(
  options: {
    existing?: boolean;
    failFirst?: boolean;
    api?: boolean;
    receipt?: 'unknown' | 'mismatch' | 'generation-mismatch' | 'forbidden';
  } = {},
) {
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
  const requests: Array<{ path: string; body: WorkspaceTestRequest }> = [];
  const configuration: ConstructorParameters<typeof LocodeArtifactService>[0] = {
    applicationId: 'app1',
    baseUrl: 'https://example.test',
    stageRepository: repository,
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ path, body });
      if (path.endsWith('/app/info/app1'))
        return Response.json({ code: 0, data: { generation: '7', applicationId: 'app1' } });
      if (path.endsWith('/snapshot'))
        return Response.json({
          code: 0,
          data: {
            mode: 'v2',
            generation: '7',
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
        assert.equal((await repository.get('stage1'))?.workspaceCommitPending, true);
        if (options.failFirst && requests.filter((r) => r.path.endsWith('/commit')).length === 1)
          throw new Error('connection lost after sending');
        return Response.json({ code: 0, data: { status: 'committed', revision: '6' } });
      }
      if (path.includes('/operations/')) {
        const frozen = (await repository.get('stage1'))!.preparedRequest!;
        if (options.receipt === 'forbidden') return Response.json({ code: 403 }, { status: 403 });
        return Response.json({
          code: 0,
          data: {
            status: options.receipt === 'unknown' ? 'unknown' : 'committed',
            applicationId: 'app1',
            operationId: frozen.operationId,
            result: {
              status: 'committed',
              applicationId: 'app1',
              operationId: frozen.operationId,
              transactionId: options.receipt === 'mismatch' ? 'other-write' : frozen.transactionId,
              generation:
                options.receipt === 'generation-mismatch' ? '8' : frozen.expectedGeneration,
              revision: '6',
            },
          },
        });
      }
      throw new Error(`Unexpected request: ${path}`);
    },
  };
  const service = new LocodeArtifactService(configuration);
  const frozenStage = (await repository.get('stage1'))!;
  frozenStage.preparedRequest = await (
    service as unknown as {
      prepareArtifactWorkspaceCommit(
        artifacts: unknown[],
        app: { raw: object },
        id: string,
      ): Promise<Record<string, unknown>>;
    }
  ).prepareArtifactWorkspaceCommit(payload, { raw: {} }, 'stage1');
  await repository.update(frozenStage);
  return { service, requests, repository, rebuild: () => new LocodeArtifactService(configuration) };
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
  assert.equal(result.committed[0]!.path, 'Design/Page.page.json');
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

test('workspace artifact retry reads the native receipt without replaying a lost response', async () => {
  const { service, requests, repository } = await fixture({ failFirst: true });
  await assert.rejects(() => service.commitStage('stage1'), /connection lost/);
  const failed = await repository.get('stage1');
  assert.equal(failed!.state, 'failed');
  assert.equal(failed!.steps[0]!.state, 'pending');
  assert.equal(failed!.workspaceCommitPending, true);
  const frozen = JSON.stringify(failed!.preparedRequest);
  await service.commitStage('stage1');
  const writes = requests.filter((request) => request.body);
  assert.equal(writes.length, 1);
  assert.equal(requests.filter((request) => request.path.includes('/operations/')).length, 1);
  assert.equal(JSON.stringify((await repository.get('stage1'))!.preparedRequest), frozen);
  assert.equal(requests.filter((request) => request.path.endsWith('/snapshot')).length, 1);
});

for (const receipt of ['unknown', 'mismatch', 'generation-mismatch', 'forbidden'] as const)
  test(`uncertain workspace ${receipt} receipt retains identity and blocks every later POST`, async () => {
    const { service, repository, requests, rebuild } = await fixture({ failFirst: true, receipt });
    await assert.rejects(service.commitStage('stage1'), /WORKSPACE_COMMIT_UNCERTAIN/);
    const frozen = JSON.stringify((await repository.get('stage1'))!.preparedRequest);
    for (let i = 0; i < 2; i++) {
      await assert.rejects(rebuild().commitStage('stage1'), /WORKSPACE_COMMIT_UNCERTAIN/);
      assert.equal((await repository.get('stage1'))!.workspaceCommitPending, true);
      assert.equal(JSON.stringify((await repository.get('stage1'))!.preparedRequest), frozen);
    }
    assert.equal(requests.filter((request) => request.path.endsWith('/commit')).length, 1);
    assert.equal(requests.filter((request) => request.path.includes('/operations/')).length, 2);
  });

test('workspace ordinary documents preserve docType and submit text or JSON without module ownership', async () => {
  let request!: WorkspaceTestRequest;
  const saved = new Map<string, Record<string, unknown>>();
  const client = new LocodeBackendClient({
    baseUrl: 'https://example.test',
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path.endsWith('/app/document/validate-table-design/app1'))
        return Response.json({
          code: 0,
          data: {
            ok: true,
            persisted: false,
            applicationId: 'app1',
            docType: 'tableDesign',
            operation: 'create',
            docId: null,
            reviewedDrafts: [],
          },
        });
      if (path.endsWith('/snapshot'))
        return Response.json({
          code: 0,
          data: {
            mode: 'v2',
            generation: '7',
            revision: saved.size ? '1' : '0',
            fileTree: {
              version: 1,
              applicationId: 'app1',
              updatedAt: '',
              nodes: saved.size ? request.operations.map((op) => op.node) : [],
              tombstones: [],
            },
          },
        });
      if (path.endsWith('/commit')) {
        request = JSON.parse(String(init?.body));
        for (const op of request.operations) saved.set(op.remoteId, structuredClone(op.draft));
        return Response.json({ code: 0, data: { status: 'committed', revision: '1' } });
      }
      if (path.endsWith('/contents:batch')) {
        const refs = JSON.parse(String(init?.body)) as Array<{ remoteId: string }>;
        return Response.json({
          code: 0,
          data: {
            items: refs.map(({ remoteId }) => ({ status: 'ok', draft: saved.get(remoteId) })),
          },
        });
      }
      if (path.endsWith('/app/info/app1'))
        return Response.json({ code: 0, data: { generation: '7', applicationId: 'app1' } });
      return Response.json({ code: 0, data: [] });
    },
  });
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    client,
  });
  const design = {
    type: 'database-er-module-table-design',
    format: 'unified',
    version: 2,
    resources: [],
    tables: [],
    graph: { tables: [], tableIds: [] },
  };
  const stage = await service.stageArtifacts([
    { fileType: 'md', name: 'Requirements', source: '# Requirements' },
    { fileType: 'db', name: 'Design', content: design },
    { fileType: 'document', docType: 'ontology', name: 'Model', content: { entities: [] } },
  ]);
  assert.equal(stage.ok, true, JSON.stringify(stage.issues));
  const frozenIds = stage.artifacts.map((artifact) => artifact.fileId);
  await service.commitStage(stage.stageId!);
  assert.deepEqual(
    request.operations.map((op) => op.remoteId),
    frozenIds,
  );
  assert.equal(new Set(frozenIds).size, 3);
  assert.deepEqual(
    request.operations.map((op) => op.node.docType),
    ['requirement', 'tableDesign', 'ontology'],
  );
  assert.equal(request.operations[0].draft.docContent, '# Requirements');
  assert.equal(request.operations[1].draft.docContent, JSON.stringify(design));
  const readback = await client.request<{
    items: Array<{ status: string; draft: Record<string, unknown> }>;
  }>('/app/workspace/app1/contents:batch', {
    method: 'POST',
    body: request.operations.map((op) => ({ remoteId: op.remoteId, fileType: op.node.fileType })),
  });
  for (const [index, op] of request.operations.entries()) {
    assert.ok(op.remoteId.length > 0 && op.remoteId.length <= 32);
    assert.equal(op.remoteId.trim(), op.remoteId);
    assert.equal(op.draft.docId, op.remoteId);
    assert.equal(op.draft.docId, op.node.remoteId);
    assert.equal('moduleId' in op.draft, false);
    assert.equal(op.publish, false);
    assert.equal(readback.items[index].status, 'ok');
    assert.equal(readback.items[index].draft.docId, op.remoteId);
    assert.equal(readback.items[index].draft.docType, op.node.docType);
    assert.equal(readback.items[index].draft.docContent, op.draft.docContent);
  }
  const invalid = await service.stageArtifacts([
    { fileType: 'document', docType: 'workspace', name: 'Invalid', content: {} },
  ]);
  assert.equal(invalid.ok, false);
});

test('confirmed CAS rejection preserves the old stage and restaging retains resource identity', async () => {
  let revision = '5';
  const repository = new MemoryStageRepository();
  const requests: WorkspaceTestRequest[] = [];
  const node = {
    id: 'node1',
    remoteId: 'page1',
    fileType: 'page',
    name: 'Page',
    type: 'file',
    parentId: null,
    createdAt: 1,
    updatedAt: 1,
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://example.test',
    stageRepository: repository,
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      let data: unknown = [];
      if (path.endsWith('/app/info/app1')) data = { generation: '7', applicationId: 'app1' };
      if (path.endsWith('/snapshot'))
        data = {
          mode: 'v2',
          generation: '7',
          revision,
          fileTree: {
            version: 1,
            applicationId: 'app1',
            updatedAt: '',
            nodes: [node],
            tombstones: [],
          },
        };
      if (path.endsWith('/commit')) {
        const body = JSON.parse(String(init?.body));
        requests.push(body);
        if (body.baseRevision !== revision)
          return Response.json({
            code: 409,
            data: {
              object: {
                status: 'conflict',
                code: 'WORKSPACE_CONFLICT',
                currentRevision: revision,
                conflicts: [
                  { nodeId: 'node1', field: 'contentRevision', expected: '5', actual: revision },
                ],
              },
            },
            message: 'revision changed',
          });
        data = { status: 'committed', revision: String(Number(revision) + 1) };
      }
      return Response.json({ code: 0, data });
    },
  });
  const input = {
    fileType: 'page' as const,
    fileId: 'page1',
    content: {
      id: 'page1',
      name: 'Page',
      body: { id: 'root', component: 'Container', children: [] },
    },
  };
  const stage = await service.stageArtifacts([input]);
  assert.equal(stage.ok, true);
  const before = await repository.get(stage.stageId!);
  revision = '6';
  await assert.rejects(service.commitStage(stage.stageId!), (error: unknown) => {
    assert.ok(error instanceof LocodeWorkspaceCommitError);
    assert.equal(error.diagnostic.recovery, 'read-diff-restage');
    assert.equal(error.diagnostic.currentRevision, '6');
    return true;
  });
  assert.deepEqual(
    (await repository.get(stage.stageId!))?.preparedRequest,
    before?.preparedRequest,
  );
  const restaged = await service.stageArtifacts([input]);
  assert.notEqual(restaged.stageId, stage.stageId);
  assert.equal(restaged.artifacts[0]?.fileId, 'page1');
  await service.commitStage(restaged.stageId!);
  assert.equal(requests[1].baseRevision, '6');
  assert.equal(requests[1].operations[0].nodeId, 'node1');
  assert.equal(requests[1].operations[0].remoteId, 'page1');
});

test('frozen request identity and business ownership survive receipt recovery without replay', async () => {
  const repository = new MemoryStageRepository();
  const record = createStageRecord({
    id: 'frozen',
    kind: 'artifact',
    applicationId: 'app1',
    payload: [
      {
        input: { fileType: 'api' },
        fileId: 'api1',
        name: 'API',
        moduleId: 'business',
        operation: 'update',
      },
    ],
    stepIds: ['artifact:api1'],
  });
  record.preparedRequest = {
    expectedGeneration: '7',
    operationId: 'frozen',
    transactionId: 'frozen',
    baseRevision: '5',
    operations: [
      {
        kind: 'upsert',
        nodeId: 'node1',
        remoteId: 'api1',
        fileType: 'api',
        draft: { moduleId: 'business' },
      },
    ],
  };
  await repository.put(record);
  const requests: unknown[] = [];
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://example.test',
    stageRepository: repository,
    fetchImpl: async (url, init) => {
      if (String(url).endsWith('/commit')) {
        requests.push(JSON.parse(String(init?.body)));
        throw new Error('lost receipt');
      }
      if (String(url).endsWith('/operations/frozen')) {
        return Response.json({
          code: 0,
          data: {
            status: 'committed',
            applicationId: 'app1',
            operationId: 'frozen',
            result: {
              status: 'committed',
              applicationId: 'app1',
              operationId: 'frozen',
              transactionId: 'frozen',
              generation: '7',
              revision: '6',
              artifacts: [
                { nodeId: 'node1', remoteId: 'api1', fileType: 'api', moduleId: 'business' },
              ],
            },
          },
        });
      }
      return Response.json({ code: 0, data: { generation: '7', applicationId: 'app1' } });
    },
  });
  await assert.rejects(service.commitStage('frozen'), /WORKSPACE_COMMIT_UNCERTAIN/);
  const result = await service.commitStage('frozen');
  assert.equal(result.committed[0]?.moduleId, 'business');
  assert.deepEqual(requests[0], record.preparedRequest);
  assert.equal(requests.length, 1);
});
