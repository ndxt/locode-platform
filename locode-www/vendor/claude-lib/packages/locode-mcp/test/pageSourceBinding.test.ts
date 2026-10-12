import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';
import { mergeLocodePageDraftToSchema } from '../src/pageDraft.js';
import {
  createBusinessProgressPageHostCapture,
  savedTestArtifactFingerprint,
  savedTestCaseDefinitionFingerprint,
  type BatchProgress,
  type BusinessProgressRuntimeCase,
} from '@local/claude-code-agent-core/browser';

async function fixture() {
  const pagePath = '/workspace/orders.page.json';
  const sourcePath = '/workspace/requirements.md';
  const gatewayPath = '/workspace/call.api.json';
  const definition = {
    caseId: 'case',
    enabled: true,
    content: { kind: 'page', steps: [{ type: 'assertState', value: 'loaded', expected: true }] },
  };
  const pageDraft = {
    pageId: 'page',
    pageName: 'Orders',
    moduleId: 'business',
    applicationId: 'app',
    pageDefinition: { body: { component: 'Container' } },
    dataStructure: { state: { loaded: { default: true } }, tests: [definition] },
  };
  const apiDraft = {
    optApiId: 'api',
    optName: 'Fixture Gateway',
    applicationId: 'app',
    moduleId: 'business',
    schemaProps: {
      gatewayEditorDocument: {
        id: 'api',
        name: 'Fixture Gateway',
        type: 'api-gateway',
        nodes: [
          {
            id: 'start',
            kind: 'start',
            label: 'Start',
            position: { x: 0, y: 0 },
            config: { httpMethod: 'POST', path: '/fixture' },
          },
          {
            id: 'end',
            kind: 'end',
            label: 'End',
            position: { x: 100, y: 0 },
            config: { resultType: 'data' },
          },
        ],
        edges: [
          {
            id: 'edge',
            source: 'start',
            sourceHandle: 'request',
            target: 'end',
            targetHandle: 'input',
          },
        ],
      },
    },
  };
  let actual = mergeLocodePageDraftToSchema(pageDraft);
  let generation = '7';
  let revision = '1';
  const requirement = 'Complete page behavior';
  const requests: string[] = [];
  const service = new LocodeArtifactService({
    baseUrl: 'https://fixture.test',
    applicationId: 'app',
    projectGeneration: '7',
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      requests.push(`${init?.method ?? 'GET'} ${path}`);
      let data: unknown;
      if (path.endsWith('/app/workspace/app/snapshot'))
        data = {
          mode: 'v2',
          generation,
          revision,
          fileTree: {
            version: 1,
            applicationId: 'app',
            tombstones: [],
            nodes: [
              {
                id: 'page-node',
                remoteId: 'page',
                fileType: 'page',
                type: 'file',
                name: 'orders.page.json',
                parentId: null,
                remoteModuleId: 'business',
                nodeRevision: revision,
                contentRevision: revision,
              },
              {
                id: 'req-node',
                remoteId: 'req',
                fileType: 'md',
                type: 'file',
                name: 'requirements.md',
                parentId: null,
                docType: 'requirement',
                nodeRevision: '1',
                contentRevision: '1',
              },
              {
                id: 'api-node',
                remoteId: 'api',
                fileType: 'api',
                type: 'file',
                name: 'call.api.json',
                parentId: null,
                remoteModuleId: 'business',
                nodeRevision: '1',
                contentRevision: '1',
              },
            ],
          },
        };
      else if (path.endsWith('/app/info/app'))
        data = { applicationId: 'app', generation, appName: 'Fixture' };
      else if (path.endsWith('/app/module/list/app'))
        data = [{ moduleId: 'business', applicationId: 'app', moduleName: 'Business' }];
      else if (path.endsWith('/page/info/draft/query')) data = [pageDraft];
      else if (path.endsWith('/dde/info/draft/query')) data = [apiDraft];
      else if (path.endsWith('/flow/define/draft/query')) data = [];
      else if (path.endsWith('/dde/info/draft/api')) data = apiDraft;
      else if (path.endsWith('/app/document/list/app'))
        data = [
          { docId: 'req', docName: 'Requirements', applicationId: 'app', docType: 'requirement' },
        ];
      else if (path.endsWith('/page/info/draft/page'))
        data = { ...pageDraft, pageDefinition: actual, dataStructure: {} };
      else if (path.endsWith('/app/workspace/app/contents:batch'))
        data = {
          items: [
            {
              status: 'ok',
              draft: {
                docId: 'req',
                applicationId: 'app',
                docType: 'requirement',
                docContent: requirement,
              },
            },
          ],
        };
      else throw new Error(`Unexpected native request: ${init?.method ?? 'GET'} ${path}`);
      return Response.json({ code: 0, data });
    },
  });
  const identity = {
    applicationId: 'app',
    generation: '7',
    fileId: 'page',
    fileType: 'page',
    moduleId: 'business',
  };
  const reqIdentity = { applicationId: 'app', generation: '7', fileId: 'req', fileType: 'md' };
  const pageFp = await savedTestArtifactFingerprint(actual, identity);
  const sourceFp = await savedTestArtifactFingerprint(requirement, reqIdentity);
  const gatewayIdentity = {
    applicationId: 'app',
    generation: '7',
    fileId: 'api',
    fileType: 'api',
    moduleId: 'business',
  };
  const gatewayBody = (await service.readFile({ fileId: 'api', fileType: 'api' })).content;
  const gatewayFp = await savedTestArtifactFingerprint(gatewayBody, gatewayIdentity);
  const gatewayDataFp = await savedTestArtifactFingerprint(gatewayBody, {});
  const verified = (
    fp: string,
    nativeIdentity: Record<string, string>,
    requirements: Record<string, string> = {},
  ) => ({
    saved: true,
    valid: true,
    checksPassed: true,
    readback: 'matched' as const,
    fingerprint: fp,
    identity: nativeIdentity,
    requirements,
    dependencies: {},
    checkedAt: 1,
    details: [],
  });
  const batch: BatchProgress = {
    id: 'batch',
    objective: 'Page acceptance',
    scopes: [
      { id: 'batch', objective: 'Page acceptance', targets: [sourcePath, gatewayPath, pagePath] },
    ],
    items: [
      {
        path: sourcePath,
        status: 'completed',
        checks: [{ pointer: '', equals: requirement }],
        verification: verified(sourceFp, reqIdentity),
      },
      {
        path: pagePath,
        status: 'completed',
        dependencies: [gatewayPath],
        checks: [{ pointer: '/body/component', equals: 'Container' }],
        verification: {
          ...verified(pageFp, identity, { REQ: 'req-v1' }),
          dependencies: { [gatewayPath]: gatewayFp },
        },
      },
      {
        path: gatewayPath,
        status: 'completed',
        checks: [{ pointer: '/type', equals: 'api-gateway' }],
        verification: verified(gatewayFp, gatewayIdentity),
      },
    ],
    requirements: {
      source: sourcePath,
      sourceFingerprint: sourceFp,
      knownIds: ['REQ'],
      rows: [
        {
          id: 'REQ',
          criterion: 'Page behaves correctly',
          revision: 'req-v1',
          checks: [{ target: pagePath, pointer: '/body/component', equals: 'Container' }],
        },
      ],
    },
  };
  let calls = 0;
  const invoke = async (
    options: {
      differentMountedBody?: boolean;
      differentCase?: boolean;
      history?: boolean;
      changeGeneration?: boolean;
      lastRunOnly?: boolean;
      differentLoadedGateway?: boolean;
    } = {},
  ) => {
    calls++;
    const startedAt = Date.now();
    const result = {
      status: 'passed' as const,
      duration: 1,
      assertionResults: [{ name: 'Actual state', passed: true }],
      requestLogs: [],
    };
    const captured: BusinessProgressRuntimeCase = {
      caseId: 'case',
      applicationId: 'app',
      targetFileId: 'page',
      targetFileType: 'page',
      kind: 'page',
      executor: 'page-host',
      outcome: 'completed',
      executedTargetFileIds: ['page', 'api'],
      runId: 11,
      startedAt,
      completedAt: Date.now(),
      expectedAssertions: 1,
      pageSteps: 1,
      result,
    };
    const hostCapture = createBusinessProgressPageHostCapture();
    hostCapture.observe(result, {
      applicationId: 'app',
      generation: '7',
      nativeFileId: 'page',
      fileType: 'page',
      sourceFingerprint: options.differentMountedBody
        ? 'local-unsaved-body'
        : await savedTestArtifactFingerprint(actual, {}),
      definitionFingerprint: options.differentCase
        ? 'local-unsaved-case'
        : await savedTestCaseDefinitionFingerprint(definition),
      gatewayFingerprints: {
        api: options.differentLoadedGateway ? 'local-unsaved-gateway' : gatewayDataFp,
      },
      runId: 11,
      startedAt,
      completedAt: captured.completedAt,
    });
    hostCapture.capture(result, captured);
    if (options.changeGeneration) generation = '8';
    if (options.lastRunOnly) {
      actual = { ...actual, tests: [{ ...definition, lastRun: { status: 'passed' } }] };
      revision = '2';
    }
    return {
      status: 'completed',
      targetResults: [
        {
          targetFileId: 'page-node',
          nativeTargetFileId: 'page',
          runtimeRun: {
            status: 'completed',
            runId: 11,
            requiredCaseIds: ['case'],
            cases: [options.history ? structuredClone(captured) : captured],
          },
        },
      ],
    };
  };
  return { service, batch, invoke, calls: () => calls, requests };
}

