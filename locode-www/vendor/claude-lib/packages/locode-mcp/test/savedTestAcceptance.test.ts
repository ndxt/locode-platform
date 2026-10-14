import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';
import { MemoryStageRepository } from '../src/stageRepository.js';
import {
  savedTestArtifactFingerprint,
  projectBusinessProgress,
  type BatchProgress,
} from '@local/claude-code-agent-core/browser';
import { captureRequirements } from '../../core/src/runtime/batchRequirements.js';
import type { LocodeSavedTestCasesRunResult } from '../src/types.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { RuntimeAppStateStore } from '../../core/src/runtime/RuntimeAppState.js';
import { renderBusinessPlan } from '../src/businessProgressService.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify({ code: status === 200 ? 0 : status, data }), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function harness(
  mode:
    | 'normal'
    | 'edit-during-run'
    | 'lost-metadata-ack'
    | 'lost-business-ack'
    | 'lost-publication-ack'
    | 'unknown-publication-readback'
    | 'db-definition-change'
    | 'lost-db-ack' = 'normal',
  kind: 'api' | 'db' = 'api',
) {
  const timestamp = '2026-01-01T00:00:00.000Z';
  let api = {
    optApiId: 'api1',
    applicationId: 'app1',
    optName: 'Order API',
    moduleId: 'mod1',
    taskType: 'G',
    requestBodyType: 'obj',
    routeUrl: '/orders',
    schemaProps: {
      gatewayEditorDocument: {
        id: 'api1',
        name: 'Order API',
        type: 'api-gateway',
        params: {},
        nodes: [
          {
            id: 'start',
            kind: 'start',
            label: 'Start',
            position: { x: 0, y: 0 },
            config: { httpMethod: 'GET', path: '/orders' },
          },
          {
            id: 'end',
            kind: 'end',
            label: 'End',
            position: { x: 300, y: 0 },
            config: { resultType: 'data', returnData: { __type__: 'variable', value: 'start' } },
          },
        ],
        edges: [
          {
            id: 'start-end',
            source: 'start',
            sourceHandle: 'request',
            target: 'end',
            targetHandle: 'result',
          },
        ],
        tests: [
          {
            caseId: 'case1',
            applicationId: 'app1',
            targetFileId: 'api1',
            targetFileType: 'api',
            name: 'Read actual order',
            enabled: true,
            source: 'manual',
            tags: [],
            createdAt: timestamp,
            updatedAt: timestamp,
            content: {
              kind: 'api',
              executionMode: 'remoteDebug',
              method: 'GET',
              path: '/orders',
              assertions: [
                {
                  id: 'saved-status',
                  name: 'Native status',
                  target: 'status',
                  operator: 'equals',
                  expected: 200,
                },
              ],
            },
          },
        ],
      },
    },
  } as Record<string, unknown>;
  let source =
    '# Order requirements\n\n### REQ-1 Order lookup\n完成结果：Order lookup is present\n';
  let revision = '1';
  let apiVersion = '1';
  let planSource: string | undefined;
  let planVersion = '1';
  let requirementVersion = '1';
  let executions = 0;
  let commits = 0;
  let published = false;
  let publications = 0;
  let dbPublications = 0;
  const database = {
    tableId: 'draft1',
    serviceId: 'db1',
    tableName: 'ORDERS',
    metadataJson: { columns: [{ columnName: 'ID', fieldType: 'string', primaryKey: true }] },
  };
  const repository = new MemoryStageRepository();
  const receipts = new Map<string, Record<string, unknown>>();
  const manifest = () => ({
    version: 1,
    applicationId: 'app1',
    nodes: [
      {
        id: 'api-node',
        remoteId: 'api1',
        type: 'file',
        fileType: 'api',
        name: 'orders.api.json',
        parentId: null,
        remoteModuleId: 'mod1',
        nodeRevision: apiVersion,
        contentRevision: apiVersion,
      },
      {
        id: 'req-node',
        remoteId: 'req1',
        type: 'file',
        fileType: 'md',
        docType: 'requirement',
        name: 'requirements.md',
        parentId: null,
        nodeRevision: requirementVersion,
        contentRevision: requirementVersion,
      },
      ...(planSource !== undefined
        ? [
            {
              id: 'plan-node',
              remoteId: 'native-plan',
              type: 'file',
              fileType: 'md',
              docType: 'plan',
              name: 'development-plan.md',
              parentId: null,
              nodeRevision: planVersion,
              contentRevision: planVersion,
            },
          ]
        : []),
    ],
    tombstones: [],
  });
  const fetchImpl: typeof fetch = async (url, init) => {
    const path = new URL(String(url)).pathname;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (path.endsWith('/snapshot'))
      return response({
        applicationId: 'app1',
        mode: 'v2',
        generation: '7',
        revision,
        fileTree: manifest(),
      });
    if (path.endsWith('/app/info/app1'))
      return response({ applicationId: 'app1', generation: '7', appName: 'Orders' });
    if (path.endsWith('/app/module/list/app1'))
      return response([
        { moduleId: 'mod1', applicationId: 'app1', moduleType: 'C', moduleName: 'Orders' },
      ]);
    if (path.endsWith('/app/info/resources/services/app1'))
      return response([{ serviceId: 'db1', serviceType: 'db' }]);
    if (path.endsWith('/res/service/db1/write-state'))
      return response({ serviceId: 'db1', expectedGenerations: { app1: '7' } });
    if (path.endsWith('/res/table/draft1')) return response(database);
    if (path.endsWith('/res/table/publish/sql/draft1'))
      return response({
        fingerprint: 'native-db-preview',
        sql: [],
        resourceId: 'db1',
        draftTableId: 'draft1',
      });
    if (path.endsWith('/res/table/publish/draft1')) {
      assert.equal(new Headers(init?.headers).get('X-Project-Generations'), '{"app1":"7"}');
      dbPublications++;
      if (mode === 'lost-db-ack') throw new Error('DB native response lost after possible write');
      if (mode === 'db-definition-change') database.metadataJson.columns[0]!.fieldType = 'number';
      return response({
        status: 'published',
        attemptId: 'native-db-attempt',
        resourceId: 'db1',
        draftTableId: 'draft1',
        metadataTableId: 'meta1',
        remaining: [],
        errors: [],
      });
    }
    if (path.endsWith('/dde/info/publication-status')) {
      if (published && mode === 'unknown-publication-readback')
        throw new Error('Independent publication status unavailable');
      return response([
        {
          optApiId: 'api1',
          status: published ? 'published' : 'unpublished',
          hasPublishedVersion: published,
          draftDigest: 'native-digest-1',
          publishedDigest: published ? 'native-digest-1' : null,
          contentRevision: apiVersion,
        },
      ]);
    }
    if (path.endsWith('/dde/info/publish/api1')) {
      publications++;
      published = true;
      if (mode === 'lost-publication-ack' || mode === 'unknown-publication-readback')
        throw new Error('Publication response lost');
      return response({ optApiId: 'api1' });
    }
    if (path.endsWith('/contents:batch'))
      return response({
        applicationId: 'app1',
        items: body.map((entry: { remoteId: string }) =>
          entry.remoteId === 'native-plan'
            ? {
                status: 'ok',
                remoteId: 'native-plan',
                fileType: 'md',
                nodeRevision: planVersion,
                contentRevision: planVersion,
                draft: {
                  docId: 'native-plan',
                  applicationId: 'app1',
                  docType: 'plan',
                  docContent: planSource,
                },
              }
            : {
                status: 'ok',
                remoteId: 'req1',
                fileType: 'md',
                nodeRevision: requirementVersion,
                contentRevision: requirementVersion,
                draft: {
                  docId: 'req1',
                  applicationId: 'app1',
                  docType: 'requirement',
                  docContent: source,
                },
              },
        ),
      });
    if (path.endsWith('/dde/info/draft/api1')) return response(api);
    if (path.endsWith('/dde/info/published/api1'))
      return response({
        optApiId: 'api1',
        applicationId: 'app1',
        extProps: { requestBody: { schema: { type: 'object' } } },
      });
    if (path.endsWith('/dde/run/api1')) {
      executions++;
      if (mode === 'lost-business-ack') throw new Error('Business response lost');
      if (mode === 'edit-during-run') {
        api = { ...api, optDesc: 'Concurrent implementation edit' };
        apiVersion = '2';
        revision = '2';
      }
      return response({ orderId: 7 });
    }
    if (path.endsWith('/app/workspace/app1/commit')) {
      commits++;
      const operation = body.operations.find(
        (entry: Record<string, unknown>) => entry.remoteId === 'api1',
      );
      if (
        operation.expectedNodeRevision !== apiVersion ||
        operation.expectedContentRevision !== apiVersion
      )
        return new Response(
          JSON.stringify({ code: 'WORKSPACE_CONTENT_CONFLICT', message: 'Content changed' }),
          { status: 409, headers: { 'content-type': 'application/json' } },
        );
      api = operation.draft;
      apiVersion = String(Number(apiVersion) + 1);
      revision = String(Number(revision) + 1);
      const result = {
        status: 'committed',
        applicationId: 'app1',
        generation: '7',
        operationId: body.operationId,
        transactionId: body.transactionId,
        revision,
        fileTree: manifest(),
      };
      receipts.set(body.operationId, result);
      if (mode === 'lost-metadata-ack') throw new Error('Metadata response lost');
      return response(result);
    }
    if (path.includes('/operations/')) {
      const operationId = path.split('/').at(-1)!;
      return response({
        applicationId: 'app1',
        operationId,
        status: 'committed',
        result: receipts.get(operationId),
      });
    }
    if (path.endsWith('/dde/info/draft')) throw new Error('Unconditional result PUT is forbidden');
    return response([]);
  };
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    projectGeneration: '7',
    baseUrl: 'https://fixture.example',
    fetchImpl,
    stageRepository: repository,
  });
  return {
    service,
    repository,
    source,
    api: () => api,
    executions: () => executions,
    commits: () => commits,
    publications: () => publications,
    dbPublications: () => dbPublications,
    setPlan: (source: string) => {
      planSource = source;
    },
    changePlan: () => {
      planSource += '\nConcurrent plan note\n';
      planVersion = '2';
    },
    plan: () => planSource,
    changeRequirements: () => {
      source += '\nChanged requirement source\n';
      requirementVersion = '2';
    },
  };
}

