import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import test from 'node:test';
import { validateGatewayApiStaticDocument } from '@shenbi/schema';
import { LocodeArtifactService } from '../src/artifactService.js';
import { LocodeBackendClient, LocodeBackendError } from '../src/client.js';
import type { LocodeArtifactInput } from '../src/types.js';

const execFileAsync = promisify(execFile);
const json = (data: unknown, code = 0, status = 200) =>
  new Response(JSON.stringify({ code, data }), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const page: LocodeArtifactInput = {
  fileType: 'page',
  content: {
    id: 'page-main',
    name: 'Page',
    body: { id: 'root', component: 'Container', children: [] },
    methods: { load: { body: [{ type: 'callGateway', gatewayFileId: 'api-existing' }] } },
  },
};

function referenceFixture(read: () => Response | Promise<Response>, client?: LocodeBackendClient) {
  let draftReads = 0;
  const requests: string[] = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    const path = new URL(String(url)).pathname;
    requests.push(`${init?.method ?? 'GET'} ${path}`);
    if (path.endsWith('/snapshot'))
      return json({
        mode: 'v2',
        generation: '7',
        revision: '1',
        fileTree: { version: 1, applicationId: 'app1', nodes: [], tombstones: [] },
      });
    if (path.endsWith('/dde/info/draft/api-existing')) {
      draftReads++;
      return await read();
    }
    throw new Error(`Unexpected native request: ${path}`);
  };
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    projectGeneration: '7',
    baseUrl: 'https://locode.invalid',
    fetchImpl,
    ...(client ? { client } : {}),
  });
  return { service, fetchImpl, requests, draftReads: () => draftReads };
}

const nativeApi = () =>
  json({
    optApiId: 'api-existing',
    applicationId: 'app1',
    optName: 'Existing API',
    moduleId: 'business',
    taskType: 'G',
    dataOptDescJson: { nodes: [], edges: [] },
  });

for (const [label, response] of [
  ['HTTP 401', () => json(undefined, 401, 401)],
  ['HTTP 403', () => json(undefined, 403, 403)],
  ['business 403', () => json(undefined, 403)],
  ['business 500', () => json(undefined, 500)],
  ['HTTP 500 without a transient classification', () => json(undefined, 500, 500)],
] as const) {
  for (const operation of ['validate', 'stage'] as const) {
    test(`${operation} preserves ${label} reference failures after one read`, async () => {
      const f = referenceFixture(response);
      await assert.rejects(
        operation === 'validate'
          ? f.service.validateArtifactsWithContext([page])
          : f.service.stageArtifacts([page]),
        LocodeBackendError,
      );
      assert.equal(f.draftReads(), 1);
      assert.ok(f.requests.every((request) => request.startsWith('GET ')));
    });
  }
}

for (const [label, response] of [
  ['HTTP 404', () => json(undefined, 404, 404)],
  ['business 404', () => json(undefined, 404)],
] as const) {
  test(`${label} is the only missing-reference outcome and is not retried`, async () => {
    const f = referenceFixture(response);
    const result = await f.service.validateArtifactsWithContext([page]);
    assert.equal(result.ok, false);
    assert.ok(result.issues.some((issue) => issue.code === 'gateway-artifact-reference-missing'));
    assert.equal(f.draftReads(), 1);
  });
}

test('reference identity/protocol failures are neither retried nor reported as missing', async () => {
  const f = referenceFixture(() => json({ optApiId: 'foreign', applicationId: 'another-app' }));
  await assert.rejects(f.service.validateArtifactsWithContext([page]), /identity|application/);
  assert.equal(f.draftReads(), 1);
});

test('transient reference reads are bounded and may recover without changing candidates', async () => {
  let attempt = 0;
  const f = referenceFixture(() => (++attempt < 3 ? json(undefined, 503, 503) : nativeApi()));
  const before = structuredClone(page);
  const result = await f.service.validateArtifactsWithContext([page]);
  assert.equal(result.ok, true, JSON.stringify(result.issues));
  assert.equal(f.draftReads(), 3);
  assert.deepEqual(page, before);
});

test('exhausted transient reference reads preserve the failure instead of inventing absence', async () => {
  const f = referenceFixture(() => json(undefined, 503, 503));
  await assert.rejects(f.service.validateArtifactsWithContext([page]), LocodeBackendError);
  assert.equal(f.draftReads(), 3);
});

