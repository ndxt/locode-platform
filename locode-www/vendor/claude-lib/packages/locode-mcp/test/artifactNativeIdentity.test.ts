import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeArtifactService } from '../src/artifactService.js';
import { MemoryStageRepository } from '../src/stageRepository.js';
import type { LocodeArtifactInput } from '../src/types.js';

const emptyDesign = () => ({
  type: 'database-er-module-table-design',
  format: 'unified',
  version: 2,
  resources: [],
  tables: [],
  graph: { tables: [], tableIds: [] },
});

const documentId = '0123456789abcdef0123456789abcdef';
const apiId = 'native-api-id';
const moduleId = 'reviewed-owner';
const nativeName = 'Reviewed request list';

function fixture(
  options: {
    existingDocument?: boolean;
    module?: unknown;
    apiDraft?: Record<string, unknown>;
  } = {},
) {
  const repository = new MemoryStageRepository();
  const requests: Array<{ path: string; method: string; body: any }> = [];
  const document = {
    docId: documentId,
    applicationId: 'app1',
    moduleId,
    docType: 'tableDesign',
    docName: 'Reviewed database design',
    docContent: JSON.stringify(emptyDesign()),
  };
  let apiDraft = options.apiDraft ?? {
    optApiId: apiId,
    applicationId: 'app1',
    moduleId,
    optName: nativeName,
    routeUrl: '/reviewed/requests',
    taskType: 'G',
    requestBodyType: 'obj',
    optDesc: 'Reviewed native description',
    logLevel: 'T',
    apiTag: 'reviewed',
    extProps: { untouched: { deeply: 'preserved' }, response: { schema: { type: 'object' } } },
    dataOptDescJson: {
      nodes: [{ id: 'native-start', nodeType: 'start', logLevel: 'D', exceptionPolicy: 'stop' }],
      edges: [],
    },
    schemaProps: {
      untouched: { nested: true },
      gatewayEditorDocument: {
        id: apiId,
        name: nativeName,
        type: 'api-gateway',
        nodes: [
          { id: 'start', kind: 'start', config: { httpMethod: 'GET', path: '/reviewed/requests' } },
        ],
        edges: [],
        meta: { reviewed: 'preserved' },
        tests: [],
      },
    },
  };
  let revision = '41';
  let nodeRevision = '3';
  let contentRevision = '5';
  let nodes: Array<Record<string, unknown>> = [
    {
      id: 'workspace-api-node',
      type: 'file',
      fileType: 'api',
      remoteId: apiId,
      remoteModuleId: moduleId,
      name: 'Display API name.api.json',
      parentId: null,
      nodeRevision,
      contentRevision,
    },
  ];
  if (options.existingDocument)
    nodes.push({
      id: 'workspace-document-node',
      type: 'file',
      fileType: 'db',
      remoteId: documentId,
      remoteModuleId: moduleId,
      docType: 'tableDesign',
      name: 'Design.db.json',
      parentId: null,
    });
  const json = (data: unknown) => Response.json({ code: 0, data });
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    projectGeneration: '7',
    baseUrl: 'https://fixture.test',
    stageRepository: repository,
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ path, method, body });
      if (path.endsWith('/app/info/app1')) return json({ applicationId: 'app1', generation: '7' });
      if (path.endsWith('/app/module/list/app1'))
        return json([{ moduleId, applicationId: 'app1', moduleName: 'Reviewed', moduleType: 'C' }]);
      if (path.endsWith(`/app/module/${moduleId}`))
        return json(
          Object.hasOwn(options, 'module') ? options.module : { moduleId, applicationId: 'app1' },
        );
      if (path.endsWith('/app/module/other-owner'))
        return json({ moduleId: 'other-owner', applicationId: 'app1' });
      if (path.endsWith('/app/document/validate-table-design/app1'))
        return json({
          ok: true,
          persisted: false,
          applicationId: 'app1',
          docType: 'tableDesign',
          operation: body.operation,
          docId: body.docId ?? null,
          reviewedDrafts: [],
        });
      if (path.endsWith('/app/workspace/app1/snapshot'))
        return json({
          mode: 'v2',
          generation: '7',
          revision,
          fileTree: { version: 1, applicationId: 'app1', nodes, tombstones: [] },
        });
      if (path.endsWith('/app/document/list/app1'))
        return json(options.existingDocument ? [document] : []);
      if (path.endsWith('/app/workspace/app1/contents:batch'))
        return json({ items: [{ status: 'ok', draft: document }] });
      if (path.endsWith(`/dde/info/draft/${apiId}`)) return json(apiDraft);
      if (path.endsWith('/dde/info/draft') && method === 'PUT') {
        apiDraft = structuredClone(body);
        return json(body);
      }
      if (path.endsWith('/app/workspace/app1/commit') && method === 'POST') {
        for (const operation of body.operations) {
          if (operation.kind === 'replaceManifest')
            nodes = structuredClone(operation.manifest.nodes).map(
              (node: Record<string, unknown>) =>
                node.remoteId === apiId
                  ? { ...node, remoteModuleId: moduleId, nodeRevision, contentRevision }
                  : node,
            );
          if (operation.kind === 'upsert' && operation.remoteId === apiId) {
            apiDraft = structuredClone(operation.draft);
            nodeRevision = String(Number(nodeRevision) + 1);
            contentRevision = String(Number(contentRevision) + 1);
            nodes = [
              ...nodes.filter((node) => node.remoteId !== apiId),
              {
                ...operation.node,
                remoteModuleId: apiDraft.moduleId,
                nodeRevision,
                contentRevision,
              },
            ];
          }
        }
        revision = String(Number(revision) + 1);
        return json({
          status: 'committed',
          applicationId: 'app1',
          generation: '7',
          operationId: body.operationId,
          transactionId: body.transactionId,
          revision,
          fileTree: { version: 1, applicationId: 'app1', nodes, tombstones: [] },
        });
      }
      if (path.endsWith('/app/workspace/app1/test-stats') && method === 'GET') return json({});
      return json([]);
    },
  });
  return { service, repository, requests, readApiDraft: () => structuredClone(apiDraft) };
}