async function registeredBatch(
  f: ReturnType<typeof harness>,
  requirementCheck = { target: '/workspace/orders.api.json', pointer: '/id', equals: 'api1' },
): Promise<BatchProgress> {
  const sourceIdentity = { applicationId: 'app1', generation: '7', fileId: 'req1', fileType: 'md' };
  const apiIdentity = {
    applicationId: 'app1',
    generation: '7',
    fileId: 'api1',
    fileType: 'api',
    moduleId: 'mod1',
  };
  const current = await f.service.readFile({ fileId: 'api1', fileType: 'api' });
  const verified = {
    saved: true,
    valid: true,
    checksPassed: true,
    readback: 'matched' as const,
    checkedAt: Date.now(),
    details: [],
  };
  const batch: BatchProgress = {
    id: 'plan1',
    objective: 'Orders',
    scopes: [
      {
        id: 'plan1',
        objective: 'Orders',
        targets: ['/workspace/requirements.md', '/workspace/orders.api.json'],
      },
    ],
    items: [
      {
        path: '/workspace/requirements.md',
        status: 'completed',
        checks: [{ pointer: '', contains: 'REQ-1' }],
        verification: {
          ...verified,
          identity: sourceIdentity,
          fingerprint: await savedTestArtifactFingerprint(f.source, sourceIdentity),
        },
      },
      {
        path: '/workspace/orders.api.json',
        status: 'completed',
        checks: [{ pointer: '/id', equals: 'api1' }],
        verification: {
          ...verified,
          identity: apiIdentity,
          fingerprint: await savedTestArtifactFingerprint(current.content, apiIdentity),
          requirements: {},
        },
      },
    ],
    requirements: {
      source: '/workspace/requirements.md',
      knownIds: [],
      rows: [],
      allocations: [{ id: 'REQ-1', checks: [requirementCheck] }],
    },
  };
  await captureRequirements(batch, batch.items[0]!, f.source);
  batch.items[1]!.verification!.requirements = { 'REQ-1': batch.requirements!.rows[0]!.revision };
  return batch;
}