test('a recognized fetch transport failure may recover within the reference attempt bound', async () => {
  let attempt = 0;
  const f = referenceFixture(() => {
    if (++attempt === 1) throw new TypeError('fetch failed');
    return nativeApi();
  });
  assert.equal((await f.service.validateArtifactsWithContext([page])).ok, true);
  assert.equal(f.draftReads(), 2);
});

test('reference retry respects an explicit native Retry-After', async () => {
  const times: number[] = [];
  const f = referenceFixture(() => {
    times.push(Date.now());
    if (times.length > 1) return nativeApi();
    const response = json(undefined, 503, 503);
    response.headers.set('Retry-After', '0.4');
    return response;
  });
  assert.equal((await f.service.validateArtifactsWithContext([page])).ok, true);
  assert.equal(f.draftReads(), 2);
  assert.ok(times[1]! - times[0]! >= 350, 'must not retry using the shorter default delay');
});

for (const retryAfterMs of [2_000, 2 ** 32]) {
  test(`a ${retryAfterMs}ms Retry-After is surfaced unchanged without a long local wait`, async () => {
    const error = new LocodeBackendError(
      'Reference service busy',
      503,
      undefined,
      undefined,
      'http',
      retryAfterMs,
    );
    const f = referenceFixture(() => {
      throw error;
    });
    const controller = new AbortController();
    const watchdog = setTimeout(() => controller.abort(new Error('Test local wait watchdog')), 500);
    try {
      await assert.rejects(
        f.service.withRequestSignal(controller.signal).validateArtifactsWithContext([page]),
        (actual) => actual === error,
      );
      assert.equal(f.draftReads(), 1);
    } finally {
      clearTimeout(watchdog);
    }
  });
}

test('Retry-After cannot exceed the remaining cumulative reference wait budget', async () => {
  let attempt = 0;
  const error = new LocodeBackendError('Still busy', 503, undefined, undefined, 'http', 800);
  const f = referenceFixture(() => {
    if (++attempt === 1) return json(undefined, 503, 503);
    throw error;
  });
  await assert.rejects(
    f.service.validateArtifactsWithContext([page]),
    (actual) => actual === error,
  );
  assert.equal(f.draftReads(), 2);
});

for (const name of ['AbortError', 'TimeoutError']) {
  test(`${name} is returned unchanged without another reference attempt`, async () => {
    const error = new DOMException('Reference read interrupted', name);
    const f = referenceFixture(() => {
      throw error;
    });
    await assert.rejects(
      f.service.validateArtifactsWithContext([page]),
      (actual) => actual === error,
    );
    assert.equal(f.draftReads(), 1);
  });
}

test('a scoped cancellation interrupts reference backoff and prevents the next native request', async () => {
  const controller = new AbortController();
  const reason = new DOMException('Stopped in reference backoff', 'AbortError');
  const f = referenceFixture(() => {
    setTimeout(() => controller.abort(reason), 10);
    return json(undefined, 503, 503);
  });
  const client = new LocodeBackendClient({
    baseUrl: 'https://locode.invalid',
    fetchImpl: f.fetchImpl,
  }).withRequestSignal(controller.signal);
  const scoped = new LocodeArtifactService({ applicationId: 'app1', client });
  const started = Date.now();
  await assert.rejects(scoped.validateArtifactsWithContext([page]), (actual) => actual === reason);
  assert.equal(f.draftReads(), 1);
  assert.ok(Date.now() - started < 500, 'cancellation must not wait through the retry backoff');
});

test('stage never converts a forbidden direct baseline into a create when inventory is unavailable', async () => {
  let applicationReads = 0;
  let forbiddenReads = 0;
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    baseUrl: 'https://fixture.invalid',
    fetchImpl: async (url) => {
      const path = new URL(String(url)).pathname;
      if (path.endsWith('/app/info/app1'))
        return ++applicationReads === 1
          ? json(undefined, 503, 503)
          : json({ applicationId: 'app1', generation: '7' });
      if (path.endsWith('/snapshot'))
        return json({
          mode: 'v2',
          generation: '7',
          revision: '1',
          fileTree: { version: 1, applicationId: 'app1', nodes: [], tombstones: [] },
        });
      if (path.endsWith('/page/info/draft/saved-page')) {
        forbiddenReads++;
        return json(undefined, 403, 403);
      }
      return json([]);
    },
  });
  await assert.rejects(
    service.stageArtifacts([
      {
        fileType: 'page',
        fileId: 'saved-page',
        content: {
          id: 'saved-page',
          name: 'Existing page',
          body: { id: 'root', component: 'Container', children: [] },
        },
      },
    ]),
    (error) => error instanceof LocodeBackendError && error.httpStatus === 403,
  );
  assert.equal(forbiddenReads, 1);
  assert.equal(applicationReads, 1, 'must fail before preparing a replacement create request');
});

