import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import test from 'node:test';
import {
  firstBatch,
  firstBatchPrompt,
  assessProblemPages,
  assessSavedArtifact,
  assessNativeRun,
  assertIsolatedLocalMysql,
  assessQuality,
  compareSameQuality,
  type QualityEvidence,
} from './first-batch.mjs';

const api = () => ({
  id: 'actual-api',
  name: 'First batch native response',
  type: 'api-gateway',
  meta: { moduleId: 'actual-module', taskType: 'G', routeUrl: '/r05-fixture' },
  nodes: [
    {
      id: 'start',
      kind: 'start',
      label: 'Start',
      position: { x: 0, y: 0 },
      config: { httpMethod: 'GET', path: '/r05-fixture' },
    },
    {
      id: 'end',
      kind: 'end',
      label: 'End',
      position: { x: 200, y: 0 },
      config: { resultType: 'data', returnData: { __type__: 'constant', value: { count: 1 } } },
    },
  ],
  edges: [
    { id: 's-e', source: 'start', target: 'end', sourceHandle: 'request', targetHandle: 'result' },
  ],
});

function page(offset = 0, overrides = {}) {
  return {
    file: { id: 'actual-api', path: '/r05.api.json', type: 'api' },
    source: 'saved',
    status: 'ready',
    reportVersion: 'native-report-v1',
    issues: [{ code: 'native-warning', level: 'warning' }],
    total: 2,
    offset,
    hasMore: offset === 0,
    complete: offset === 1,
    ...(offset === 0 ? { nextOffset: 1 } : {}),
    ...overrides,
  };
}

test('frozen denominator is ten, all first-batch requirements and fixtures stay present', async () => {
  assert.equal(firstBatch.cases.length, 10);
  assert.equal(new Set(firstBatch.cases.map((item) => item.id)).size, 10);
  assert.deepEqual([...new Set(firstBatch.cases.flatMap((item) => item.requirements))].sort(), [
    'R01',
    'R02',
    'R03',
    'R04',
    'R06',
    'R12',
  ]);
  for (const item of firstBatch.cases) {
    assert.ok(item.acceptance.length >= 4);
    for (const fixture of item.fixtures)
      await access(new URL(`../../../../../${fixture}`, import.meta.url));
    assert.ok(firstBatchPrompt(item.id, 'run_001').includes('run_001'));
  }
  assert.throws(() => firstBatchPrompt('FB01', '../../shared'));
});

test('native pages require complete contiguous same-version evidence starting at offset zero', () => {
  assert.equal(assessProblemPages([page(0), page(1)]).status, 'passed');
  assert.equal(assessProblemPages([page(0), page(1)]).businessVerified, false);
  for (const pages of [
    [page(1)],
    [page(0)],
    [page(0), page(1, { reportVersion: 'other' })],
    [page(0), page(1, { source: 'working' })],
    [page(0, { issues: [], nextOffset: 1 }), page(1)],
    [page(0), page(1, { status: 'stale' })],
    [page(0), page(1, { total: 3 })],
    [page(0), page(1, { complete: false })],
  ])
    assert.equal(assessProblemPages(pages).status, 'failed');
  const zero = page(0, {
    issues: [],
    total: 0,
    hasMore: false,
    complete: true,
    nextOffset: undefined,
  });
  assert.equal(assessProblemPages([zero]).zeroProblems, true);
  assert.equal(assessProblemPages([{ ...zero, status: 'incomplete' }]).zeroProblems, null);
  assert.equal(assessProblemPages([]).status, 'not-run');
});

test('schema-valid generated graph requires completed commit and an independent matching readback', () => {
  const generated = api();
  const evidence = {
    fileId: generated.id,
    kind: 'api' as const,
    generated,
    commit: { status: 'completed', committed: [{ fileId: generated.id, fileType: 'api' }] },
    readback: { fileId: generated.id, content: structuredClone(generated) },
  };
  assert.equal(assessSavedArtifact(evidence).status, 'passed');
  assert.equal(assessSavedArtifact(evidence).businessVerified, false);
  assert.equal(
    assessSavedArtifact({ ...evidence, commit: { ...evidence.commit, status: 'unknown' } }).status,
    'failed',
  );
  assert.equal(
    assessSavedArtifact({ ...evidence, readback: { ...evidence.readback, fileId: 'other' } })
      .status,
    'failed',
  );
  const changed = structuredClone(generated);
  changed.nodes[1].config.returnData!.value.count = 2;
  assert.equal(
    assessSavedArtifact({ ...evidence, readback: { fileId: generated.id, content: changed } })
      .status,
    'failed',
  );
  const invalid = { ...generated, edges: [{ ...generated.edges[0], target: 'missing' }] };
  assert.equal(
    assessSavedArtifact({
      ...evidence,
      generated: invalid,
      readback: { fileId: generated.id, content: invalid },
    }).persistedShape,
    false,
  );
});