async function registeredDatabaseBatch(f: ReturnType<typeof harness>): Promise<BatchProgress> {
  const batch = await registeredBatch(f, {
    target: 'locode-db://draft/db1/draft1',
    pointer: '/tableName',
    equals: 'ORDERS',
  });
  const identity = {
    applicationId: 'app1',
    generation: '7',
    resourceId: 'db1',
    tableId: 'draft1',
    layer: 'draft',
  };
  const actual = await f.service.readDatabaseVerification({
    resourceId: 'db1',
    tableId: 'draft1',
    layer: 'draft',
  });
  batch.scopes[0]!.targets[1] = 'locode-db://draft/db1/draft1';
  batch.items[1]!.path = 'locode-db://draft/db1/draft1';
  batch.items[1]!.checks = [{ pointer: '/tableName', equals: 'ORDERS' }];
  batch.items[1]!.verification!.identity = identity;
  batch.items[1]!.verification!.fingerprint = await savedTestArtifactFingerprint(actual, identity);
  await f.service.publishDatabaseTable({ resourceId: 'db1', tableId: 'draft1' });
  return batch;
}

async function invokeRuntime(
  f: ReturnType<typeof harness>,
  batch: BatchProgress,
  mutateAfterExecution?: (state: RuntimeAppStateStore) => void,
  name = 'mcp__locode_test__run_saved_test_cases',
  input: object = { fileId: 'api1' },
) {
  const appState = new RuntimeAppStateStore({
    permissionMode: 'default',
    todos: [],
    batchProgress: batch,
  });
  if (mutateAfterExecution) {
    const execute = f.service.runSavedTestsWithAcceptance.bind(f.service);
    f.service.runSavedTestsWithAcceptance = async (...args) => {
      const result = await execute(...args);
      mutateAfterExecution(appState);
      return result;
    };
  }
  const tool = createLocodeArtifactRuntimeTools(f.service, {
    skillProvider: {
      readSkills: new Set(['locode', 'locode-api', 'locode-db']),
      nativeSkillsReady: () => true,
    },
  }).find((item) => item.name === name)!;
  const iterator = tool.execute(input, {
    toolUseId: 'saved-proof',
    services: {
      appState,
      sessionId: 'session1',
      currentDirectory: '',
      permissionChannel: {
        async *request() {
          yield* [];
          return { behavior: 'allow' };
        },
      },
    },
  } as never);
  let next = await iterator.next();
  while (!next.done) next = await iterator.next();
  return { appState, result: next.value };
}