// An old synchronous ancestor loop cannot be cancelled by a timer in its own event loop.
// Execute only the isolated in-memory fixture in a killable child; no real network is available.
const cycleProbe = `
  import { LocodeArtifactService } from ${JSON.stringify(new URL('../src/artifactService.ts', import.meta.url).href)};
  const action = process.argv[1];
  const nodes = [
    {id:'source',type:'directory',name:'Source',parentId:null},
    {id:'a',type:'directory',name:'A',parentId:'b'},
    {id:'b',type:'directory',name:'B',parentId:'a'},
  ];
  if (process.argv[2] === 'self') nodes[1].parentId = 'a';
  const service = new LocodeArtifactService({applicationId:'app1',baseUrl:'https://fixture.invalid',fetchImpl:async url => {
    const path = new URL(String(url)).pathname;
    const data = path.endsWith('/snapshot') ? {mode:'v2',generation:'7',revision:'1',fileTree:{version:1,applicationId:'app1',nodes,tombstones:[]}} : {applicationId:'app1',generation:'7'};
    return new Response(JSON.stringify({code:0,data}),{headers:{'content-type':'application/json'}});
  }});
  try {
    await service.validateFileOperations([action === 'move' ? {action:'move',nodeId:'source',targetParentId:'a'} : {action:'copy',nodeId:'a',targetParentId:null}]);
    console.log(JSON.stringify({outcome:'unexpected-success'}));
  } catch(error) {console.log(JSON.stringify({outcome:'rejected',name:error.name,message:error.message}));}
`;

for (const [action, cycle] of [
  ['move', 'pair'],
  ['copy', 'pair'],
  ['move', 'self'],
  ['copy', 'self'],
]) {
  test(`file ${action} rejects a ${cycle} cyclic native directory without blocking the caller`, async () => {
    const { stdout } = await execFileAsync(
      process.execPath,
      ['--import', 'tsx', '--input-type=module', '-e', cycleProbe, action!, cycle!],
      { timeout: 15_000, maxBuffer: 4096, windowsHide: true },
    );
    const result = JSON.parse(stdout.trim()) as { outcome: string; message: string };
    assert.equal(result.outcome, 'rejected');
    assert.match(result.message, /WORKSPACE_TREE_INVALID/);
  });
}

function countedApi() {
  let iterations = 0;
  const nodes = [
    { id: 'start', kind: 'start', config: { httpMethod: 'GET', path: '/example' } },
    { id: 'end', kind: 'end', config: {} },
  ];
  Object.defineProperty(nodes, 'forEach', {
    value: function (
      this: unknown[],
      callback: (value: unknown, index: number, array: unknown[]) => void,
    ) {
      iterations++;
      return Array.prototype.forEach.call(this, callback);
    },
  });
  const artifact: LocodeArtifactInput = {
    fileType: 'api',
    fileId: 'api-candidate',
    moduleId: 'business',
    content: {
      id: 'api-candidate',
      type: 'api-gateway',
      name: 'Candidate',
      meta: { moduleId: 'business', taskType: 'G', routeUrl: '/example' },
      nodes,
      edges: [],
    },
  };
  return { artifact, iterations: () => iterations };
}

test('one stage performs one complete static pass for the same unchanged candidate', async () => {
  const baseline = countedApi();
  const staticResult = validateGatewayApiStaticDocument(baseline.artifact.content!);
  assert.equal(staticResult.ok, false);
  assert.ok(baseline.iterations() > 0, 'the fixture must actually traverse the static validator');
  const candidate = countedApi();
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    fetchImpl: async () => {
      throw new Error('Invalid static candidate must perform zero backend IO');
    },
  });
  const result = await service.stageArtifacts([candidate.artifact]);
  assert.equal(result.ok, false);
  assert.equal(candidate.iterations(), baseline.iterations());
  const firstPasses = candidate.iterations();
  await service.stageArtifacts([candidate.artifact]);
  assert.equal(
    candidate.iterations(),
    firstPasses * 2,
    'another operation validates independently',
  );
});

