import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import test from 'node:test';
import { validateGateway } from '@shenbi/schema';
import { LocodeArtifactService } from '../src/artifactService.js';
import { LocodeBackendError } from '../src/client.js';
import type { LocodeArtifactInput } from '../src/types.js';

const execFileAsync = promisify(execFile);
const json = (data: unknown, code = 0, status = 200) =>
  new Response(JSON.stringify({ code, data }), {
    status,
    headers: { 'content-type': 'application/json' },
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
        docType: 'page',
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

test('shared definition diagnostics remain advisory during validation and staging', async () => {
  const artifact: LocodeArtifactInput = {
    docType: 'api',
    fileId: 'api-candidate',
    moduleId: 'business',
    content: {
      id: 'api-candidate',
      name: 'API',
      type: 'api-gateway',
      meta: { taskType: 'G', routeUrl: '/test', requestBodyType: 'obj', moduleId: 'business' },
      nodes: [
        { id: 'start', kind: 'start', label: 'start', position: { x: 0, y: 0 }, config: {} },
        { id: 'script', kind: 'script', label: 'script', position: { x: 200, y: 0 }, config: {} },
        { id: 'end', kind: 'end', label: 'end', position: { x: 400, y: 0 }, config: {} },
      ],
      edges: [],
    },
  };
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    baseUrl: 'https://fixture.invalid',
    fetchImpl: async (url) => {
      const path = new URL(String(url)).pathname;
      if (path.endsWith('/app/info/app1')) return json({ applicationId: 'app1', generation: '7' });
      if (path.endsWith('/app/module/list/app1'))
        return json([
          { applicationId: 'app1', moduleId: 'business', moduleName: 'Business', moduleType: 'C' },
        ]);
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
  const result = service.validateArtifacts([artifact]);
  assert.equal(result.ok, true);
  assert.deepEqual(result.diagnostics?.[0]?.issues, validateGateway(artifact.content));
  assert.ok(result.diagnostics?.[0]?.issues.some((issue) => issue.level === 'error'));
  const staged = await service.stageArtifacts([artifact]);
  assert.equal(staged.ok, true, JSON.stringify(staged.issues));
  assert.ok(staged.stageId);
  assert.deepEqual(staged.diagnostics, result.diagnostics);
});

for (const [label, artifact, mutate, code] of [
  [
    'document type',
    { name: 'Plan', docType: 'plan', source: '# Plan' },
    (value: LocodeArtifactInput) => (value.docType = 'workspace'),
    'ARTIFACT_DOCUMENT_TYPE_INVALID',
  ],
  [
    'artifact name',
    { name: 'Plan', docType: 'plan', source: '# Plan' },
    (value: LocodeArtifactInput) => (value.name = undefined),
    'ARTIFACT_NAME_REQUIRED',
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

  test(`context validation detects a changed ${label} outside the content body`, async () => {
    const candidate = { ...artifact } as LocodeArtifactInput;
    const service = new LocodeArtifactService({
      applicationId: 'app1',
      fetchImpl: async () => {
        throw new Error('Changed invalid metadata must be rejected before native IO');
      },
    });
    const pending = service.validateArtifactsWithContext([candidate]);
    mutate(candidate);
    const result = await pending;
    assert.equal(result.ok, false);
    assert.ok(
      result.issues.some((issue) => issue.code === code),
      JSON.stringify(result.issues),
    );
  });
}