async function nativeAcceptancePlan(f: ReturnType<typeof harness>, batch: BatchProgress) {
  const identity = {
    applicationId: 'app1',
    planDocId: 'native-plan',
    generation: '7',
    nodeRevision: '1',
    contentRevision: '1',
  };
  f.setPlan(
    renderBusinessPlan('# Development plan\n', projectBusinessProgress(batch, { identity })),
  );
  const read = await f.service.readBusinessProgress({ planDocId: 'native-plan' });
  return {
    planDocId: 'native-plan',
    expectedGeneration: '7',
    expectedNodeRevision: '1',
    expectedContentRevision: '1',
    expectedDigest: read.digest!,
  };
}

const nativeSkills = {
  readSkills: new Set(['locode', 'locode-api', 'locode-db']),
  nativeSkillsReady: () => true,
};

test('stdio ordinary plan selection retains native saved execution but cannot supply a trusted ledger', async () => {
  const f = harness();
  const batch = await registeredBatch(f);
  const acceptancePlan = await nativeAcceptancePlan(f, batch);
  const before = f.plan();
  const result = (await executeLocodeArtifactTool(
    f.service,
    'mcp__locode_test__run_saved_test_cases',
    { fileId: 'api1', acceptancePlan },
  )) as Record<string, any>;
  assert.equal(f.executions(), 1);
  assert.equal(f.commits(), 1, 'only the saved result metadata is committed');
  assert.equal(f.plan(), before, 'proof stage is not automatically persisted into the shared plan');
  assert.equal(result.acceptancePlan.state, 'unverified', JSON.stringify(result));
  assert.equal(result.acceptancePlan.bindingMatched, true);
  assert.equal(result.progressStage, undefined);
  assert.equal(result.targetResults[0].acceptance.acceptance.state, 'unverified');
  assert.equal(result.targetResults[0].runtimeRun.status, 'completed');
});