for (const [fileType, docType] of [
  ['md', 'requirement'],
  ['md', 'plan'],
  ['db', 'tableDesign'],
  ['ontology', 'ontology'],
  ['document', 'businessNotes'],
] as const) {
  test(`${docType} creation freezes explicit native module and does not infer it from the display path`, async () => {
    const { service, repository, requests } = fixture();
    const artifact: LocodeArtifactInput = {
      fileType,
      docType,
      moduleId,
      name: 'Reviewed design',
      path: `Unrelated folder/Reviewed design.${fileType === 'md' ? 'md' : `${fileType}.json`}`,
      ...(fileType === 'md'
        ? { source: '# Reviewed design' }
        : { content: fileType === 'db' ? emptyDesign() : { tables: [] } }),
    };
    const result = await service.stageArtifacts([artifact]);
    assert.equal(result.ok, true, JSON.stringify(result.issues));
    assert.ok(result.stageId);
    const record = await repository.get(result.stageId);
    const operation = (record!.preparedRequest!.operations as Array<any>).find(
      (item) => item.kind === 'upsert',
    );
    assert.equal(operation.draft.moduleId, moduleId);
    assert.equal(operation.draft.applicationId, 'app1');
    assert.equal(operation.draft.docType, docType);
    assert.match(operation.draft.docId, /^[a-f0-9]{32}$/);
    artifact.moduleId = 'caller-changed-after-review';
    assert.equal(
      (await repository.get(result.stageId))!.preparedRequest!.operations instanceof Array,
      true,
    );
    assert.equal(operation.draft.moduleId, moduleId);
    assert.ok(requests.some((request) => request.path.endsWith(`/app/module/${moduleId}`)));
    assert.equal(
      requests.filter(
        (request) =>
          request.method !== 'GET' &&
          !request.path.endsWith('/app/document/validate-table-design/app1'),
      ).length,
      0,
    );
  });
}

