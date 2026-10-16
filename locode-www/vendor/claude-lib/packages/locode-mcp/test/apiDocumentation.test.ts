import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LocodeArtifactService,
  executeLocodeArtifactTool,
  LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME,
  LOCODE_ARTIFACT_TOOLS,
} from '../src/index.js';
import { LocodePartialWriteError } from '../src/partialWrite.js';
import { LocodeWorkspaceCommitError } from '../src/workspaceCommitFailure.js';
import { readReviewedApiMetadata } from '../src/apiDocumentation.js';

const parameters = [{ paramName: 'tenantId', paramIn: 'header', type: 'string', required: true }];
const responses = [{ statusCode: '200', schema: { type: 'string' } }];
const baseDraft = {
  optApiId: 'api1',
  applicationId: 'app1',
  moduleId: 'mod1',
  optName: 'Existing API',
  routeUrl: '/existing',
  taskType: 'P',
  requestBodyType: 'obj',
  optDesc: 'Existing description',
  fakeData: '{"exampleOnly":true}',
  topUnit: 'original-unit',
  apiTag: 'private',
  otherPermissionField: ['reviewers'],
  schemaProps: {
    gatewayEditorDocument: {
      id: 'api1',
      name: 'Existing API',
      type: 'api-gateway',
      nodes: [],
      edges: [],
    },
  },
  dataOptDescJson: { nodes: [{ id: 'runtime', exceptionAsError: false }], edges: [] },
  lastUpdateTime: '2026-09-28T00:00:00Z',
  extProps: {
    params: parameters,
    requestBody: { contentType: 'application/json', schema: { type: 'object' } },
    responses,
    security: [{ type: 'bearer' }],
    'x-agent': { execution: { effect: 'read' } },
    custom: { keep: 42 },
  },
};