test('ordinary plan selection preserves both native publication operations without fabricating plan acceptance', async () => {
  for (const kind of ['api', 'db'] as const) {
    const f = harness('normal', kind);
    const batch = kind === 'api' ? await registeredBatch(f) : await registeredDatabaseBatch(f);
    const acceptancePlan = await nativeAcceptancePlan(f, batch);
    const result = (await executeLocodeArtifactTool(
      f.service,
      kind === 'api' ? 'mcp__locode_artifact__publish' : 'mcp__locode_db__publish_table',
      kind === 'api'
        ? {
            fileId: 'api1',
            fileType: 'api',
            confirmPublish: true,
            expectedDraftDigest: 'native-digest-1',
            acceptancePlan,
          }
        : {
            resourceId: 'db1',
            tableId: 'draft1',
            fingerprint: 'native-db-preview',
            confirmPublish: true,
            acceptancePlan,
          },
      nativeSkills,
    )) as Record<string, any>;
    assert.equal(f.publications() + f.dbPublications(), 1);
    assert.equal(f.commits(), 0);
    assert.equal(result.acceptancePlan.state, 'unverified', JSON.stringify(result));
    assert.equal(result.acceptancePlan.bindingMatched, true);
    assert.equal(result.progressStage, undefined);
  }
});

test('stale explicit plan never falls back to a private browser ledger and still executes the authorized native runner once', async () => {
  const f = harness();
  const batch = await registeredBatch(f);
  const acceptancePlan = await nativeAcceptancePlan(f, batch);
  f.changePlan();
  const { appState, result } = await invokeRuntime(
    f,
    batch,
    undefined,
    'mcp__locode_test__run_saved_test_cases',
    { fileId: 'api1', acceptancePlan },
  );
  assert.equal(result.isError, undefined);
  assert.equal(f.executions(), 1);
  const output = result.data as Record<string, any>;
  assert.equal(output.acceptancePlan.state, 'unverified');
  assert.equal(output.progressStage, undefined);
  assert.equal(output.targetResults[0].acceptance.evidence, undefined);
  assert.equal(appState.get().batchProgress!.businessEvidence, undefined);
});

test('plan changing after native execution prevents progress staging without replaying the operation or discarding its real result', async () => {
  const f = harness();
  const batch = await registeredBatch(f);
  const acceptancePlan = await nativeAcceptancePlan(f, batch);
  const execute = f.service.runSavedTestsWithAcceptance.bind(f.service);
  f.service.runSavedTestsWithAcceptance = async (...args) => {
    const result = await execute(...args);
    f.changePlan();
    return result;
  };
  const result = (await executeLocodeArtifactTool(
    f.service,
    'mcp__locode_test__run_saved_test_cases',
    { fileId: 'api1', acceptancePlan },
  )) as Record<string, any>;
  assert.equal(f.executions(), 1);
  assert.equal(result.targetResults[0].acceptance.evidence, undefined);
  assert.equal(result.targetResults[0].runtimeRun.status, 'completed');
  assert.equal(result.acceptancePlan.state, 'unverified');
  assert.equal(result.progressStage, undefined);
});

test('all three public acceptancePlan schemas reject client proof before native IO', async () => {
  const f = harness();
  for (const [name, fields] of [
    ['mcp__locode_test__run_saved_test_cases', { fileId: 'api1' }],
    ['mcp__locode_artifact__publish', { fileId: 'api1', fileType: 'api' }],
    ['mcp__locode_db__publish_table', { resourceId: 'db1', tableId: 'draft1' }],
  ] as const) {
    await assert.rejects(
      executeLocodeArtifactTool(
        f.service,
        name,
        {
          ...fields,
          acceptancePlan: {
            planDocId: 'native-plan',
            expectedGeneration: '7',
            expectedNodeRevision: '1',
            expectedContentRevision: '1',
            expectedDigest: 'a'.repeat(64),
            evidence: { state: 'passed' },
          },
        },
        nativeSkills,
      ),
      /invalid|additional/i,
    );
  }
  assert.equal(f.executions() + f.publications() + f.dbPublications() + f.commits(), 0);
});