for (const [name, module] of [
  ['foreign application', { moduleId, applicationId: 'app2' }],
  ['different identity', { moduleId: 'other-owner', applicationId: 'app1' }],
  ['missing module', null],
] as const) {
  test(`document module validation rejects ${name} before staging or writing`, async () => {
    const { service, requests } = fixture({ module });
    const result = await service.stageArtifacts([
      { fileType: 'db', moduleId, name: 'Design', content: emptyDesign() },
    ]);
    assert.equal(result.ok, false);
    assert.equal(result.stageId, undefined);
    assert.ok(result.issues.some((issue) => issue.code === 'ARTIFACT_MODULE_INVALID'));
    assert.equal(
      requests.filter(
        (request) =>
          request.method !== 'GET' &&
          !request.path.endsWith('/app/document/validate-table-design/app1'),
      ).length,
      0,
    );
  });
}

test('existing ordinary document retains actual module in list, read and unqualified update', async () => {
  const { service, repository } = fixture({ existingDocument: true });
  assert.equal(
    (await service.getContext()).artifacts.find((ref) => ref.fileId === documentId)?.moduleId,
    moduleId,
  );
  const read = await service.readFile({ fileId: 'workspace-document-node', fileType: 'db' });
  assert.equal(read.ref.fileId, documentId);
  assert.equal(read.ref.name, 'Reviewed database design');
  assert.equal(read.ref.moduleId, moduleId);
  const result = await service.stageArtifacts([
    {
      fileId: documentId,
      fileType: 'db',
      name: 'Updated design',
      content: emptyDesign(),
    },
  ]);
  assert.equal(result.ok, true, JSON.stringify(result.issues));
  const operation = (
    (await repository.get(result.stageId!))!.preparedRequest!.operations as Array<any>
  ).find((item) => item.kind === 'upsert');
  assert.equal(operation.draft.moduleId, moduleId);
});

test('ordinary document module cannot move to another same-application module', async () => {
  const { service, requests } = fixture({ existingDocument: true });
  const artifact: LocodeArtifactInput = {
    fileId: 'workspace-document-node',
    fileType: 'db',
    moduleId: 'other-owner',
    name: 'Updated design',
    content: emptyDesign(),
  };
  const validation = await service.validateArtifactsWithContext([artifact]);
  assert.equal(validation.ok, false);
  assert.ok(validation.issues.some((issue) => issue.code === 'DOCUMENT_MODULE_IMMUTABLE'));
  const result = await service.stageArtifacts([artifact]);
  assert.equal(result.ok, false);
  assert.equal(result.stageId, undefined);
  assert.equal(
    requests.filter((request) => request.path.endsWith('/app/document/validate-table-design/app1'))
      .length,
    0,
  );
  assert.equal(requests.filter((request) => request.path.endsWith('/commit')).length, 0);
});

for (const moduleId of ['', 'app1_files', 'app1_flow']) {
  test(`ordinary document rejects unusable explicit module ${JSON.stringify(moduleId)}`, async () => {
    const { service, requests } = fixture();
    const result = await service.stageArtifacts([
      { fileType: 'db', moduleId, name: 'Design', content: emptyDesign() },
    ]);
    assert.equal(result.ok, false);
    assert.equal(result.stageId, undefined);
    assert.ok(result.issues.some((issue) => issue.code === 'ARTIFACT_MODULE_INVALID'));
    assert.equal(
      requests.filter(
        (request) =>
          request.method !== 'GET' &&
          !request.path.endsWith('/app/document/validate-table-design/app1'),
      ).length,
      0,
    );
  });
}