test('context validation also reuses only its own complete static candidate', async () => {
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    fetchImpl: async () => {
      throw new Error('Invalid static candidate must perform zero backend IO');
    },
  });
  const baseline = countedApi();
  assert.equal(service.validateArtifacts([baseline.artifact]).ok, false);
  const candidate = countedApi();
  assert.equal((await service.validateArtifactsWithContext([candidate.artifact])).ok, false);
  assert.equal(candidate.iterations(), baseline.iterations());
});

test('module repair revalidates a body changed while native ownership was being resolved', async () => {
  const candidate: LocodeArtifactInput = {
    ...countedApi().artifact,
    moduleId: 'app1_files',
  };
  candidate.content!.nodes = [
    {
      id: 'start',
      kind: 'start',
      label: 'Start',
      position: { x: 0, y: 0 },
      config: { httpMethod: 'GET', path: '/example' },
    },
    {
      id: 'end',
      kind: 'end',
      label: 'End',
      position: { x: 240, y: 0 },
      config: { resultType: 'data', returnData: { __type__: 'variable', value: 'start' } },
    },
  ];
  candidate.content!.edges = [
    { id: 'edge', source: 'start', sourceHandle: 'request', target: 'end', targetHandle: 'result' },
  ];
  const methods: string[] = [];
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    baseUrl: 'https://fixture.invalid',
    fetchImpl: async (url, init) => {
      methods.push(init?.method ?? 'GET');
      const path = new URL(String(url)).pathname;
      if (path.endsWith('/app/info/app1')) return json({ applicationId: 'app1', generation: '7' });
      if (path.endsWith('/app/module/list/app1')) {
        candidate.content!.type = 'changed-invalid-type';
        return json([
          { applicationId: 'app1', moduleId: 'business', moduleName: 'Business', moduleType: 'C' },
        ]);
      }
      if (path.endsWith('/snapshot'))
        return json({
          mode: 'v2',
          generation: '7',
          revision: '1',
          fileTree: { version: 1, applicationId: 'app1', nodes: [], tombstones: [] },
        });
      if (path.endsWith('/dde/info/draft/api-candidate')) return json(undefined, 404, 404);
      return json([]);
    },
  });
  const result = await service.stageArtifacts([candidate]);
  assert.equal(result.ok, false);
  assert.equal(result.stageId, undefined);
  assert.ok(
    result.issues.some((issue) => issue.code === 'LOCODE_LEGACY_INTERNAL_MODULE_REPAIRED'),
    JSON.stringify(result.issues),
  );
  assert.ok(result.issues.some((issue) => issue.code === 'ARTIFACT_API_TYPE_INVALID'));
  assert.equal(candidate.moduleId, 'app1_files', 'repair must not mutate caller ownership');
  assert.ok(methods.every((method) => method === 'GET'));
});

for (const [label, artifact, mutate, code] of [
  [
    'document type',
    { fileType: 'md', name: 'Plan', docType: 'plan', source: '# Plan' },
    (value: LocodeArtifactInput) => (value.docType = 'workspace'),
    'ARTIFACT_DOCUMENT_TYPE_INVALID',
  ],
  [
    'artifact name',
    { fileType: 'md', name: 'Plan', docType: 'plan', source: '# Plan' },
    (value: LocodeArtifactInput) => (value.name = undefined),
    'ARTIFACT_NAME_REQUIRED',
  ],
  [
    'code page use case',
    {
      fileType: 'react-page',
      name: 'Code page',
      source: 'export default function Page() { return <div>Page</div>; }',
      codePageUseCase: 'explicit-user-confirmed',
    },
    (value: LocodeArtifactInput) => (value.codePageUseCase = undefined),
    'ARTIFACT_CODE_PAGE_USE_CASE_REQUIRED',
  ],
] as const) {
  test(`static reuse detects a changed ${label} outside the content body`, async () => {
    const candidate = { ...artifact } as LocodeArtifactInput;
    const service = new LocodeArtifactService({
      applicationId: 'app1',
      fetchImpl: async () => {
        throw new Error('Changed invalid metadata must be rejected before native IO');
      },
    });
    const pending = service.stageArtifacts([candidate]);
    mutate(candidate);
    const result = await pending;
    assert.equal(result.ok, false);
    assert.ok(
      result.issues.some((issue) => issue.code === code),
      JSON.stringify(result.issues),
    );
    assert.equal(result.stageId, undefined);
  });
}