test('fresh source changes and unknown native publication readback cannot create an explicit-plan proof stage', async () => {
  const changed = harness();
  const changedPlan = await nativeAcceptancePlan(changed, await registeredBatch(changed));
  changed.changeRequirements();
  const execution = (await executeLocodeArtifactTool(
    changed.service,
    'mcp__locode_test__run_saved_test_cases',
    { fileId: 'api1', acceptancePlan: changedPlan },
  )) as Record<string, any>;
  assert.equal(changed.executions(), 1);
  assert.equal(execution.acceptancePlan.state, 'unverified');
  assert.equal(execution.targetResults[0].acceptance.evidence, undefined);
  assert.equal(execution.progressStage, undefined);
  const unknown = harness('unknown-publication-readback');
  const unknownPlan = await nativeAcceptancePlan(unknown, await registeredBatch(unknown));
  const publication = (await executeLocodeArtifactTool(
    unknown.service,
    'mcp__locode_artifact__publish',
    {
      fileId: 'api1',
      fileType: 'api',
      confirmPublish: true,
      expectedDraftDigest: 'native-digest-1',
      acceptancePlan: unknownPlan,
    },
    nativeSkills,
  )) as Record<string, any>;
  assert.equal(unknown.publications(), 1);
  assert.equal(publication.acceptancePlan.state, 'unverified');
  assert.equal(
    publication.acceptance,
    undefined,
    'ordinary Markdown selection supplies no trusted publication proof',
  );
  assert.equal(publication.progressStage, undefined);
});

test('explicit-plan publication preview retains the plan binding in its native confirmation input without generating proof', async () => {
  const f = harness();
  const acceptancePlan = await nativeAcceptancePlan(f, await registeredBatch(f));
  const preview = (await executeLocodeArtifactTool(
    f.service,
    'mcp__locode_artifact__publish',
    { fileId: 'api1', fileType: 'api', acceptancePlan },
    nativeSkills,
  )) as Record<string, any>;
  assert.equal(f.publications(), 0);
  assert.equal(preview.progressStage, undefined);
  assert.equal(
    preview.acceptance,
    undefined,
    'publication preview cannot supply acceptance evidence',
  );
  assert.equal(preview.acceptancePlan.state, 'unverified');
  assert.deepEqual(preview.nextAction.input.acceptancePlan, acceptancePlan);
});

test('actual runtime caller records the current trusted receipt in the existing ledger instead of accepting public proof input', async () => {
  const f = harness();
  const batch = await registeredBatch(f);
  batch.businessEvidence = [
    {
      target: '/workspace/orders.api.json',
      layer: 'runtime',
      source: 'test-run',
      evidenceId: 'old-receipt',
      fingerprint: batch.items[1]!.verification!.fingerprint!,
      checkedAt: 1,
      state: 'passed',
      historical: true,
      requirements: { ...batch.items[1]!.verification!.requirements },
      dependencies: {},
    },
  ];
  const { appState, result } = await invokeRuntime(f, batch);
  assert.equal(result.isError, undefined);
  assert.equal(f.executions(), 1);
  const receipts = appState.get().batchProgress!.businessEvidence!;
  assert.equal(receipts.length, 1);
  assert.equal(receipts[0]!.state, 'passed');
  assert.equal(receipts[0]!.historical, undefined);
  assert.notEqual(receipts[0]!.evidenceId, 'old-receipt');
  const tool = createLocodeArtifactRuntimeTools(f.service).find(
    (item) => item.name === 'mcp__locode_test__run_saved_test_cases',
  )!;
  assert.equal(JSON.stringify(tool.inputSchema).includes('businessEvidence'), false);
  assert.equal(JSON.stringify(tool.inputSchema).includes('evidence'), false);
});

test('confirmed actual API publication records only published proof and reconciles lost acknowledgment by fresh native status', async () => {
  for (const mode of ['normal', 'lost-publication-ack'] as const) {
    const f = harness(mode);
    const batch = await registeredBatch(f);
    const { appState, result } = await invokeRuntime(
      f,
      batch,
      undefined,
      'mcp__locode_artifact__publish',
      {
        fileId: 'api1',
        fileType: 'api',
        confirmPublish: true,
        expectedDraftDigest: 'native-digest-1',
      },
    );
    assert.equal(result.isError, undefined, result.content);
    assert.equal(f.publications(), 1);
    assert.equal(f.executions(), 0);
    assert.ok(appState.get().batchProgress!.businessEvidence, result.content);
    const proof = appState.get().batchProgress!.businessEvidence![0]!;
    assert.equal(proof.layer, 'published');
    assert.equal(proof.state, 'passed');
    assert.equal(proof.fingerprint, batch.items[1]!.verification!.fingerprint);
    assert.match(proof.evidenceId, /^host-publication-observation:/);
  }
});