test('shared native saved-test caller matches actual host source and case with both native readbacks despite lastRun CAS changes', async () => {
  const f = await fixture();
  const output = (await f.service.runSavedTestsWithAcceptance(
    { targetIds: ['page-node'] },
    f.batch,
    () => f.invoke({ lastRunOnly: true }),
  )) as any;
  assert.equal(f.calls(), 1);
  assert.equal(
    output.targetResults[0].acceptance.acceptance.state,
    'verified',
    JSON.stringify(output),
  );
  assert.equal(output.targetResults[0].acceptance.evidence.layer, 'runtime');
  assert.ok(f.requests.filter((path) => path.endsWith('/page/info/draft/page')).length >= 2);
  assert.ok(
    f.requests.every((path) => path.startsWith('GET ') || path.endsWith('/contents:batch')),
  );
});

for (const options of [
  { differentMountedBody: true },
  { differentCase: true },
  { history: true },
  { changeGeneration: true },
  { differentLoadedGateway: true },
]) {
  test(`shared caller withholds mismatched/history page proof without replay ${JSON.stringify(options)}`, async () => {
    const f = await fixture();
    const output = (await f.service.runSavedTestsWithAcceptance(
      { targetIds: ['page-node'] },
      f.batch,
      () => f.invoke(options),
    )) as any;
    assert.equal(f.calls(), 1);
    assert.equal(output.targetResults[0].runtimeRun.cases[0].result.status, 'passed');
    assert.equal(output.targetResults[0].acceptance.evidence, undefined);
    assert.equal(output.targetResults[0].acceptance.acceptance.state, 'unverified');
    assert.equal(output.targetResults[0].acceptance.automaticRetryAllowed, false);
  });
}