function fixture(
  options: {
    draft?: Record<string, unknown>;
    readback?: (draft: Record<string, unknown>) => unknown;
    failWrite?: boolean;
    rejectWrite?: boolean;
    concurrentDraftWrite?: boolean;
    loseWriteResponse?: boolean;
    failReadback?: boolean;
    failWorkspace?: boolean;
    missingWorkspaceNode?: boolean;
  } = {},
) {
  let stored: Record<string, unknown> = structuredClone(options.draft ?? baseDraft);
  let wrote = false;
  let currentRevision = '0';
  let receipt: Record<string, unknown> | undefined;
  const requests: Array<{ method: string; path: string; body?: Record<string, unknown> }> = [];
  const reply = (data: unknown) =>
    new Response(JSON.stringify({ code: 0, data }), {
      headers: { 'content-type': 'application/json' },
    });
  const fetchImpl: typeof fetch = async (url, init) => {
    const path = new URL(String(url)).pathname;
    const method = init?.method ?? 'GET';
    const body = init?.body
      ? (JSON.parse(String(init.body)) as Record<string, unknown>)
      : undefined;
    requests.push({ method, path, body });
    if (path.endsWith('/app/info/app1'))
      return reply({
        generation: '7',
        applicationId: 'app1',
        appName: 'App',
        topUnit: 'not-the-original',
      });
    if (path.endsWith('/app/module/list/app1'))
      return reply([{ moduleId: 'mod1', applicationId: 'app1', moduleName: 'Module' }]);
    if (path.endsWith('/dde/info/draft/module/mod1'))
      return reply([{ optApiId: 'api1', optName: 'Existing API', routeUrl: '/existing' }]);
    if (
      path.endsWith('/page/info/draft/module/mod1') ||
      path.endsWith('/flow/define/module/mod1/map')
    )
      return reply([]);
    if (path.endsWith('/dde/info/draft/api1')) {
      if (wrote && options.failReadback) throw new Error('readback unavailable');
      if (!wrote && options.concurrentDraftWrite) {
        const observed = structuredClone(stored);
        stored.optDesc = 'Concurrent edit';
        currentRevision = '1';
        return reply(observed);
      }
      return reply(wrote && options.readback ? options.readback(structuredClone(stored)) : stored);
    }
    if (path.endsWith('/app/workspace/app1/commit') && method === 'POST') {
      if (options.rejectWrite) return replyForbidden();
      if (body!.baseRevision !== currentRevision)
        return new Response(JSON.stringify({ code: 409, message: 'Workspace changed' }), {
          status: 409,
          headers: { 'content-type': 'application/json' },
        });
      if (options.failWrite) return new Response('write failed', { status: 500 });
      assert.equal(body!.baseRevision, '0');
      const operations = body!.operations as Array<Record<string, unknown>>;
      assert.equal(operations.length, 1);
      assert.equal(operations[0]!.nodeId, 'local-node-real');
      assert.equal(operations[0]!.remoteId, 'api1');
      stored = structuredClone(operations[0]!.draft as Record<string, unknown>);
      wrote = true;
      currentRevision = '1';
      const result = {
        status: 'committed',
        revision: '1',
        applicationId: 'app1',
        operationId: body!.operationId,
        transactionId: body!.transactionId,
        generation: body!.expectedGeneration,
      };
      receipt = { ...result, result };
      if (options.loseWriteResponse) throw new Error('connection closed after persistence');
      return reply(result);
    }
    if (path.includes('/app/workspace/app1/operations/')) return reply(receipt ?? null);
    if (path.endsWith('/app/workspace/app1/snapshot')) {
      if (wrote && options.failWorkspace) throw new Error('workspace unavailable');
      return reply({
        mode: 'v2',
        generation: '7',
        revision: currentRevision,
        fileTree: {
          version: 1,
          applicationId: 'app1',
          updatedAt: '2026-09-28T00:00:00Z',
          nodes: options.missingWorkspaceNode
            ? []
            : [
                {
                  id: 'directory-real',
                  type: 'directory',
                  name: 'Nested',
                  parentId: null,
                  createdAt: 1,
                  updatedAt: 1,
                },
                {
                  id: 'local-node-real',
                  remoteId: 'api1',
                  type: 'file',
                  fileType: 'api',
                  name: 'Existing named API.api.json',
                  parentId: 'directory-real',
                  createdAt: 1,
                  updatedAt: 1,
                },
              ],
          tombstones: [],
        },
      });
    }
    throw new Error(`Unexpected request ${method} ${path}`);
  };
  const replyForbidden = () =>
    new Response(JSON.stringify({ code: 403, message: 'Forbidden' }), {
      headers: { 'content-type': 'application/json' },
    });
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/api',
    fetchImpl,
  });
  const save = (reviewedMetadata: unknown) =>
    executeLocodeArtifactTool(service, LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME, {
      fileId: 'api1',
      reviewedMetadata,
    });
  return { service, save, requests, stored: () => structuredClone(stored) };
}

test('reviewed canonical fields replace only selected metadata and preserve graph, identity, permissions and other extensions', async () => {
  const run = fixture();
  const reviewedMetadata = {
    params: [{ paramName: 'id', paramIn: 'query', type: 'string' }],
    requestBody: { contentType: 'text/plain', schema: { type: 'string' }, example: 'reviewed' },
    responses: [
      { statusCode: '201', contentType: 'application/json', schema: { type: 'integer' } },
    ],
    optDesc: 'Reviewed description',
    fakeData: '{"explicit":1}',
  };
  const saved = (await run.save(reviewedMetadata)) as Record<string, unknown>;
  const stored = run.stored();
  assert.deepEqual(stored, {
    ...baseDraft,
    optDesc: reviewedMetadata.optDesc,
    fakeData: reviewedMetadata.fakeData,
    extProps: {
      ...baseDraft.extProps,
      params: reviewedMetadata.params,
      requestBody: reviewedMetadata.requestBody,
      responses: reviewedMetadata.responses,
    },
  });
  assert.deepEqual(saved.canonicalMetadata, reviewedMetadata);
  assert.equal(saved.verified, true);
  assert.equal(saved.savedTo, 'draft');
  assert.equal(saved.workspaceSynced, true);
  assert.equal(saved.swagger, undefined);
  assert.equal(saved.revision, '1');
  assert.equal(saved.workspaceNodeId, 'local-node-real');
  const writeIndex = run.requests.findIndex((request) => request.method === 'POST');
  assert.equal(run.requests[writeIndex + 1]?.path, '/api/dde/info/draft/api1');
  assert.equal(run.requests[writeIndex + 1]?.method, 'GET');
  assert.deepEqual(
    run.requests.filter((request) => request.method !== 'GET').map((request) => request.path),
    ['/api/app/workspace/app1/commit'],
  );
});