test('publication preview and unknown native status never become proof; an incomplete ledger does not suppress an authorized publication', async () => {
  const preview = harness();
  const batch = await registeredBatch(preview);
  const read = await invokeRuntime(preview, batch, undefined, 'mcp__locode_artifact__publish', {
    fileId: 'api1',
    fileType: 'api',
  });
  assert.equal(preview.publications(), 0);
  assert.equal(read.appState.get().batchProgress!.businessEvidence, undefined);
  const uncertain = harness('unknown-publication-readback');
  const uncertainBatch = await registeredBatch(uncertain);
  const unknown = await invokeRuntime(
    uncertain,
    uncertainBatch,
    undefined,
    'mcp__locode_artifact__publish',
    {
      fileId: 'api1',
      fileType: 'api',
      confirmPublish: true,
      expectedDraftDigest: 'native-digest-1',
    },
  );
  assert.equal(uncertain.publications(), 1);
  assert.equal(unknown.appState.get().batchProgress!.businessEvidence, undefined);
  const unbound = harness();
  const old = await registeredBatch(unbound);
  delete old.items[1]!.verification!.identity!.generation;
  const actual = await invokeRuntime(unbound, old, undefined, 'mcp__locode_artifact__publish', {
    fileId: 'api1',
    fileType: 'api',
    confirmPublish: true,
    expectedDraftDigest: 'native-digest-1',
  });
  assert.equal(actual.result.isError, undefined, actual.result.content);
  assert.equal(unbound.publications(), 1);
  assert.equal(actual.appState.get().batchProgress!.businessEvidence, undefined);
});

test('actual native DB publication attaches only draft-target published proof using the original attempt and generation gate', async () => {
  const f = harness('normal', 'db');
  const batch = await registeredDatabaseBatch(f);
  const { appState, result } = await invokeRuntime(
    f,
    batch,
    undefined,
    'mcp__locode_db__publish_table',
    {
      resourceId: 'db1',
      tableId: 'draft1',
      fingerprint: 'native-db-preview',
      confirmPublish: true,
    },
  );
  assert.equal(result.isError, undefined, result.content);
  assert.equal(f.dbPublications(), 1);
  const proof = appState.get().batchProgress!.businessEvidence?.[0];
  assert.ok(proof, result.content);
  assert.equal(proof.evidenceId, 'native-db-attempt');
  assert.equal(proof.target, 'locode-db://draft/db1/draft1');
  assert.equal(proof.layer, 'published');
  assert.equal(proof.state, 'passed');
});

test('changed DB definitions and lost native acknowledgment do not yield proof or cause publication replay', async () => {
  for (const mode of ['db-definition-change', 'lost-db-ack'] as const) {
    const f = harness(mode, 'db');
    const batch = await registeredDatabaseBatch(f);
    const { appState, result } = await invokeRuntime(
      f,
      batch,
      undefined,
      'mcp__locode_db__publish_table',
      {
        resourceId: 'db1',
        tableId: 'draft1',
        fingerprint: 'native-db-preview',
        confirmPublish: true,
      },
    );
    assert.equal(f.dbPublications(), 1);
    assert.equal(appState.get().batchProgress!.businessEvidence, undefined);
    assert.equal(result.isError, mode === 'lost-db-ack' ? true : undefined);
  }
});

test('a concurrent requirement change keeps the actual receipt in output but prevents attaching it to the new ledger version', async () => {
  const f = harness();
  const batch = await registeredBatch(f);
  const { appState, result } = await invokeRuntime(f, batch, (state) =>
    state.set((current) => {
      const next = structuredClone(current.batchProgress!);
      next.requirements!.rows[0]!.revision = 'new-requirement-version';
      next.items[1]!.verification!.requirements = { 'REQ-1': 'new-requirement-version' };
      return { ...current, batchProgress: next };
    }),
  );
  assert.equal(f.executions(), 1);
  assert.equal(
    (result.data as LocodeSavedTestCasesRunResult).targetResults[0]!.acceptance?.evidence?.state,
    'passed',
  );
  assert.equal(appState.get().batchProgress!.businessEvidence, undefined);
});