for (const action of ['copy', 'rename'] as const) {
  test(`ordinary document ${action} carries its native module into the workspace draft`, async () => {
    const { service, requests } = fixture({ existingDocument: true });
    const stage = await service.stageFileOperations([
      {
        action,
        nodeId: 'workspace-document-node',
        ...(action === 'rename' ? { newName: 'Renamed design' } : {}),
      },
    ]);
    assert.equal(stage.ok, true, JSON.stringify(stage.issues));
    assert.ok(stage.stageId);
    await service.commitFileOperationStage(stage.stageId);
    const commit = requests.findLast((request) => request.path.endsWith('/commit'));
    const operation = commit?.body.operations.find(
      (item: any) => item.kind === 'upsert' && item.fileType === 'db',
    );
    assert.ok(operation);
    assert.equal(operation.draft.moduleId, moduleId);
    assert.equal(operation.draft.applicationId, 'app1');
    assert.equal(operation.draft.docType, 'tableDesign');
  });
}

test('fileId-only API test save preserves native name, owner and every non-test draft field', async () => {
  const { service, requests, readApiDraft } = fixture();
  const before = readApiDraft();
  const result = await service.saveApiTestCases({
    fileId: 'workspace-api-node',
    cases: [
      {
        name: 'Static graph review',
        content: { kind: 'api-static', checks: ['graph'] },
      },
    ],
  });
  assert.equal(result.fileId, apiId);
  assert.equal(result.savedCount, 1);
  const after = readApiDraft();
  assert.equal(after.optName, nativeName);
  assert.equal(after.moduleId, moduleId);
  const expected = structuredClone(before);
  expected.schemaProps.gatewayEditorDocument.tests = after.schemaProps.gatewayEditorDocument.tests;
  assert.deepEqual(after, expected);
  assert.equal(
    requests.filter(
      (request) => request.method === 'PUT' && request.path.endsWith('/dde/info/draft'),
    ).length,
    1,
  );
  const read = await service.readFile({ fileId: apiId, fileType: 'api' });
  assert.equal(read.ref.name, nativeName);
  assert.equal(read.ref.moduleId, moduleId);
  assert.equal(read.content?.name, nativeName);
});

test('saved API run uses native name and CAS owner while persisting only tests.lastRun', async () => {
  const { service, requests, readApiDraft } = fixture();
  await service.saveApiTestCases({
    fileId: apiId,
    cases: [
      {
        name: 'Static graph review',
        content: { kind: 'api-static', checks: ['graph'] },
      },
    ],
  });
  const before = readApiDraft();
  const result = await service.runSavedTestCases({ fileId: apiId });
  assert.equal(result.targetResults[0]?.targetName, nativeName, JSON.stringify(result));
  assert.equal(result.targetResults[0]?.persistence?.status, 'saved', JSON.stringify(result));
  const after = readApiDraft();
  const expected = structuredClone(before);
  expected.schemaProps.gatewayEditorDocument.tests = after.schemaProps.gatewayEditorDocument.tests;
  assert.deepEqual(after, expected);
  assert.ok(after.schemaProps.gatewayEditorDocument.tests[0].lastRun);
  const commit = requests.findLast(
    (request) => request.method === 'POST' && request.path.endsWith('/commit'),
  );
  assert.equal(commit?.body.operations[0].draft.moduleId, moduleId);
  assert.equal(commit?.body.operations[0].expectedNodeRevision, '3');
  assert.equal(commit?.body.operations[0].expectedContentRevision, '5');
});

test('API test mutation rejects a different native identity before any write', async () => {
  const { readApiDraft } = fixture();
  const foreign = readApiDraft();
  foreign.optApiId = 'another-api';
  const invalid = fixture({ apiDraft: foreign });
  await assert.rejects(
    () =>
      invalid.service.saveApiTestCases({
        fileId: apiId,
        cases: [
          {
            name: 'Static graph review',
            content: { kind: 'api-static', checks: ['graph'] },
          },
        ],
      }),
    /Native artifact identity/,
  );
  assert.equal(
    invalid.requests.filter(
      (request) =>
        request.method !== 'GET' &&
        !request.path.endsWith('/app/document/validate-table-design/app1'),
    ).length,
    0,
  );
});