test('native acceptance reads data plus HTTP/business/transport status, including strong failure gates', () => {
  const actual = {
    fileId: 'actual-api',
    method: 'GET',
    status: 200,
    data: { count: 1 },
    duration: 20,
    executionAttempted: true,
  };
  const expected = { fileId: 'actual-api', data: { count: 1 }, outcome: 'success' as const };
  assert.equal(assessNativeRun(actual, expected).status, 'passed');
  for (const changed of [
    { businessCode: 701 },
    { status: 500 },
    { status: null },
    { failureKind: 'transport' as const },
    { error: 'uncertain result' },
    { executionAttempted: false },
    { data: { count: 0 } },
    { fileId: 'other' },
  ])
    assert.equal(assessNativeRun({ ...actual, ...changed }, expected).status, 'failed');
  assert.equal(
    assessNativeRun(
      { ...actual, businessCode: 701, failureKind: 'business' },
      { ...expected, outcome: 'failure' },
    ).status,
    'passed',
  );
  assert.equal(
    assessNativeRun(
      { ...actual, status: null, failureKind: 'transport' },
      { ...expected, outcome: 'failure' },
    ).status,
    'failed',
  );
});

test('native MySQL guard rejects defaults and application schemas before any connection', () => {
  assert.equal(
    assertIsolatedLocalMysql(
      'jdbc:mysql://127.0.0.1:3306/shenbi_r05_test?useSSL=false',
      'explicit',
      'secret',
    ).schema,
    'shenbi_r05_test',
  );
  for (const url of [
    'jdbc:mysql://192.168.137.63:30308/test',
    'jdbc:mysql://127.0.0.1:3306/locotest',
    'jdbc:mysql://localhost/shenbi_r05_test',
    'jdbc:mysql://localhost:3306/shenbi_r05_test/other',
  ])
    assert.throws(() => assertIsolatedLocalMysql(url, 'explicit', 'secret'));
  assert.throws(() =>
    assertIsolatedLocalMysql('jdbc:mysql://localhost:3306/shenbi_r05_test', '', ''),
  );
});

function quality(mode: 'parent' | 'three-role'): QualityEvidence {
  return {
    caseId: 'FB01',
    engine: 'max',
    mode,
    runId: `run-${mode}`,
    freeze: {
      source: 'sha-source',
      skills: 'sha-skills',
      model: 'provider/model',
      initialState: 'sha-state',
      budget: 'same-budget',
    },
    layers: { structure: 'passed', mechanism: 'passed', native: 'passed', model: 'passed' },
    business: firstBatch.cases[0].acceptance.map((id) => ({
      id,
      status: 'passed',
      evidence: ['raw-native.json'],
    })),
    elapsedMs: 1000,
    requests: 3,
    usage: null,
  };
}

test('quality/cost gate retains missing, failed, unknown and duplicate checks; never invents usage or savings', () => {
  const a = quality('parent'),
    b = quality('three-role');
  assert.equal(assessQuality(a).passed, true);
  assert.equal(compareSameQuality(a, b).eligible, true);
  assert.equal(compareSameQuality(a, b).usageDelta, null);
  assert.equal(compareSameQuality(a, b).monetaryCostDelta, null);
  for (const status of ['failed', 'unknown', 'not-run'] as const) {
    const bad = structuredClone(b);
    bad.business[0].status = status;
    assert.equal(compareSameQuality(a, bad).elapsedDeltaMs, null);
  }
  const omitted = structuredClone(b);
  omitted.business.pop();
  assert.equal(assessQuality(omitted).passed, false);
  const duplicate = structuredClone(b);
  duplicate.business.push(duplicate.business[0]);
  assert.equal(assessQuality(duplicate).passed, false);
  assert.equal(
    compareSameQuality(a, { ...b, layers: { ...b.layers, model: null } }).eligible,
    false,
  );
  assert.equal(
    compareSameQuality(a, { ...b, freeze: { ...b.freeze, source: 'other' } }).eligible,
    false,
  );
  assert.equal(compareSameQuality(a, { ...b, engine: 'mini' }).eligible, false);
  const usageA = {
    complete: true,
    sentRequests: 3,
    completeUsageRequests: 3,
    observedFieldSums: { input: 10, output: 20 },
  };
  const usageB = { ...usageA, observedFieldSums: { input: 12, output: 15 } };
  assert.deepEqual(
    compareSameQuality({ ...a, usage: usageA }, { ...b, usage: usageB }).usageDelta,
    { input: 2, output: -5 },
  );
  assert.equal(
    compareSameQuality({ ...a, usage: usageA }, { ...b, usage: { ...usageB, complete: false } })
      .usageDelta,
    null,
  );
});