test('actual saved executor returns requirement-bound runtime proof while preserving native metadata versions', async () => {
  const f = harness();
  const batch = await registeredBatch(f);
  const result = (await f.service.runSavedTestsWithAcceptance(
    { fileId: 'api1' },
    batch,
  )) as LocodeSavedTestCasesRunResult;
  const target = result.targetResults[0]!;
  assert.equal(f.executions(), 1);
  assert.equal(f.commits(), 1);
  assert.equal(target.persistence?.status, 'saved');
  assert.equal(target.acceptance?.evidence?.state, 'passed', JSON.stringify(target.acceptance));
  assert.equal(target.acceptance?.evidence?.fingerprint, batch.items[1]!.verification!.fingerprint);
  assert.deepEqual(target.acceptance?.observation?.storageBefore, {
    nodeRevision: '1',
    contentRevision: '1',
  });
  assert.deepEqual(target.acceptance?.observation?.storageAfter, {
    nodeRevision: '2',
    contentRevision: '2',
  });
});

test('CAS rejects a concurrent implementation edit without overwriting it or rerunning business work', async () => {
  const f = harness('edit-during-run');
  const batch = await registeredBatch(f);
  const result = (await f.service.runSavedTestsWithAcceptance(
    { fileId: 'api1' },
    batch,
  )) as LocodeSavedTestCasesRunResult;
  assert.equal(f.executions(), 1);
  assert.equal(f.commits(), 1);
  assert.equal(f.api().optDesc, 'Concurrent implementation edit');
  assert.equal(result.targetResults[0]!.persistence?.status, 'failed');
  assert.equal(result.targetResults[0]!.runtimeRun?.cases[0]?.result.status, 'passed');
  assert.equal(result.targetResults[0]!.acceptance?.evidence, undefined);
});

test('lost metadata acknowledgment retains durable run receipt and reconciles only the original operation', async () => {
  const f = harness('lost-metadata-ack');
  const batch = await registeredBatch(f);
  const result = (await f.service.runSavedTestsWithAcceptance(
    { fileId: 'api1' },
    batch,
  )) as LocodeSavedTestCasesRunResult;
  const target = result.targetResults[0]!;
  assert.equal(f.executions(), 1);
  assert.equal(f.commits(), 1);
  assert.equal(target.persistence?.status, 'unknown');
  assert.equal(target.persistence?.automaticExecutionRetryAllowed, false);
  const stage = await f.repository.get<Array<{ savedTestRun?: unknown }>>(
    target.persistence!.stageId,
  );
  assert.ok(stage?.payload[0]?.savedTestRun);
  assert.equal(stage?.workspaceCommitPending, true);
  await f.service.commitStage(target.persistence!.stageId);
  assert.equal(f.executions(), 1);
  assert.equal(f.commits(), 1);
});

test('unknown business response cannot become runtime acceptance after result metadata is saved', async () => {
  const f = harness('lost-business-ack');
  const batch = await registeredBatch(f);
  const result = (await f.service.runSavedTestsWithAcceptance(
    { fileId: 'api1' },
    batch,
  )) as LocodeSavedTestCasesRunResult;
  assert.equal(f.executions(), 1);
  assert.equal(result.targetResults[0]!.runtimeRun?.cases[0]?.outcome, 'unknown');
  assert.equal(result.targetResults[0]!.acceptance?.acceptance.state, 'unknown');
  assert.equal(result.targetResults[0]!.acceptance?.evidence, undefined);
});

test('old or missing ledger generation remains unverified while the authorized runner still executes once', async () => {
  const f = harness();
  const batch = await registeredBatch(f);
  delete batch.items[1]!.verification!.identity!.generation;
  const result = (await f.service.runSavedTestsWithAcceptance(
    { fileId: 'api1' },
    batch,
  )) as LocodeSavedTestCasesRunResult;
  assert.equal(f.executions(), 1);
  assert.equal(result.targetResults[0]!.acceptance?.evidence, undefined);
  assert.match(result.targetResults[0]!.acceptance!.acceptance.reason!, /generation/);
});