test('API test mutation rejects a native draft in another application before writing', async () => {
  const foreign = fixture().readApiDraft();
  foreign.applicationId = 'app2';
  const invalid = fixture({ apiDraft: foreign });
  await assert.rejects(
    () =>
      invalid.service.saveApiTestCases({
        fileId: apiId,
        cases: [
          {
            name: 'Static graph review',
            content: { kind: 'api-static', checks: ['graph'] },
          },
        ],
      }),
    /current application/,
  );
  assert.equal(
    invalid.requests.filter(
      (request) =>
        request.method !== 'GET' &&
        !request.path.endsWith('/app/document/validate-table-design/app1'),
    ).length,
    0,
  );
});

for (const field of ['optApiId', 'applicationId'] as const) {
  test(`API test save refuses a native draft missing ${field} before any write`, async () => {
    const draft = fixture().readApiDraft();
    delete draft[field];
    const invalid = fixture({ apiDraft: draft });
    await assert.rejects(
      () =>
        invalid.service.saveApiTestCases({
          fileId: apiId,
          cases: [
            {
              name: 'Static graph review',
              content: { kind: 'api-static', checks: ['graph'] },
            },
          ],
        }),
      /Native artifact identity or application/,
    );
    assert.equal(
      invalid.requests.filter(
        (request) =>
          request.method !== 'GET' &&
          !request.path.endsWith('/app/document/validate-table-design/app1'),
      ).length,
      0,
    );
  });
}

test('native identity equality does not normalize padded IDs into the requested artifact', async () => {
  const draft = fixture().readApiDraft();
  draft.optApiId = ` ${apiId} `;
  const invalid = fixture({ apiDraft: draft });
  await assert.rejects(
    () => invalid.service.readFile({ fileId: apiId, fileType: 'api' }),
    /Native artifact identity or application/,
  );
  assert.equal(
    invalid.requests.filter(
      (request) =>
        request.method !== 'GET' &&
        !request.path.endsWith('/app/document/validate-table-design/app1'),
    ).length,
    0,
  );
});

for (const [fileType, idField, endpoint] of [
  ['api', 'optApiId', '/dde/info/draft/'],
  ['page', 'pageId', '/page/info/draft/'],
  ['flow', 'flowCode', '/flow/define/draft/'],
] as const) {
  for (const field of [idField, 'applicationId']) {
    test(`${fileType} read refuses a native DTO missing ${field} without inferred identity`, async () => {
      const draft: Record<string, unknown> = {
        [idField]: 'exact-native-id',
        applicationId: 'app1',
        moduleId,
      };
      delete draft[field];
      const requests: Array<{ path: string; method: string }> = [];
      const service = new LocodeArtifactService({
        applicationId: 'app1',
        baseUrl: 'https://fixture.test',
        fetchImpl: async (url, init) => {
          const path = new URL(String(url)).pathname;
          requests.push({ path, method: init?.method ?? 'GET' });
          if (path.endsWith('/app/workspace/app1/snapshot'))
            return Response.json({
              code: 0,
              data: {
                mode: 'v2',
                generation: '7',
                revision: '41',
                fileTree: { version: 1, applicationId: 'app1', nodes: [], tombstones: [] },
              },
            });
          assert.equal(path.endsWith(`${endpoint}exact-native-id`), true);
          return Response.json({ code: 0, data: draft });
        },
      });
      await assert.rejects(
        () => service.readFile({ fileId: 'exact-native-id', fileType }),
        /Native artifact identity or application/,
      );
      assert.equal(requests.length, 2);
      assert.equal(
        requests.every((request) => request.method === 'GET'),
        true,
      );
    });
  }
}