test('omitted contracts and fakeData survive without inference or schema regeneration', async () => {
  const run = fixture({ draft: { ...baseDraft, extProps: JSON.stringify(baseDraft.extProps) } });
  await run.save({ optDesc: 'Only description reviewed' });
  const stored = run.stored();
  const ext = stored.extProps as Record<string, unknown>;
  assert.deepEqual(ext.params, parameters);
  assert.deepEqual(ext.responses, responses);
  assert.deepEqual(ext.requestBody, baseDraft.extProps.requestBody);
  assert.equal(stored.fakeData, baseDraft.fakeData);
  assert.deepEqual(stored.schemaProps, baseDraft.schemaProps);
  assert.equal(ext.openapi, undefined);
  assert.equal(ext.swagger, undefined);
  assert.equal(
    run.requests.some((request) => /metadata|\/dde\/meta\//.test(request.path)),
    false,
  );
});

test('metadata save normalizes the summary and existing mirrors before independent readback', async () => {
  const detail = 'x'.repeat(255) + '😀 full description';
  const draft = {
    ...structuredClone(baseDraft),
    dataOptDescJson: { ...baseDraft.dataOptDescJson, description: detail },
    schemaProps: {
      gatewayEditorDocument: {
        ...baseDraft.schemaProps.gatewayEditorDocument,
        meta: { optDesc: 'old summary', fakeData: detail },
      },
      meta: { optDesc: 'old summary', taskType: 'P' },
    },
  };
  const original = structuredClone(draft);
  const run = fixture({ draft });
  const saved = await run.save({ optDesc: detail, fakeData: detail });
  const stored = run.stored();
  assert.equal(stored.optDesc, 'x'.repeat(255));
  assert.equal(stored.fakeData, detail);
  const props = stored.schemaProps as Record<string, any>;
  assert.equal(props.gatewayEditorDocument.meta.optDesc, stored.optDesc);
  assert.equal(props.meta.optDesc, stored.optDesc);
  assert.equal(props.gatewayEditorDocument.meta.fakeData, detail);
  assert.deepEqual(stored.dataOptDescJson, draft.dataOptDescJson);
  assert.deepEqual(stored.extProps, draft.extProps);
  assert.equal((saved as Record<string, unknown>).verified, true);
  assert.deepEqual(draft, original);
});

test('empty arrays/text and requestBody:null explicitly clear only the named fields', async () => {
  const run = fixture({
    readback: (draft) =>
      JSON.parse(JSON.stringify(draft, (_key, value) => (value === null ? undefined : value))),
  });
  const saved = (await run.save({
    params: [],
    requestBody: null,
    responses: [],
    optDesc: '',
    fakeData: '',
  })) as Record<string, unknown>;
  assert.deepEqual(saved.canonicalMetadata, {
    params: [],
    responses: [],
    optDesc: '',
    fakeData: '',
  });
  const ext = run.stored().extProps as Record<string, unknown>;
  assert.equal(Object.hasOwn(ext, 'requestBody'), false);
  assert.deepEqual(ext.custom, baseDraft.extProps.custom);
});

test('requestBody:{} remains an explicit empty object, separate from omission and null clearing', async () => {
  const run = fixture();
  await run.save({ requestBody: {} });
  assert.deepEqual((run.stored().extProps as Record<string, unknown>).requestBody, {});
});

test('metadata-free calls reject before any backend IO', async () => {
  const run = fixture();
  await assert.rejects(
    run.service.saveApiContractMetadata({ fileId: 'api1' } as never),
    /reviewedMetadata.*required/,
  );
  await assert.rejects(
    executeLocodeArtifactTool(run.service, LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME, {
      fileId: 'api1',
    }),
    /reviewedMetadata.*required/,
  );
  assert.equal(run.requests.length, 0);
});

test('contract tools replace the old Swagger names without compatibility aliases', async () => {
  const names = LOCODE_ARTIFACT_TOOLS.map((tool) => tool.name);
  assert.equal(names.includes('api_read_contract_context'), true);
  assert.equal(names.includes('api_save_contract_metadata'), true);
  const run = fixture();
  for (const name of [
    'swagger_read_api_context',
    'swagger_save_api_document',
    'mcp__locode_swagger__read_api_context',
    'mcp__locode_swagger__save_api_document',
  ]) {
    assert.equal(names.includes(name), false);
    await assert.rejects(
      executeLocodeArtifactTool(run.service, name, { fileId: 'api1' }),
      /Unknown.*tool/,
    );
  }
  assert.equal(run.requests.length, 0);
});

test('invalid metadata and snapshot payloads reject without writes', async () => {
  for (const value of [
    {},
    { swagger: {} },
    { openapi: '3.0.3' },
    { params: { id: '' } },
    { params: [{}] },
    { params: [{ paramName: 'id', paramIn: 'body' }] },
    { responses: [{}] },
    { responses: [{ statusCode: 200 }] },
    { requestBody: [] },
    { fakeData: {} },
    { optDesc: null },
  ]) {
    const run = fixture();
    await assert.rejects(run.save(value));
    assert.equal(run.requests.length, 0);
  }
  assert.deepEqual(
    readReviewedApiMetadata({ params: [{ paramName: 'id', customAnnotation: true }] }),
    { params: [{ paramName: 'id', customAnnotation: true }] },
  );
});

test('malformed stored extensions and wrong draft identity are rejected before writing', async () => {
  for (const draft of [
    { ...baseDraft, extProps: '{bad' },
    { ...baseDraft, optApiId: 'another-api' },
  ]) {
    const run = fixture({ draft });
    await assert.rejects(run.save({ optDesc: 'Reviewed' }));
    assert.equal(
      run.requests.some((request) => request.method === 'POST'),
      false,
    );
  }
});

test('independent readback accepts JSON key ordering and changed server timestamps', async () => {
  const run = fixture({
    readback: (draft) => ({
      ...draft,
      lastUpdateTime: '2026-09-28T09:00:00Z',
      extProps: JSON.stringify(
        Object.fromEntries(Object.entries(draft.extProps as Record<string, unknown>).reverse()),
      ),
    }),
  });
  const saved = (await run.save({ optDesc: 'Reviewed' })) as Record<string, unknown>;
  assert.equal(saved.verified, true);
});

test('failed or divergent readback reports possible write without retrying or workspace sync', async () => {
  for (const options of [
    { failReadback: true },
    { readback: () => baseDraft },
    { readback: (draft: Record<string, unknown>) => ({ ...draft, optApiId: 'wrong' }) },
    {
      readback: (draft: Record<string, unknown>) => ({
        ...draft,
        extProps: { ...(draft.extProps as object), custom: 'lost' },
      }),
    },
  ]) {
    const run = fixture(options);
    await assert.rejects(run.save({ optDesc: 'Reviewed' }), (error: unknown) => {
      assert.ok(error instanceof LocodePartialWriteError);
      assert.match(error.message, /write may already have taken effect/);
      assert.match(error.message, /Read the draft before retrying/);
      assert.equal((error.details.result as Record<string, unknown>).verified, false);
      return true;
    });
    assert.equal(run.requests.filter((request) => request.method === 'POST').length, 1);
  }
});

test('a failed workspace POST remains unknown and reads its original receipt without replay', async () => {
  const run = fixture({ failWrite: true });
  await assert.rejects(run.save({ optDesc: 'Reviewed' }), (error: unknown) => {
    assert.ok(error instanceof LocodeWorkspaceCommitError);
    assert.equal(error.diagnostic.outcome, 'unknown');
    assert.ok(error.diagnostic.stageId && error.diagnostic.operationId);
    return true;
  });
  assert.equal(run.requests.filter((request) => request.method === 'POST').length, 1);
  assert.equal(run.requests.filter((request) => request.path.includes('/operations/')).length, 1);
});

test('explicit authorization rejection is preserved and cannot masquerade as unknown metadata', async () => {
  const run = fixture({ rejectWrite: true });
  await assert.rejects(run.save({ optDesc: 'Reviewed' }), (error: unknown) => {
    assert.ok(error instanceof LocodeWorkspaceCommitError);
    assert.equal(error.diagnostic.outcome, 'rejected');
    assert.equal(error.diagnostic.businessCode, 403);
    return true;
  });
  assert.equal(run.requests.filter((request) => request.method === 'POST').length, 1);
  assert.equal(
    run.requests.some((request) => request.path.includes('/operations/')),
    false,
  );
  assert.deepEqual(run.stored(), baseDraft);
});

test('a concurrent native save between snapshot and draft read is rejected without overwriting its graph or metadata', async () => {
  const run = fixture({ concurrentDraftWrite: true });
  await assert.rejects(run.save({ optDesc: 'Reviewed stale draft' }), (error: unknown) => {
    assert.ok(error instanceof LocodeWorkspaceCommitError);
    assert.equal(error.diagnostic.outcome, 'rejected');
    assert.equal(error.diagnostic.recovery, 'read-diff-restage');
    return true;
  });
  assert.equal(run.stored().optDesc, 'Concurrent edit');
  assert.deepEqual(run.stored().dataOptDescJson, baseDraft.dataOptDescJson);
  assert.equal(run.requests.filter((request) => request.method === 'POST').length, 1);
  assert.equal(
    run.requests.some((request) => request.path.includes('/operations/')),
    false,
  );
});

test('lost POST response is recovered by its original receipt and independent metadata without a second write', async () => {
  const run = fixture({ loseWriteResponse: true });
  const saved = (await run.save({ optDesc: 'Reviewed' })) as Record<string, unknown>;
  assert.equal(saved.verified, true);
  assert.equal(saved.workspaceSynced, true);
  assert.match(String(saved.warnings), /POST was not repeated/);
  assert.equal(run.requests.filter((request) => request.method === 'POST').length, 1);
  assert.equal(run.requests.filter((request) => request.path.includes('/operations/')).length, 1);
});

test('confirmed native receipt and unavailable metadata leave verification explicitly unconfirmed', async () => {
  const run = fixture({ loseWriteResponse: true, failReadback: true });
  await assert.rejects(run.save({ optDesc: 'Reviewed' }), (error: unknown) => {
    assert.ok(error instanceof LocodePartialWriteError);
    assert.equal(error.details.completedCount, 1);
    assert.equal((error.details.result as Record<string, unknown>).verified, false);
    assert.equal((error.details.result as Record<string, unknown>).writeAcknowledged, true);
    assert.ok((error.details.result as Record<string, unknown>).stageId);
    assert.match(error.message, /Read the draft before retrying/);
    return true;
  });
  assert.equal(run.requests.filter((request) => request.method === 'POST').length, 1);
});

test('workspace failure retains verified draft evidence and forbids blind replay', async () => {
  const run = fixture({ failWorkspace: true });
  await assert.rejects(run.save({ optDesc: 'Reviewed' }), (error: unknown) => {
    assert.ok(error instanceof LocodePartialWriteError);
    assert.match(error.message, /workspace synchronization failed/);
    assert.match(error.message, /do not repeat the metadata write blindly/);
    assert.equal((error.details.result as Record<string, unknown>).verified, true);
    assert.equal((error.details.result as Record<string, unknown>).savedTo, 'draft');
    assert.equal((error.details.result as Record<string, unknown>).workspaceSynced, false);
    return true;
  });
  assert.equal(run.requests.filter((request) => request.method === 'POST').length, 1);
});

test('missing workspace node cannot be repaired by inventing a file name, parent or manifest', async () => {
  const run = fixture({ missingWorkspaceNode: true });
  await assert.rejects(run.save({ optDesc: 'Reviewed' }), (error: unknown) => {
    assert.match((error as Error).message, /one existing workspace node/);
    return true;
  });
  assert.deepEqual(
    run.requests.filter((request) => request.method !== 'GET').map((request) => request.path),
    [],
  );
});
